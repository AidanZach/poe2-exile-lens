use super::{
    bundle,
    index::{safe_relative, HashMode, Index},
};

fn pack(raw: &[u8], granularity: usize) -> Vec<u8> {
    let chunks: Vec<Vec<u8>> = raw
        .chunks(granularity)
        .map(|b| [&[0xcc, 0x06][..], b].concat())
        .collect();
    container(&chunks, raw.len(), granularity)
}
fn container(chunks: &[Vec<u8>], raw_len: usize, granularity: usize) -> Vec<u8> {
    let compressed = chunks.iter().map(Vec::len).sum::<usize>();
    let mut out = vec![0; 60 + 4 * chunks.len()];
    for (offset, value) in [
        (0, raw_len as u32),
        (4, compressed as u32),
        (8, 48 + 4 * chunks.len() as u32),
        (12, 9),
        (16, 1),
        (36, chunks.len() as u32),
        (40, granularity as u32),
    ] {
        out[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
    }
    out[20..28].copy_from_slice(&(raw_len as u64).to_le_bytes());
    out[28..36].copy_from_slice(&(compressed as u64).to_le_bytes());
    for (i, b) in chunks.iter().enumerate() {
        out[60 + 4 * i..64 + 4 * i].copy_from_slice(&(b.len() as u32).to_le_bytes());
    }
    for b in chunks {
        out.extend(b);
    }
    out
}
fn push32(out: &mut Vec<u8>, v: u32) {
    out.extend(v.to_le_bytes());
}
fn path_token(out: &mut Vec<u8>, id: u32, s: &str) {
    push32(out, id);
    out.extend(s.as_bytes());
    out.push(0);
}
fn index_bytes(mode: HashMode, names: &[&str], spec: &[u8]) -> Vec<u8> {
    let mut raw = Vec::new();
    push32(&mut raw, 1);
    push32(&mut raw, 4);
    raw.extend(b"data");
    push32(&mut raw, 10000);
    push32(&mut raw, names.len() as u32);
    for (i, name) in names.iter().enumerate() {
        raw.extend(mode.hash(name).to_le_bytes());
        push32(&mut raw, 0);
        push32(&mut raw, i as u32 * 10);
        push32(&mut raw, 10);
    }
    push32(&mut raw, 1);
    raw.extend(mode.hash("").to_le_bytes());
    push32(&mut raw, 0);
    push32(&mut raw, spec.len() as u32);
    push32(&mut raw, spec.len() as u32);
    raw.extend(pack(spec, 256));
    raw
}
#[test]
fn known_hash_sentinels_and_case() {
    assert_eq!(HashMode::Murmur64A.hash(""), 0xf42a94e69cff42fe);
    assert_eq!(HashMode::Fnv1A.hash(""), 0x07e47507b4a92e53);
    for mode in [HashMode::Murmur64A, HashMode::Fnv1A] {
        assert_eq!(mode.hash("Metadata/Foo.ot/"), mode.hash("metadata/foo.ot"));
    }
}
#[test]
fn nested_index_and_path_prefix_modes() {
    let mut spec = Vec::new();
    push32(&mut spec, 0);
    path_token(&mut spec, 1, "metadata/");
    path_token(&mut spec, 1, "characters/");
    push32(&mut spec, 0);
    path_token(&mut spec, 2, "character.ot");
    path_token(&mut spec, 99, "shaders/map.hlsl");
    for mode in [HashMode::Murmur64A, HashMode::Fnv1A] {
        let raw = index_bytes(
            mode,
            &["metadata/characters/character.ot", "shaders/map.hlsl"],
            &spec,
        );
        let (_, decoded) = bundle::decode(&pack(&raw, 128)).unwrap();
        let parsed = Index::parse(&decoded).unwrap();
        let mut names = Vec::new();
        parsed
            .visit_paths(|p, r| {
                assert!(r.is_some());
                names.push(p.to_string());
                Ok(())
            })
            .unwrap();
        assert_eq!(
            names,
            ["metadata/characters/character.ot", "shaders/map.hlsl"]
        );
    }
}
#[test]
fn range_decodes_only_intersecting_chunks() {
    let raw: Vec<u8> = (0..220).map(|i| i as u8).collect();
    let mut packed = pack(&raw, 64);
    let mut cursor = std::io::Cursor::new(&packed);
    let head = bundle::header(&mut cursor, packed.len() as u64).unwrap();
    // Damage a chunk which is outside the requested span.
    packed[head.chunks[3].0 as usize] = 0;
    let mut cursor = std::io::Cursor::new(&packed);
    assert_eq!(
        bundle::read_span(&mut cursor, &head, 50, 90).unwrap(),
        raw[50..140]
    );
    assert!(bundle::read_span(&mut cursor, &head, 215, 10).is_err());
}
#[test]
fn compressed_mermaid_rle_and_lzb16_match_streams() {
    let rle = container(&[vec![0x8c, 0x0a, 0x07, 0xff, 0xff, 0x5a]], 1024, 1024);
    assert_eq!(bundle::decode(&rle).unwrap().1, vec![0x5a; 1024]);
    // Three literals then five bytes copied at distance two.
    let packed = [0x8c, 0x02, 0x00, 0x05, 0x13, b'a', b'b', b'c', 0x02, 0x00];
    assert_eq!(bundle::decode_chunk(&packed, 8).unwrap(), b"abcbcbcb");
    assert!(bundle::decode_chunk(&[0x8c, 0x82, 0, 0], 8).is_err());
}
#[test]
fn rejects_header_mismatch_truncation_and_trailing_bytes() {
    let good = pack(b"hello", 64);
    for end in 0..good.len() {
        assert!(bundle::decode(&good[..end]).is_err());
    }
    for offset in [0, 4, 8, 20, 28, 36, 60] {
        let mut bad = good.clone();
        bad[offset] ^= 0xff;
        assert!(bundle::decode(&bad).is_err(), "{offset}");
    }
    let mut bad = good.clone();
    bad[40..44].fill(0);
    assert!(bundle::decode(&bad).is_err());
    let mut bad = good.clone();
    bad.push(0);
    assert!(bundle::decode(&bad).is_err());
    assert!(bundle::decode_chunk(&[0xcc, 6, b'a', b'b'], 1).is_err());
}
#[test]
fn rejects_bad_paths_duplicate_records_and_unterminated_specs() {
    for name in [
        "../secret",
        "C:/file",
        "a\\b",
        "a//b",
        "/root",
        "a/../b",
        "a:stream",
        "a/.",
        "a/ok.",
    ] {
        assert!(safe_relative(name).is_err());
    }
    let mut spec = Vec::new();
    path_token(&mut spec, 1, "one.ot");
    assert!(Index::parse(&index_bytes(HashMode::Fnv1A, &["one.ot", "ONE.ot"], &spec)).is_err());
    let raw = index_bytes(HashMode::Fnv1A, &["one.ot"], &spec[..spec.len() - 1]);
    assert!(Index::parse(&raw)
        .unwrap()
        .visit_paths(|_, _| Ok(()))
        .is_err());
    let raw = index_bytes(HashMode::Fnv1A, &[], &[1, 2]);
    assert!(Index::parse(&raw)
        .unwrap()
        .visit_paths(|_, _| Ok(()))
        .is_err());
}
#[test]
fn corrupt_count_and_sentinel_are_rejected_without_panics() {
    let mut spec = Vec::new();
    path_token(&mut spec, 1, "one.ot");
    let good = index_bytes(HashMode::Fnv1A, &["one.ot"], &spec);
    for end in 0..good.len() {
        assert!(Index::parse(&good[..end]).is_err());
    }
    let mut seed = 0x12345678u32;
    for _ in 0..300 {
        seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
        let mut bad = good.clone();
        let i = seed as usize % bad.len();
        bad[i] ^= (seed >> 24) as u8;
        assert!(std::panic::catch_unwind(|| {
            if let Ok(index) = Index::parse(&bad) {
                let _ = index.visit_paths(|_, _| Ok(()));
            }
        })
        .is_ok());
    }
}
