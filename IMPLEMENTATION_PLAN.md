> Historical development record. For current setup, supported behavior and limitations, read [README.md](README.md) and [RELEASE_NOTES.md](RELEASE_NOTES.md). Later installed-build validation supersedes pre-installation statements below.

> Current integration: 14 controls / 19,431 installed resources passed readback and byte-exact Restore. Adjustable map styling, selective clarity, modifier colors, zone zoom and presets are active. See [readability and clarity report](READABILITY_CLARITY_REPORT.md) for current coverage and remaining gameplay/capture validation.

# Implementation plan

> Latest update: Steam build 27353744 is installed. Five controls across seven actual resources, including shared native icon shaders, are implemented with journaled Apply/Restore and installed-resource verification. Distant icon availability and in-game acceptance remain pending. [Installed findings](INSTALLED_BUILD_REPORT.md) and [current workflow](PATCH_WORKFLOW.md) supersede older pre-installation status below.

## Latest direction — automatic local observations

Campaign guidance must follow local observations without manual run accounting. The native Runs screen and guide checkboxes are removed; legacy browser functionality and data remain preserved. Acts 5/6 reference data is integrated with source provenance and explicit unresolved claims. The immediate priority is file-analysis readiness and automatic evidence contracts, followed by installed-build validation. See FILE_ANALYSIS_READINESS.md and CAMPAIGN_ACTS_5_6.md. Further dashboard polish is deferred.

## Archive workflow

The asset workflow centers on `Bundles2/_.index.bin`, with camera zoom explicitly required. The companion remains available in the unified overlay.

Immediate order: resolve the actual local index and associated bundles; inspect the index/codec version; locate `metadata/characters/character.ot`; build a zoom change preview with hashes and preserved unrelated script statements; stage a patch; then add verified apply/restore for that installed build. A selected index is an entry point into bundle storage, not a single standalone camera setting.

Current blocker: the user confirmed POE2 will be installed shortly. No local index/bundles were found. The supplied screenshots are references. Until those files are available, synthetic tests can validate a transformer but cannot establish in-game zoom compatibility.

## Started and working

- [x] Local Git project, source-only research checkouts, pinned SHA/license/entry-point/dependency index.
- [x] Read-only Steam manifest, registry, installation, log/config and hardware discovery.
- [x] Rust structured capability executable and Node CLI.
- [x] SQLite persistence, campaign route/checklist and separate profiles.
- [x] Incremental log ingestion with restart, truncation, replacement, partial-line and duplicate tests.
- [x] Read-only config inspection and explicit proposals.
- [x] Item text inspection, search-expression generation and manual farming/encounter records.
- [x] Frame-time analysis and layout transform primitives.
- [x] Local browser UI, launcher, source notices, targeted security review and advisory audit.

## Next: validate on a completed game installation

- [ ] Identify executable and Steam build ID; run fresh fixtures against live English Client.txt.
- [ ] Confirm current route and permanent reward data for that build; add version-specific aliases.
- [ ] Add better character-session selection and an opt-in full-history import command.
- [ ] Test campaign progression end-to-end with actual gameplay; avoid assuming party-level messages identify the player.

## Then: deepen the priority capabilities

- [ ] Config profile export, exact backups, compare-before-write and rollback. Review findings with the user before any game-config changes, as requested in the brief.
- [ ] Collect user-visible reference screenshots for Breach/Ritual/Expedition/Delirium/boss/checkpoint/exit markers. Track image license, resolution, UI scale, build and labeling confidence.
- [ ] Implement a lightweight template-matching baseline with unknown results, threshold calibration, false-positive tests and observed/predicted distinctions. No marker position exists without visible evidence.
- [ ] Add layout templates with provenance, rotation/mirroring controls and evidence-based matching. Existing transform primitives alone are not map recognition.
- [ ] Add optional cached market comparables with timestamps and currency/league boundaries; unique-item lookup first, rare valuation only with adequate evidence.

## Research track

- [x] Implement a bounded loose-index/bundle reader using pinned oozextract 0.5.7; preserve provenance and review limits. GGPK remains unsupported.
- [ ] Validate container headers/index variants on installed archives; add fuzzing and bounds/resource limits before decompression.
- [x] Produce searchable path/extension counts, mappings, candidate samples, extracted bytes and SHA-256 manifests from supported indices. Tested on fixtures.
- [ ] Validate actual files and build a dependency graph; decoded bytes alone do not resolve object inheritance or table schemas.
- [x] Build a Tauri 2 host with a narrow local-service bridge. Actual game focus, input recovery and overhead still need validation.

Hidden-state extraction, process-memory edits, anti-cheat circumvention, license bypasses and executing unknown release binaries remain outside scope. Camera staging and archive decoding are implemented but need installed-build validation. Automatic encounter recognition, live price feeds, visual transforms and archive writing remain unfinished. The native host builds; in-game behavior remains unvalidated.
