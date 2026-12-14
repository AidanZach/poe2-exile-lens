> Historical development record. For current setup, supported behavior and limitations, read [README.md](README.md) and [RELEASE_NOTES.md](RELEASE_NOTES.md). Later installed-build validation supersedes pre-installation statements below.

# File-driven overlay and archive preparation

> Latest update: Steam build 27353744 is installed. Five controls across seven actual resources, including shared native icon shaders, are implemented with journaled Apply/Restore and installed-resource verification. Distant icon availability and in-game acceptance remain pending. [Installed findings](INSTALLED_BUILD_REPORT.md) and [current workflow](PATCH_WORKFLOW.md) supersede older pre-installation status below.

The product should supply guidance from automatic local observations. Manual run accounting is no longer an active overlay workflow. Preserve the browser companion and existing records. Static guide data supplies instructions; observed events select relevant instructions. Missing observations stay unknown.

## Critical reading of the reference screenshots

The first screenshot shows **three** enabled boxes: minimap icons, maps revealed, and leagues & trials. Two are map-related. A slider position does not establish that camera changes were applied. The footer reports 5,315 replaced resources in aggregate; it does not attribute the changes to a particular box or prove 5,315 separate operating-system files were written.

The file picker selects an index in Bundles2; Windows is hiding the .bin extension. The index is an entry into the archive catalogue. One category can select many resources, while one shader change can affect a whole rendered map. Ellipsis buttons also suggest sub-options. The proprietary tool's exact category recipes remain unknown.

Source evidence explains why those switches can have broad effects:
- Map visibility: shaders/minimap_visibility_pixel.hlsl and shaders/minimap_blending_pixel.hlsl alter minimap visibility/blending.
- Camera distance: metadata/characters/character.ot contains the initial-position camera call.
- Object icons: commercial documentation refers to object templates, but exact fields, inheritance and templates are not verified in the inspected source. Do not invent an icon block.
- Leagues & trials: no verified mapping from that screenshot label to a specific source recipe.
- The game can render modified assets itself. That does not prove that all undiscovered entities exist locally or that an external overlay knows their coordinates.

