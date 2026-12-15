mod bundle;
mod index;
mod writer;
pub use writer::build;
#[cfg(test)]
mod tests;

use bundle::Result;
use index::{safe_relative, Index};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{
    collections::{BTreeMap, HashMap},
    fs::{self, File},
    io::{Read, Write},
    path::{Path, PathBuf},
};

const MAX_EXTRACT: usize = 64 * 1024 * 1024;
const MAX_RESOURCES: usize = 32768;
const MAX_BATCH_BYTES: usize = 512 * 1024 * 1024;
struct BundleReader {
    ordinal: u32,
    file: File,
    header: bundle::Header,
    signature: (u64, Option<std::time::SystemTime>),
    chunks: BTreeMap<usize, Vec<u8>>,
}
fn sha(bytes: &[u8]) -> String {
    Sha256::digest(bytes)
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}
fn read_bounded(path: &Path) -> Result<Vec<u8>> {
    let f = File::open(path).map_err(|e| format!("{}: {e}", path.display()))?;
    if !f.metadata().map_err(|e| e.to_string())?.is_file() {
        return Err("Archive is not a regular file".into());
    }
    let mut out = Vec::new();
    f.take(bundle::MAX_DECODED as u64 + 1)
        .read_to_end(&mut out)
        .map_err(|e| e.to_string())?;
    if out.len() > bundle::MAX_DECODED {
        return Err("Compressed index exceeds 512 MiB budget".into());
    }
    Ok(out)
}
fn strings(request: &Value, key: &str, max: usize) -> Result<Vec<String>> {
    let Some(v) = request.get(key) else {
        return Ok(Vec::new());
    };
    let a = v
        .as_array()
        .ok_or_else(|| format!("{key} must be an array"))?;
    if a.len() > max {
        return Err(format!("{key} exceeds {max} entries"));
    }
    a.iter()
        .map(|x| {
            x.as_str()
                .filter(|s| s.len() <= 4096)
                .map(str::to_string)
                .ok_or_else(|| format!("Invalid {key} entry"))
        })
        .collect()
}
fn integer(request: &Value, key: &str, default: usize, max: usize) -> Result<usize> {
    match request.get(key) {
        None => Ok(default),
        Some(v) => v
            .as_u64()
            .filter(|n| *n <= max as u64)
            .map(|n| n as usize)
            .ok_or_else(|| format!("Invalid {key}")),
    }
}
fn contained_bundle(root: &Path, name: &str) -> Result<PathBuf> {
    safe_relative(name)?;
    let name = if name.ends_with(".bundle.bin") {
        name.to_string()
    } else {
        format!("{name}.bundle.bin")
    };
    let file = fs::canonicalize(root.join(name))
        .map_err(|e| format!("Associated bundle unavailable: {e}"))?;
    if !file.starts_with(root) {
        return Err("Bundle symlink/junction resolves outside index directory".into());
    }
    Ok(file)
}
fn metadata_signature(file: &File) -> Result<(u64, Option<std::time::SystemTime>)> {
    let m = file.metadata().map_err(|e| e.to_string())?;
    if !m.is_file() {
        return Err("Associated bundle is not a regular file".into());
    }
    Ok((m.len(), m.modified().ok()))
}
pub fn inspect(request: &Value) -> Result<Value> {
    let path = Path::new(
        request["index_path"]
            .as_str()
            .ok_or("index_path is required")?,
    );
    if path
        .extension()
        .is_none_or(|s| !s.eq_ignore_ascii_case("bin"))
    {
        return Err(
            "Select a loose Bundles2 index .bin; GGPK is not supported by this reader".into(),
        );
    }
    let path = fs::canonicalize(path).map_err(|e| e.to_string())?;
    // A saved original index can validate current game bundles without swapping
    // the live index. Bundle containment checks apply to this directory too.
    let bundle_directory = request
        .get("bundle_directory")
        .map(|value| -> Result<PathBuf> {
            let directory =
                fs::canonicalize(value.as_str().ok_or("bundle_directory must be a path")?)
                    .map_err(|e| e.to_string())?;
            if !directory.is_dir() {
                return Err("bundle_directory must be a directory".into());
            }
            Ok(directory)
        })
        .transpose()?;
    let root = bundle_directory
        .as_deref()
        .unwrap_or(path.parent().ok_or("Index directory missing")?);
    let limit = integer(request, "limit", 100, MAX_RESOURCES)?;
    let skip = integer(request, "offset", 0, 16_000_000)?;
    let queries = strings(request, "queries", 32)?;
    let suffixes = strings(request, "path_suffixes", 16)?;
    let needles: Vec<_> = queries.iter().map(|s| s.to_ascii_lowercase()).collect();
    let include_bytes = request
        .get("include_bytes")
        .map(|v| v.as_bool().ok_or("include_bytes must be boolean"))
        .transpose()?
        .unwrap_or(true);
    let output_dir = request.get("extract_dir").map(|v| -> Result<PathBuf> {
        let folder = fs::canonicalize(v.as_str().ok_or("extract_dir must be a path")?).map_err(|e|e.to_string())?;
        let project = crate::paths::root()?;
        let expected = project.join("state/analysis");
        let allowed = fs::canonicalize(&expected).map_err(|e|e.to_string())?;
        if allowed != expected || folder.parent() != Some(allowed.as_path()) || folder.starts_with(root) || !folder.is_dir() {
            return Err("Extraction requires a direct project state/analysis directory outside the game".into());
        }
        Ok(folder)
    }).transpose()?;
    if output_dir.is_some() && include_bytes {
        return Err("File extraction requires include_bytes=false".into());
    }
    let exact = strings(
        request,
        "extract_paths",
        if include_bytes { 16 } else { MAX_RESOURCES },
    )?;
    for name in &exact {
        safe_relative(name)?;
    }
    let exact_lower: Vec<_> = exact.iter().map(|s| s.to_ascii_lowercase()).collect();
    let exact_lookup: HashMap<_, _> = exact_lower
        .iter()
        .enumerate()
        .map(|(i, p)| (p.as_str(), i))
        .collect();
    if exact_lookup.len() != exact.len() {
        return Err("Duplicate extraction path".into());
    }
    let packed = read_bounded(&path)?;
    let fingerprint = sha(&packed);
    if let Some(expected) = request.get("expected_index_sha256") {
        if expected.as_str() != Some(fingerprint.as_str()) {
            return Err("Index fingerprint changed; analyze this build again".into());
        }
    }
    let (header, raw) = bundle::decode(&packed)?;
    drop(packed);
    let index = Index::parse(&raw)?;
    drop(raw);
    let mut references = vec![0u32; index.records.len()];
    let mut unresolved = 0usize;
    let mut matched = 0usize;
    let mut matches = Vec::<(String, usize)>::new();
    let mut found = vec![None; exact.len()];
    let mut query_counts = vec![0usize; queries.len()];
    let mut query_samples = vec![Vec::new(); queries.len()];
    let mut extensions = BTreeMap::<String, usize>::new();
    let path_count = index.visit_paths(|name, record| {
        let Some(ordinal) = record else {
            unresolved += 1;
            return Ok(());
        };
        references[ordinal] += 1;
        let lower = name.to_ascii_lowercase();
        let mut extension = name
            .rsplit_once('.')
            .map(|(_, s)| s.to_ascii_lowercase())
            .filter(|s| s.len() < 32)
            .unwrap_or_else(|| "(none)".into());
        if extensions.len() >= 4096 && !extensions.contains_key(&extension) {
            extension = "(other)".into();
        }
        *extensions.entry(extension).or_default() += 1;
        let suffix_matches = suffixes.is_empty()
            || suffixes
                .iter()
                .any(|s| lower.ends_with(&s.to_ascii_lowercase()));
        let mut accept = needles.is_empty() && suffix_matches;
        for (i, q) in needles.iter().enumerate() {
            if suffix_matches && lower.contains(q) {
                query_counts[i] += 1;
                if query_samples[i].len() < 12 {
                    query_samples[i].push((name.to_string(), ordinal));
                }
                accept = true;
            }
        }
        if accept {
            if matched >= skip && matches.len() < limit {
                matches.push((name.to_string(), ordinal));
            }
            matched += 1;
        }
        if let Some(&i) = exact_lookup.get(lower.as_str()) {
            found[i] = Some((name.to_string(), ordinal));
        }
        Ok(())
    })?;
    let describe = |(name, ordinal): &(String, usize)| {
        let r = index.records[*ordinal];
        let b = &index.bundles[r.bundle as usize];
        json!({"path":name,"path_hash":format!("{:016x}",r.hash),"bundle":b.name,"bundle_ordinal":r.bundle,
            "offset":r.offset,"length":r.length,"path_alias_count":references[*ordinal]})
    };
    let mut extracted = vec![Value::Null; exact.len()];
    let mut budget = 0usize;
    let mut order: Vec<_> = (0..found.len()).collect();
    order.sort_by_key(|i| {
        found[*i].as_ref().map(|p| {
            let r = index.records[p.1];
            (r.bundle, r.offset)
        })
    });
    let mut reader: Option<BundleReader> = None;
    for i in order {
        let selected = &found[i];
        let Some(pair) = selected else {
            extracted[i] = json!({"requested":exact[i],"status":"not_found"});
            continue;
        };
        let r = index.records[pair.1];
        if references[pair.1] != 1 {
            return Err(format!(
                "Ambiguous path aliases for {}; extraction refused",
                pair.0
            ));
        }
        budget = budget
            .checked_add(r.length as usize)
            .ok_or("Extraction budget overflow")?;
        if budget
            > if include_bytes {
                8 * 1024 * 1024
            } else {
                MAX_BATCH_BYTES
            }
            || r.length as usize > MAX_EXTRACT
        {
            return Err("Selected resources exceed extraction budget (64 MiB per file, 8 MiB inline, 512 MiB file/hash batch)".into());
        }
        let b = &index.bundles[r.bundle as usize];
        if reader.as_ref().is_none_or(|v| v.ordinal != r.bundle) {
            let physical = contained_bundle(root, &b.name)?;
            let mut file = File::open(&physical).map_err(|e| e.to_string())?;
            let signature = metadata_signature(&file)?;
            let header = bundle::header(&mut file, signature.0)?;
            if header.raw_bytes != u64::from(b.raw_bytes) {
                return Err(format!("Bundle size changed for {}", b.name));
            }
            reader = Some(BundleReader {
                ordinal: r.bundle,
                file,
                header,
                signature,
                chunks: BTreeMap::new(),
            });
        }
        let reader = reader.as_mut().ok_or("Bundle reader missing")?;
        let bytes = bundle::read_span_cached(
            &mut reader.file,
            &reader.header,
            u64::from(r.offset),
            r.length as usize,
            &mut reader.chunks,
        )?;
        if reader.signature != metadata_signature(&reader.file)? {
            return Err(
                "Bundle changed during read; retry after installation/update finishes".into(),
            );
        }
        let mut entry = json!({"requested":exact[i],"status":"extracted","record":describe(pair),"sha256":sha(&bytes),
            "encoding":if bytes.starts_with(&[0xff,0xfe]){"utf16le_bom"}else if std::str::from_utf8(&bytes).is_ok(){"utf8_or_ascii"}else{"binary_or_unknown"}});
        if include_bytes {
            entry["bytes_hex"] =
                json!(bytes.iter().map(|b| format!("{b:02x}")).collect::<String>());
            entry["bundle_header"] = json!(reader.header);
        }
        if let Some(folder) = &output_dir {
            let destination = folder.join(format!("{i:05}.bin"));
            let mut file = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&destination)
                .map_err(|e| e.to_string())?;
            file.write_all(&bytes).map_err(|e| e.to_string())?;
            entry["local_file"] = json!(destination);
        }
        extracted[i] = entry;
    }
    // Detect normal in-place updates and replacement of the selected index during analysis.
    if fingerprint != sha(&read_bounded(&path)?) {
        return Err("Index changed during analysis; discard this snapshot and retry".into());
    }
    Ok(
        json!({"schema_version":1,"status":"decoded","index_path":path,"bundle_directory":root,"index_sha256":fingerprint,"header":header,
        "hash_mode":index.mode,"bundle_count":index.bundles.len(),"file_count":index.records.len(),"directory_count":index.directory_count(),
        "custom_bundles":index.bundles.iter().filter(|b|b.name.starts_with("exilelens_")).map(|b|format!("{}.bundle.bin",b.name)).collect::<Vec<_>>(),
        "path_count":path_count,"paths_without_records":unresolved,"records_without_paths":references.iter().filter(|n|**n==0).count(),
        "records_with_multiple_paths":references.iter().filter(|n|**n>1).count(),"extensions":extensions,
        "query_counts":queries.iter().zip(query_counts).enumerate().map(|(i,(q,n))|json!({"query":q,"matches":n,"samples":query_samples[i].iter().map(describe).collect::<Vec<_>>()})).collect::<Vec<_>>(),
        "matched_paths":matched,"offset":skip,"limit":limit,"has_more":skip+matches.len()<matched,
        "matches":matches.iter().map(describe).collect::<Vec<_>>(),"extracted":extracted,
        "game_files_modified":false,"installed_build_verified":false,"live_apply":false,
        "limits":{"index_decoded_mib":512,"path_decoded_mib":512,"chunk_kib":256,"extract_total_mib":if include_bytes{8}else{512},"resource_limit":if include_bytes{16}else{MAX_RESOURCES}}}),
    )
}
