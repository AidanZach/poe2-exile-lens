> Historical development record. For current setup, supported behavior and limitations, read [README.md](README.md) and [RELEASE_NOTES.md](RELEASE_NOTES.md). Later installed-build validation supersedes pre-installation statements below.

> Current integration: 14 controls / 19,431 installed resources passed readback and byte-exact Restore. Adjustable map styling, selective clarity, modifier colors, zone zoom and presets are active. See [readability and clarity report](READABILITY_CLARITY_REPORT.md) for current coverage and remaining gameplay/capture validation.

# Research findings — December 13, 2026

> Latest update: Steam build 27353744 is installed. Five controls across seven actual resources, including shared native icon shaders, are implemented with journaled Apply/Restore and installed-resource verification. Distant icon availability and in-game acceptance remain pending. [Installed findings](INSTALLED_BUILD_REPORT.md) and [current workflow](PATCH_WORKFLOW.md) supersede older pre-installation status below.

Latest additions: [working read-only archive reader](ARCHIVE_READER.md), [feature-status audit](FEATURE_STATUS.md), [Acts 5/6 research](CAMPAIGN_ACTS_5_6.md) and [file-source contracts](FILE_ANALYSIS_READINESS.md). Catalogue decoding, targeted extraction and background analysis now work on fixtures. Archive writing, visual transforms and live validation remain pending. The guide follows log zones; local quest-state detection remains unverified.

Twelve requested repositories were cloned as shallow, sparse source checkouts under `research/`. Ten contain implementation source; two are documentation/release repositories. SHAs, license metadata, file inventories, entry points, architecture, reuse decisions and dependency-manifest references are in `REPOSITORY_INDEX.json`. `reports/REPOSITORY_SUMMARY.json` omits local checkout paths and full file inventories. Per-repository dependency declarations and available Cargo/npm lockfile graphs are in `reports/repositories/`.

This was a targeted source/manifest review, not a complete application security audit. The research programs were not built or executed; claims about current in-game compatibility remain unverified.

## Findings that change the supplied brief

1. At the initial pre-installation inspection, The discovered game directory contains only saved logs, with no executable or archive. The saved log ends in August. An empty temporary Steam app manifest is not proof of a completed installation. `HOST_MANIFEST.json` records the evidence and unknown installed version.
2. PanCrucian and shuzukuto both fork `Gineticus/PoeRedux`; they are related implementations. A source-tree comparison found changes in six files, rather than two independent archive engines. Their .NET 9 WPF app references LibGGPK3.LibBundledGGPK3 and oo2core.dll. No top-level license was identified in either checkout, so their code was not copied.
3. Tiny's first-party Rust is marked MIT, but its bundled codec files have different terms. `vendor/ooz/kraken.cpp` is GPL-3.0-or-later; `compr_kraken.cpp` says educational-only. Blanket MIT reuse of the complete program is not justified by its root license. Upstream requires Rust 1.99; this host has 1.93.
4. POE2AssetBrowser contains C++/Qt source but no identified top-level project license. Its third-party README's public-domain claim for ooz conflicts with its source header. Reference only.
5. ggpk-explorer is GPL-3.0. Reliquary's license is MIT text with additional non-AI terms, reported as NOASSERTION by GitHub. Neither was incorporated into the MVP.
6. MoonFlowen and POELite contain no implementation source. POELite describes object markers and `.ot` resource paths, but this does not independently verify all undiscovered encounter positions. No licensing or activation was bypassed.
7. P4wny's MIT route data credits ExileXP. Both notices were preserved when importing 81 zones and 273 tasks. Wiki pictures and separately sourced `levels.json` were not copied. poe2overlay's MIT log signatures were adapted with attribution; a new cursor/persistence layer handles replay and partial reads.

## Index and zoom correction

The user's screenshots identify the Bundles2 index selector and zoom slider as the intended archive workflow. Source inspection confirms the index-to-resource chain and a camera transform for `metadata/characters/character.ot`. The user subsequently chose a unified native overlay and explicitly retained the campaign companion. See OVERLAY_PLAN.md for the current direction and ASSET_ARCHITECTURE.md for the archive engine.

## Runtime dependency review

The companion has no npm dependencies. The reader integration brings the core graph to 72 resolved Rust packages, including pinned oozextract and SHA-256 support; the December 13 OSV scan returned no matches. The earlier serde_json advisory fix remains pinned at 1.0.157. Details and timestamps are in `reports/DEPENDENCY_AUDIT.json`; this is package-advisory matching, not a proof of security. The lockfile is pinned and offline builds work after dependency retrieval.

The relevant fixes are documented by [RUSTSEC-2026-0649](https://osv.dev/vulnerability/RUSTSEC-2026-0649), [RUSTSEC-2026-0650](https://osv.dev/vulnerability/RUSTSEC-2026-0650), and [RUSTSEC-2026-0659](https://osv.dev/vulnerability/RUSTSEC-2026-0659).

## Unresolved

Actual installed bytes/build, high-quality index variants, full real-data decoder validation, encoder choice, round-trip archive writing, scripted camera overrides, icon rules, backup/restore, live performance, route accuracy and market comparables. Decoder provenance is documented in third_party/oozextract-NOTICE.md. No commercial feature-parity percentage is claimed.