Reference implementation: [tiny-poe2smoother, pinned revision](https://github.com/kengzzzz/tiny-poe2smoother/tree/1115d94d4e246ec6ad78bf6457ed572c8062ad9b), especially src/patches/transform.rs, src/bundle/index.rs, compression.rs and replacements.rs. No research application was executed.

## Observation contracts

| Source | Useful evidence | Hook | Boundary |
|---|---|---|---|
| Client.txt | Zone, area ID/level and specific supported message types | Existing bounded tail with durable offsets, rotation handling and reconciliation | Not a verified inventory or quest-state snapshot |
| Steam manifest / executable metadata | Build, installation and game presence | Discovery refresh; process metadata | Old log timestamps do not establish a live game |
| Bundles2 index and bundles | Static names, templates, shaders, quest/reward definitions | Fingerprint on selection/update; targeted reads | Not changing character state |
| Local settings INI | Renderer and existing graphics settings | Debounced file changes plus reread | Never invent setting names |
| Native game window | Foreground state and bounds | Current host tracking; proposed WinEvent callbacks | No game-memory hook required |
| Item values / loot / economics | No reliable local-file feed verified | None yet | No fabricated revenue or replacement manual-entry requirement |

Current implementation uses a two-second log polling interval and 2.5-second visible-UI refresh. A filesystem notification can wake ingestion, but cannot replace reconciliation: notifications can coalesce or be lost. Process/window observations must be recorded separately from file observations. Overwolf's [PoE2 event API](https://dev.overwolf.com/ow-native/live-game-data-gep/supported-games/path-of-exile-2/) is a different runtime provider, not proof those events exist in local files.

## Implemented reader and remaining contracts

The `asset-index` command remains a lightweight header check. The new `asset-read`, `asset-extract` and `asset-analyze` commands decode the catalogue and selected resource chunks, returning fingerprints and mappings. The native Analyze files button uses the same reader in a background process. See ARCHIVE_READER.md for commands, fixture coverage and deliberately unsupported variants. This is implemented behavior, not yet verified on the installed build.

From the [bundle scheme](https://github.com/poe-tool-dev/ggpk.discussion/wiki/Bundle-scheme) and the pinned source:
- Header: three u32 sizes at 0/4/8, encoding at 12, unknown u32 at 16, raw/compressed u64 lengths at 20/28, chunk count at 36, granularity at 40, four reserved u32 values at 44..59. The u32 chunk table starts at 60; payload starts at 12 + header-size.
- Decoded index: counted bundle records (name and raw length), counted 20-byte file records (u64 path hash, u32 bundle/offset/length), counted 20-byte directory records, then a nested compressed path-spec bundle.
- Recognized directory sentinels choose MurmurHash64A (0xF42A94E69CFF42FE; seed 0x1337B33F; lowercase UTF-8) or legacy FNV-1a (0x07E47507B4A92E53; lowercase path plus ++). Unknown mode must fail explicitly.
- Path-spec decoding alternates base/generate modes on zero markers. Prefix indices are one-based; a missing prefix can represent a literal suffix. Validate this against fixtures rather than rejecting every out-of-range prefix.
- Enforce integer overflow, count, allocation, compressed-range, decoded-length and string-termination limits. Reject path traversal when extracting. Report duplicate hashes/aliases and verify resource extents against bundle lengths.

The .high index is a distinct variant to inspect; neither its size nor role is assumed. Standalone GGPK requires its own container adapter. Do not rename it into a loose-index workflow.

Decoder: [oozextract](https://github.com/lvlvllvlvllvlvl/oozextract) 0.5.7, pinned and integrated as a library. Package provenance and review limits are in third_party/oozextract-NOTICE.md. The wrapper bounds chunk reads and verifies exact consumed/output lengths; checksummed Oodle blocks are rejected. Fixture tests pass, but this installation remains unvalidated. There is no encoder integration.

Tiny's misleadingly named pack_uncompressed_bundle calls a compressor. Its vendored compression stack is not uniformly MIT (GPL and educational-only source are present). Encoder choice remains unresolved; a reader does not complete patch support.

## First extraction batches

1. Campaign: area/name/quest/reward records, the three exact metadata candidates in campaign-acts-5-6.json, their related passive/quest flags. Resolve table names/schema from the actual catalogue rather than hard-coding speculative names.
2. Camera: character.ot, then all .ot/.otc callers of camera zoom, pan, look-at and camera-speed functions. Distinguish required cutscenes and zone overrides.
3. Map visibility: the two named HLSL assets and their dependencies.
4. Object markers and effects: inspect representative object inheritance and referenced definitions before writing transforms.

Persist each extraction manifest with build, index hash, resource identity, original bytes/hash, decoded encoding and source references. An index change invalidates cached resource mappings and patch previews.

## Write contract after validation

A patch plan must list every resource and before/after hash, conflicts, unsupported matches and transformation reason. Existing zoom staging preserves unrelated statements and UTF-16LE encoding; it does not suppress every zone camera override. Distance control is not a verified independent FOV angle.

Stage replacement bundle and rewritten index outside the game. Decode them again and compare every changed resource before enabling apply. Check the game is closed and originals still match the preview. Back up the original index and any files that will change, write payload before switching index, and retain a recoverable journal. Restore only against matching post-patch hashes. A later game update requires a new plan.

Available now: source review, bounded index/bundle decoding, catalogue search, targeted extraction and reports, background analysis, camera staging, fixture tests, log ingestion and campaign research. Pending: installed-byte validation, visual transforms, encoder/writer, transactional apply/restore, exact icon recipes and in-game performance checks. FEATURE_STATUS.md separates each implemented capability from unfinished work.
