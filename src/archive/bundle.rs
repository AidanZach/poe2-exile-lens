use oozextract::Extractor;
use serde::Serialize;
use std::io::{Read, Seek, SeekFrom};

pub type Result<T> = std::result::Result<T, String>;
pub const MAX_CHUNK: usize = 256 * 1024;
pub const MAX_DECODED: usize = 512 * 1024 * 1024;
const MAX_HEADER: usize = 16 * 1024 * 1024;

#[derive(Debug, Serialize)]
pub struct Header {
    pub raw_bytes: u64,
    pub compressed_bytes: u64,
    pub encoding: u32,
    pub chunk_size: usize,
    pub chunk_count: usize,
    pub payload_offset: u64,
    #[serde(skip)]
    pub chunks: Vec<(u64, usize)>,
}
fn u32_at(b: &[u8], p: usize) -> u32 {
    u32::from_le_bytes(b[p..p + 4].try_into().unwrap())
}
fn u64_at(b: &[u8], p: usize) -> u64 {
    u64::from_le_bytes(b[p..p + 8].try_into().unwrap())
}
pub fn header<R: Read + Seek>(input: &mut R, file_size: u64) -> Result<Header> {
    input.seek(SeekFrom::Start(0)).map_err(|e| e.to_string())?;
    let mut fixed = [0; 60];
    input
        .read_exact(&mut fixed)
        .map_err(|e| format!("Incomplete bundle header: {e}"))?;
    let raw = u64_at(&fixed, 20);
    let packed = u64_at(&fixed, 28);
    let head = u32_at(&fixed, 8) as usize;
    let count = u32_at(&fixed, 36) as usize;
    let chunk = u32_at(&fixed, 40) as usize;
    let encoding = u32_at(&fixed, 12);
    if !(6..=13).contains(&encoding) {
        return Err(format!("Unsupported bundle encoding {encoding}"));
    }
    if chunk == 0 || chunk > MAX_CHUNK {
        return Err("Unsupported chunk granularity (expected at most 256 KiB)".into());
    }
    if raw > u64::from(u32::MAX)
        || u64::from(u32_at(&fixed, 0)) != raw
        || u64::from(u32_at(&fixed, 4)) != packed
    {
        return Err("Unsupported or inconsistent 32/64-bit bundle sizes".into());
    }
    if count as u64 != raw.div_ceil(chunk as u64)
        || !(48..=MAX_HEADER).contains(&head)
        || count > (MAX_HEADER - 48) / 4
        || head < 48 + 4 * count
    {
        return Err("Invalid bundle chunk count/header size".into());
    }
    let payload = 12 + head as u64;
    if payload.checked_add(packed) != Some(file_size) {
        return Err("Bundle payload length does not match file size".into());
    }
    let mut chunks = Vec::with_capacity(count);
    let mut offset = payload;
    for _ in 0..count {
        let mut size = [0; 4];
        input.read_exact(&mut size).map_err(|e| e.to_string())?;
        let size = u32::from_le_bytes(size) as usize;
        if size == 0 || size > MAX_CHUNK * 2 + 64 {
            return Err("Compressed chunk exceeds supported bound".into());
        }
        chunks.push((offset, size));
        offset += size as u64;
        if offset > file_size {
            return Err("Chunk table extends beyond bundle".into());
        }
    }
    if offset != file_size {
        return Err("Chunk sizes do not sum to payload size".into());
    }
    Ok(Header {
        raw_bytes: raw,
        compressed_bytes: packed,
        encoding,
        chunk_size: chunk,
        chunk_count: count,
        payload_offset: payload,
        chunks,
    })
}
pub fn decode_chunk(packed: &[u8], raw_len: usize) -> Result<Vec<u8>> {
    if raw_len == 0 || raw_len > MAX_CHUNK {
        return Err("Invalid decoded chunk length".into());
    }
    // One 256-KiB Oodle block at most. This decoder does not verify Oodle checksums.
    if packed.len() < 2 || packed[1] & 0x80 != 0 {
        return Err("Truncated or unsupported checksummed Oodle block".into());
    }
    let mut out = vec![0; raw_len];
    let mut input = std::io::Cursor::new(packed);
    let n = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        Extractor::new().read(&mut input, &mut out)
    }))
    .map_err(|_| "Decoder rejected malformed data with a panic".to_string())?
    .map_err(|e| format!("Oodle decode failed: {e}"))?;
    if n != raw_len || input.position() != packed.len() as u64 {
        return Err("Decoded length or consumed compressed length mismatch".into());
    }
    Ok(out)
}
pub fn read_span<R: Read + Seek>(
    input: &mut R,
    head: &Header,
    start: u64,
    length: usize,
) -> Result<Vec<u8>> {
    read_span_cached(
        input,
        head,
        start,
        length,
        &mut std::collections::BTreeMap::new(),
    )
}

/// Cache at most 64 decoded chunks (16 MiB), scoped to one physical bundle.
pub fn read_span_cached<R: Read + Seek>(
    input: &mut R,
    head: &Header,
    start: u64,
    length: usize,
    cache: &mut std::collections::BTreeMap<usize, Vec<u8>>,
) -> Result<Vec<u8>> {
    let end = start
        .checked_add(length as u64)
        .ok_or("Resource range overflow")?;
    if end > head.raw_bytes || length > MAX_DECODED {
        return Err("Resource range exceeds bundle or decode budget".into());
    }
    if length == 0 {
        return Ok(Vec::new());
    }
    let first = start as usize / head.chunk_size;
    let last = (end as usize - 1) / head.chunk_size;
    let mut out = Vec::with_capacity(length);
    for i in first..=last {
        let (offset, size) = head.chunks[i];
        let raw_start = i * head.chunk_size;
        let expected = head.chunk_size.min(head.raw_bytes as usize - raw_start);
        if !cache.contains_key(&i) {
            input
                .seek(SeekFrom::Start(offset))
                .map_err(|e| e.to_string())?;
            let mut packed = vec![0; size];
            input.read_exact(&mut packed).map_err(|e| e.to_string())?;
            if cache.len() >= 64 {
                cache.clear();
            }
            cache.insert(i, decode_chunk(&packed, expected)?);
        }
        let decoded = &cache[&i];
        let low = (start as usize).saturating_sub(raw_start);
        let high = (end as usize - raw_start).min(expected);
        out.extend_from_slice(&decoded[low..high]);
    }
    Ok(out)
}
pub fn decode(data: &[u8]) -> Result<(Header, Vec<u8>)> {
    let mut input = std::io::Cursor::new(data);
    let head = header(&mut input, data.len() as u64)?;
    if head.raw_bytes > MAX_DECODED as u64 {
        return Err("Decoded index/path bundle exceeds 512 MiB budget".into());
    }
    let bytes = read_span(&mut input, &head, 0, head.raw_bytes as usize)?;
    Ok((head, bytes))
}
