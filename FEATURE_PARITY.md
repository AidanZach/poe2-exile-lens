> Historical development record. For current setup, supported behavior and limitations, read [README.md](README.md) and [RELEASE_NOTES.md](RELEASE_NOTES.md). Later installed-build validation supersedes pre-installation statements below.

# Feature status and source evidence

See FEATURE_STATUS.md for the current feature-by-feature audit and ARCHIVE_READER.md for the implemented reader.

No percentages: advertised feature coverage is not runtime verification. None of the research applications was executed.

| Capability | Source evidence | Exile Lens status |
|---|---|---|
| Bundles2 index selection | Tiny store/index modules; C# LibBundle3; supplied screenshot | Decoded catalogue search and selected-resource extraction implemented and fixture-tested; installed build unverified |
| Extended camera zoom | Tiny `patches/transform.rs::camera`; C# Camera patch | Explicit priority; extracted-resource preview/staging prototype; live bundle integration pending |
| Full terrain reveal | Tiny minimap patch and C# Minimap.cs | Not implemented; separate from camera zoom |
| Atlas fog / particle removal | Multiple reference patch modules | Not implemented |
| Immutable backups / restore | Tiny backup.rs and replacement writer; commercial documentation | Required for asset application; not yet implemented for live archives |
| Campaign route / objectives | MIT P4wny route JSON, derived from ExileXP | Six active acts, 102 zones and 300 read-only native guide cues; historical Interlude data preserved |
| Automatic zone detection | MIT poe2overlay log signatures | Working against saved log and synthetic rotation tests |
| Permanent reward tracking | Route rewards and log reward messages | Reference benefits and observed log messages; no automatic claim detection |
| Layout recognition | Exile-UI templates and transforms | Rotation/mirroring primitives only; no template dataset or matching |
| Visible encounter recognition | Reference workflows; user-visible screenshots | Manual journal only; CV not implemented |
| Undiscovered encounter markers | POELite documentation and supplied Smoother UI | Mechanism and completeness unverified; no implementation |
| Graphics optimization | Local INI plus Config Doctor architecture | Read-only proposals; no measured uplift or config writer |
| Item intelligence | P4wny regex/price architecture | Item text and literal OR-expression helper; no live valuation |
| Farming efficiency | Reliquary feature reference | Legacy browser ledger preserved; no automatic loot/profit feed and no native Runs screen |
| Benchmarks | Defined frame-time capture workflow | CSV statistics working; utilization/VRAM capture pending |
| Asset explorer | Tiny, ggpk-explorer and POE2AssetBrowser storage code | Decoded catalogue, extension counts, hashes, targeted bytes and reports; dependency graph pending |
| Native desktop / overlay | Inspected MIT Tauri/Electron references | Native Tauri host with compact mode, hotkeys, pass-through and shared companion tools; installed-game validation pending |

The user's latest direction combines the companion and index/zoom controls in one native overlay. Commercial PoE Overlay II is an interaction reference; its private market services and trained valuation model are not available in this project.
