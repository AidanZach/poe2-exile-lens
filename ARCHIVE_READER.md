# Read-only Bundles2 reader

The reader now decodes a loose index, resolves its virtual paths, searches the catalogue and extracts selected resources from their associated bundles. It has decoded the installed Steam build 27353744 main index (4.93 million resources) and extracted camera/map/Atlas/icon resources. See INSTALLED_BUILD_REPORT.md. Gameplay compatibility is separate from successful decoding.

## Use

In the native overlay, open **Visuals**, select the detected Bundles2 index and press **Analyze files**. This starts one background worker; the panel reports success or failure and the manifest location. Enabling the camera selection also requests a staged zoom preview. None of these actions writes to the game.

CLI equivalents:

```powershell
# Inspect the container header only:
node app/cli.mjs asset-index 'D:\SteamLibrary\steamapps\common\Path of Exile 2\Bundles2\_.index.bin'

# Decode and search, with bounded pagination:
node app/cli.mjs asset-read 'D:\SteamLibrary\steamapps\common\Path of Exile 2\Bundles2\_.index.bin' --query checkpoint --limit 100

# Extract the four priority resources and prepare an optional camera preview:
node app/cli.mjs asset-analyze 'D:\SteamLibrary\steamapps\common\Path of Exile 2\Bundles2\_.index.bin' --zoom 1.8

# Extract another exact catalogue path, optionally binding it to a prior index fingerprint:
node app/cli.mjs asset-extract 'D:\SteamLibrary\steamapps\common\Path of Exile 2\Bundles2\_.index.bin' 'metadata/characters/character.ot'
```

Output goes to `state/analysis/read-*/manifest.json` and numbered resource directories. Camera previews go to `state/staging/`, with index fingerprint, original/replacement hashes and source record. Archive paths never determine an output directory. Original files remain read-only.

The first pass extracts character.ot, both minimap shaders and the Atlas fog graph when they exist. It also lists named candidates for checkpoint, Breach, waypoint, map-icon and campaign reward inspection. Candidate names do not prove icon behavior. The separate patch-stage workflow implements the four camera/map/Atlas transforms, including an experimental light-blue tint. Analysis itself remains read-only.

## Interfaces

- Rust `archive` command: JSON stdin with `index_path`, optional `queries[]`, `path_suffixes[]`, `limit`, `offset`, `extract_paths[]`, `expected_index_sha256`.
- `app/archive-tool.mjs`: asynchronous child process, timeout and output bounds, hashed extraction, staging and analysis manifests.
- POST `/api/asset-analysis`: session-token-protected job submission; returns 202 immediately.
- GET `/api/asset-analysis`: idle/running/complete/failed with result or error. A service restart clears the active job state, while completed manifests remain on disk.
- The native bridge allowlists both routes. Only one analysis worker runs per service. Service shutdown aborts its worker.

A catalogue response includes index SHA-256, format/hash mode, bundle/file/directory/path counts, unmatched records, aliases, extension counts, per-query counts and samples. Extracted resources include their physical bundle mapping and byte hash. It does not claim that every associated bundle was checked: resource bundles are opened only when requested.

## Bounds and rejection rules

Supported format observations: 60-byte bundle headers, chunk tables, nested compressed path-spec bundles, MurmurHash64A and legacy FNV-1a path hashes. The pinned oozextract decoder supplies Oodle decoding; no proprietary DLL or research executable is loaded.

Limits: 512 MiB compressed index, 512 MiB per decoded index/path bundle, 256 KiB chunk granularity, eight million file records, sixteen million expanded paths, 4,096-byte path names, 768 MiB generated path text, 8 MiB total extracted bytes and a four-minute worker deadline. Search output is capped at 1,000 rows; query samples are bounded independently. These are rejection thresholds, not measured typical memory use.

The reader rejects inconsistent lengths/counts, unsupported hash sentinels, duplicate file hashes, ambiguous extraction aliases, invalid bundle references/ranges, malformed path strings, traversal and bundle junctions escaping the index directory. It checks exact decoder output and consumed input lengths. It rehashes the index after analysis and checks bundle metadata around reads to detect ordinary installation/update activity.

Deliberate limits:
- GGPK containers are not supported by this reader.
- The installed high/low index variants do not pass the main-index parser. Use _.index.bin.
- Checksummed Oodle blocks are rejected because the selected decoder does not verify their checksums.
- Unknown compression/layout variants fail explicitly.
- Binary files are extracted, not automatically interpreted. Quest-table schema decoding, object inheritance and dependency graph traversal remain future work.
- The separate archive-build command emits stored-block bundles and staged rewritten indices. The Node transaction engine implements explicit apply/restore; see PATCH_WORKFLOW.md.

## Validation

The core tests cover known hash sentinels, both hash modes, prefix/literal path generation, nested containers, spanning chunk reads, Mermaid run-length and LZB16 compressed streams, truncation, inconsistent sizes, duplicate hashes and 300 deterministic malformed-input mutations. These are not a game-file corpus or comprehensive fuzzing.

Integration tests cover query pagination, exact extracted bytes, source immutability, staged zoom provenance, missing resources/bundles, changed index fingerprints, path traversal, junction escape, authenticated asynchronous jobs and worker cancellation. The junction case requires Windows permission unavailable in the normal sandbox and was run successfully in a separate permitted invocation.

Full suite at this update: 14 Rust core tests and 32 Node tests; the native bridge has one additional test. Builds, Clippy and formatting checks pass. The dependency advisory scan covered 72 resolved core packages with no OSV matches on December 13, 2026. This is dependency-advisory matching, not a complete security audit.

Installed-resource extraction, transform matching, variant checks and staged round-trip verification are complete. The remaining acceptance is actual game loader/render behavior and icon visibility rules.
