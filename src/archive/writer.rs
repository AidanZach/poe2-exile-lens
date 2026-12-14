//! Staging only: existing resources are redirected to a new, stored-block bundle.
//! Live file replacement and rollback belong to the journaled Node transaction layer.
use super::{
    bundle, index::Index, inspect, read_bounded, sha, MAX_BATCH_BYTES, MAX_EXTRACT, MAX_RESOURCES,
};
use bundle::Result;
use serde_json::{json, Value};
use std::{collections::HashMap, fs, io::Write, path::Path};

pub(super) fn pack(raw: &[u8]) -> Result<Vec<u8>> {
    if raw.len() > bundle::MAX_DECODED {
        return Err("Writer input exceeds 512 MiB".into());
    }
    let count = raw.len().div_ceil(bundle::MAX_CHUNK);
    let packed_len = raw.len() + 2 * count;
    let mut out = vec![0u8; 60 + count * 4];
    for (at, value) in [
        (0, raw.len()),
        (4, packed_len),
        (8, 48 + count * 4),
        (12, 8),
        (16, 1),
        (36, count),
        (40, bundle::MAX_CHUNK),
    ] {
        out[at..at + 4].copy_from_slice(&(value as u32).to_le_bytes());
    }
    out[20..28].copy_from_slice(&(raw.len() as u64).to_le_bytes());
    out[28..36].copy_from_slice(&(packed_len as u64).to_le_bytes());
    for (i, chunk) in raw.chunks(bundle::MAX_CHUNK).enumerate() {
        out[60 + i * 4..64 + i * 4].copy_from_slice(&((chunk.len() + 2) as u32).to_le_bytes());
        // Oodle block header: restart + uncompressed, Kraken decoder. No compressor DLL.
        out.extend_from_slice(&[0xcc, 0x06]);
        out.extend_from_slice(chunk);
    }
    if bundle::decode(&out)?.1 != raw {
        return Err("Stored bundle round-trip failed".into());
    }
    Ok(out)
}
fn write_new(path: &Path, bytes: &[u8]) -> Result<()> {
    let mut f = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    f.write_all(bytes)
        .and_then(|()| f.sync_all())
        .map_err(|e| e.to_string())
}
pub fn build(request: &Value) -> Result<Value> {
    let stage = fs::canonicalize(request["stage_dir"].as_str().ok_or("stage_dir required")?)
        .map_err(|e| e.to_string())?;
    let project = fs::canonicalize(env!("CARGO_MANIFEST_DIR")).map_err(|e| e.to_string())?;
    let allowed = project.join("state").join("patches");
    if stage.parent() != Some(allowed.as_path())
        || fs::canonicalize(&allowed).map_err(|e| e.to_string())? != allowed
    {
        return Err("Writer outputs must be in a direct project state/patches staging directory without junctions".into());
    }
    let id = stage
        .file_name()
        .and_then(|s| s.to_str())
        .ok_or("Invalid stage ID")?;
    if id.len() != 36 || !id.bytes().all(|b| b.is_ascii_hexdigit() || b == b'-') {
        return Err("Invalid stage ID".into());
    }
    let source = fs::canonicalize(
        request["index_path"]
            .as_str()
            .ok_or("index_path required")?,
    )
    .map_err(|e| e.to_string())?;
    if stage.starts_with(source.parent().ok_or("Missing source directory")?) {
        return Err("Staging must be outside the game archive directory".into());
    }
    let expected = request["expected_index_sha256"]
        .as_str()
        .ok_or("expected_index_sha256 required")?;
    let selected = request["replacements"]
        .as_array()
        .filter(|a| !a.is_empty() && a.len() <= MAX_RESOURCES)
        .ok_or("Select 1–32768 replacements")?;
    let names: Vec<_> = selected.iter().map(|v| v["path"].clone()).collect();
    // Re-read original resources, including alias, bundle-span and containment validation.
    let originals = inspect(
        &json!({"index_path":source,"expected_index_sha256":expected,"extract_paths":names,"include_bytes":false,"limit":0}),
    )?;
    let original_index = read_bounded(&source)?;
    if sha(&original_index) != expected {
        return Err("Index changed before staging".into());
    }
    let (_, mut raw) = bundle::decode(&original_index)?;
    let index = Index::parse(&raw)?;
    let name = format!("exilelens_{id}");
    if index
        .bundles
        .iter()
        .any(|b| b.name.eq_ignore_ascii_case(&name))
    {
        return Err("Custom bundle name already exists".into());
    }
    let mut payload = Vec::new();
    let mut changes = HashMap::new();
    let mut assets = Vec::new();
    for (item, original) in selected.iter().zip(
        originals["extracted"]
            .as_array()
            .ok_or("Missing extraction report")?,
    ) {
        let virtual_path = item["path"].as_str().ok_or("Resource path required")?;
        if original["status"] != "extracted" || original["sha256"] != item["original_sha256"] {
            return Err(format!(
                "Original resource missing or changed: {virtual_path}"
            ));
        }
        let replacement = fs::canonicalize(
            item["replacement_file"]
                .as_str()
                .ok_or("replacement_file required")?,
        )
        .map_err(|e| e.to_string())?;
        if replacement.parent() != Some(stage.as_path()) {
            return Err("Replacement must be a direct staging file".into());
        }
        let bytes = read_bounded(&replacement)?;
        let hash = sha(&bytes);
        if Some(hash.as_str()) != item["replacement_sha256"].as_str() {
            return Err("Replacement fingerprint changed".into());
        }
        if bytes.is_empty()
            || bytes.len() > MAX_EXTRACT
            || payload.len() + bytes.len() > MAX_BATCH_BYTES
        {
            return Err(
                "Replacement payload must be nonempty, at most 64 MiB per file and 512 MiB total"
                    .into(),
            );
        }
        let record = index.records[index
            .lookup(virtual_path)
            .ok_or("Resource has no index record")?];
        if changes
            .insert(record.hash, (payload.len() as u32, bytes.len() as u32))
            .is_some()
        {
            return Err("Duplicate replacement".into());
        }
        payload.extend_from_slice(&bytes);
        assets.push(json!({"path":virtual_path,"original_sha256":original["sha256"],"replacement_sha256":hash,"replacement_bytes":bytes.len()}));
    }
    let new_ordinal = index.bundles.len() as u32;
    for r in &index.records {
        if let Some((offset, length)) = changes.get(&r.hash) {
            let at = r.table_offset;
            raw[at + 8..at + 12].copy_from_slice(&new_ordinal.to_le_bytes());
            raw[at + 12..at + 16].copy_from_slice(&offset.to_le_bytes());
            raw[at + 16..at + 20].copy_from_slice(&length.to_le_bytes());
        }
    }
    let mut new_bundle_record = Vec::new();
    new_bundle_record.extend_from_slice(&(name.len() as u32).to_le_bytes());
    new_bundle_record.extend_from_slice(name.as_bytes());
    new_bundle_record.extend_from_slice(&(payload.len() as u32).to_le_bytes());
    raw.splice(
        index.file_table_offset..index.file_table_offset,
        new_bundle_record,
    );
    raw[..4].copy_from_slice(&(new_ordinal + 1).to_le_bytes());
    let verified = Index::parse(&raw)?;
    if verified.records.len() != index.records.len() {
        return Err("File record count changed".into());
    }
    for (before, after) in index.records.iter().zip(&verified.records) {
        let wanted = changes
            .get(&before.hash)
            .map(|(o, n)| (new_ordinal, *o, *n))
            .unwrap_or((before.bundle, before.offset, before.length));
        if before.hash != after.hash || (after.bundle, after.offset, after.length) != wanted {
            return Err("Index record verification failed".into());
        }
    }
    let packed_index = pack(&raw)?;
    let packed_payload = pack(&payload)?;
    if sha(&read_bounded(&source)?) != expected {
        return Err("Index changed during staging".into());
    }
    write_new(&stage.join("original.index.bin"), &original_index)?;
    write_new(&stage.join("patched.index.bin"), &packed_index)?;
    write_new(&stage.join(format!("{name}.bundle.bin")), &packed_payload)?;
    Ok(
        json!({"schema_version":1,"index_path":source,"original_index_sha256":expected,
        "patched_index_sha256":sha(&packed_index),"bundle_filename":format!("{name}.bundle.bin"),"bundle_sha256":sha(&packed_payload),
        "original_index_bytes":original_index.len(),"patched_index_bytes":packed_index.len(),"bundle_bytes":packed_payload.len(),"assets":assets,
        "round_trip_verified":true,"installed_build_verified":false,"game_files_modified":false,
        "encoding":"Kraken stored blocks; game loader validation pending"}),
    )
}

#[cfg(test)]
mod tests {
    #[test]
    fn stored_chunks_roundtrip() {
        for size in [0, 1, 262143, 262144, 262145, 600001] {
            let raw: Vec<u8> = (0..size).map(|i| (i % 251) as u8).collect();
            let packed = super::pack(&raw).unwrap();
            assert_eq!(super::bundle::decode(&packed).unwrap().1, raw);
        }
    }
}
