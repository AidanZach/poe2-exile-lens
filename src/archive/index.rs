use super::bundle::{self, Result};
use serde::Serialize;

const MAX_FILES: usize = 8_000_000;
const MAX_PATHS: usize = 16_000_000;
const MAX_NAME: usize = 4096;
#[derive(Debug, Clone, Copy, Serialize)]
pub enum HashMode {
    Murmur64A,
    Fnv1A,
}
impl HashMode {
    pub fn hash(self, name: &str) -> u64 {
        let name = name.trim_end_matches('/').to_ascii_lowercase();
        if matches!(self, Self::Fnv1A) {
            return name
                .bytes()
                .chain(b"++".iter().copied())
                .fold(0xcbf29ce484222325, |h, b| {
                    (h ^ u64::from(b)).wrapping_mul(0x100000001b3)
                });
        }
        const M: u64 = 0xc6a4a7935bd1e995;
        let bytes = name.as_bytes();
        let mut h = 0x1337b33f ^ (bytes.len() as u64).wrapping_mul(M);
        let mut chunks = bytes.chunks_exact(8);
        for b in &mut chunks {
            let mut k = u64::from_le_bytes(b.try_into().unwrap());
            k = k.wrapping_mul(M);
            k ^= k >> 47;
            k = k.wrapping_mul(M);
            h = (h ^ k).wrapping_mul(M);
        }
        let rem = chunks.remainder();
        if !rem.is_empty() {
            let mut tail = 0;
            for (i, b) in rem.iter().enumerate() {
                tail |= u64::from(*b) << (8 * i);
            }
            h = (h ^ tail).wrapping_mul(M);
        }
        h ^= h >> 47;
        h = h.wrapping_mul(M);
        h ^ (h >> 47)
    }
}
pub fn safe_relative(s: &str) -> Result<()> {
    if s.is_empty()
        || s.len() > MAX_NAME
        || s.contains(['\\', ':', '\0', '<', '>', '"', '|', '?', '*'])
        || s.chars().any(char::is_control)
        || s.split('/')
            .any(|p| p.is_empty() || p == "." || p == ".." || p.ends_with(['.', ' ']))
    {
        return Err(format!("Unsafe or unsupported archive path: {s:?}"));
    }
    Ok(())
}
struct Cursor<'a> {
    bytes: &'a [u8],
    pos: usize,
}
impl<'a> Cursor<'a> {
    fn take(&mut self, n: usize) -> Result<&'a [u8]> {
        let end = self.pos.checked_add(n).ok_or("Index integer overflow")?;
        let out = self
            .bytes
            .get(self.pos..end)
            .ok_or("Truncated index data")?;
        self.pos = end;
        Ok(out)
    }
    fn u32(&mut self) -> Result<u32> {
        Ok(u32::from_le_bytes(self.take(4)?.try_into().unwrap()))
    }
    fn u64(&mut self) -> Result<u64> {
        Ok(u64::from_le_bytes(self.take(8)?.try_into().unwrap()))
    }
}
#[derive(Debug)]
pub struct Bundle {
    pub name: String,
    pub raw_bytes: u32,
}
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Record {
    pub hash: u64,
    pub bundle: u32,
    pub offset: u32,
    pub length: u32,
    #[serde(skip)]
    pub table_offset: usize,
}
pub struct Index {
    pub bundles: Vec<Bundle>,
    pub records: Vec<Record>,
    pub mode: HashMode,
    pub file_table_offset: usize,
    dirs: Vec<(usize, usize)>,
    paths: Vec<u8>,
}
impl Index {
    pub fn parse(raw: &[u8]) -> Result<Self> {
        let mut c = Cursor { bytes: raw, pos: 0 };
        let count = c.u32()? as usize;
        if count > 250_000 || count > raw.len() / 8 {
            return Err("Bundle count exceeds index bounds".into());
        }
        let mut bundles = Vec::with_capacity(count);
        let mut names = std::collections::HashSet::new();
        for _ in 0..count {
            let n = c.u32()? as usize;
            if n > MAX_NAME {
                return Err("Bundle name too long".into());
            }
            let name = std::str::from_utf8(c.take(n)?)
                .map_err(|_| "Bundle name is not UTF-8")?
                .to_string();
            safe_relative(&name)?;
            if !names.insert(name.to_ascii_lowercase()) {
                return Err("Duplicate bundle name".into());
            }
            bundles.push(Bundle {
                name,
                raw_bytes: c.u32()?,
            });
        }
        let file_table_offset = c.pos;
        let count = c.u32()? as usize;
        if count > MAX_FILES || count > (raw.len() - c.pos) / 20 {
            return Err("File count exceeds index bounds".into());
        }
        let mut records = Vec::with_capacity(count);
        for _ in 0..count {
            let record = Record {
                table_offset: c.pos,
                hash: c.u64()?,
                bundle: c.u32()?,
                offset: c.u32()?,
                length: c.u32()?,
            };
            let b = bundles
                .get(record.bundle as usize)
                .ok_or("File refers to a missing bundle")?;
            if u64::from(record.offset) + u64::from(record.length) > u64::from(b.raw_bytes) {
                return Err("File range exceeds declared bundle length".into());
            }
            records.push(record);
        }
        records.sort_unstable_by_key(|r| r.hash);
        if records.windows(2).any(|r| r[0].hash == r[1].hash) {
            return Err("Duplicate file hash: extraction would be ambiguous".into());
        }
        let count = c.u32()? as usize;
        if count == 0 || count > 1_000_000 || count > (raw.len() - c.pos) / 20 {
            return Err("Directory count exceeds index bounds".into());
        }
        let mut dirs = Vec::with_capacity(count);
        let mut mode = None;
        for i in 0..count {
            let hash = c.u64()?;
            if i == 0 {
                mode = Some(match hash {
                    0xf42a94e69cff42fe => HashMode::Murmur64A,
                    0x07e47507b4a92e53 => HashMode::Fnv1A,
                    _ => return Err(format!("Unsupported name-hash sentinel {hash:#x}")),
                });
            }
            let start = c.u32()? as usize;
            let len = c.u32()? as usize;
            let _recursive = c.u32()?;
            dirs.push((start, len));
        }
        let (_, paths) = bundle::decode(&raw[c.pos..])?;
        let mut total = 0usize;
        for (start, len) in &dirs {
            if start.checked_add(*len).is_none_or(|end| end > paths.len()) {
                return Err("Directory exceeds path bundle".into());
            }
            total = total.checked_add(*len).ok_or("Directory budget overflow")?;
        }
        if total > bundle::MAX_DECODED {
            return Err("Overlapping/expanded directory ranges exceed budget".into());
        }
        Ok(Self {
            bundles,
            records,
            mode: mode.unwrap(),
            file_table_offset,
            dirs,
            paths,
        })
    }
    pub fn lookup(&self, name: &str) -> Option<usize> {
        let hash = self.mode.hash(name);
        self.records.binary_search_by_key(&hash, |r| r.hash).ok()
    }
    pub fn visit_paths(
        &self,
        mut visit: impl FnMut(&str, Option<usize>) -> Result<()>,
    ) -> Result<usize> {
        let mut count = 0usize;
        let mut generated_bytes = 0usize;
        for (start, len) in &self.dirs {
            let mut c = Cursor {
                bytes: &self.paths[*start..start + len],
                pos: 0,
            };
            let mut bases = Vec::<String>::new();
            let mut base_mode = false;
            let mut base_bytes = 0usize;
            while c.pos < c.bytes.len() {
                let id = c.u32()? as usize;
                if id == 0 {
                    base_mode = !base_mode;
                    if base_mode {
                        bases.clear();
                        base_bytes = 0;
                    }
                    continue;
                }
                let tail = &c.bytes[c.pos..];
                let n = tail
                    .iter()
                    .take(MAX_NAME + 1)
                    .position(|b| *b == 0)
                    .ok_or("Unterminated or oversized path suffix")?;
                let suffix = std::str::from_utf8(c.take(n + 1)?)
                    .map_err(|_| "Path is not UTF-8")?
                    .trim_end_matches('\0');
                let prefix = bases.get(id - 1).map(String::as_str).unwrap_or("");
                if prefix.len() + suffix.len() > MAX_NAME {
                    return Err("Expanded path exceeds 4096 bytes".into());
                }
                let name = format!("{prefix}{suffix}");
                if base_mode {
                    base_bytes += name.len();
                    if base_bytes > 16 * 1024 * 1024 || bases.len() > 1_000_000 {
                        return Err("Path prefix table exceeds budget".into());
                    }
                    bases.push(name);
                } else {
                    safe_relative(&name)?;
                    count += 1;
                    generated_bytes += name.len();
                    if count > MAX_PATHS || generated_bytes > 768 * 1024 * 1024 {
                        return Err("Expanded path catalogue exceeds budget".into());
                    }
                    visit(&name, self.lookup(&name))?;
                }
            }
        }
        Ok(count)
    }
    pub fn directory_count(&self) -> usize {
        self.dirs.len()
    }
}
