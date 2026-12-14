# Readability and combat clarity — installed integration

Validated against Steam build **27353744** on December 13, 2026. This report supersedes earlier five-control readiness notes.

The active profile has **14 controls affecting 19,431 unique resources**. The installed replacements were extracted and checked against their staged SHA-256 values. Restore reproduced the original index byte for byte; the verified profile was then reapplied. These checks establish archive integrity, not in-game appearance or an FPS improvement.

| Control | Installed scope / current setting |
|---|---|
| Camera distance | Character camera, 1.8× |
| Zone zoom consistency | 15 inspected proximity zoom resources; numeric zoom argument only |
| Minimap terrain | Visibility floor corresponding to 0.36 final brightness |
| Unexplored tint | RGB 0.35 / 0.65 / 1.00 |
| Map contrast | Wall brightness 1.4×; floor opacity multiplier 1.0× |
| Icon sizing | Positive minimap and large-map radius fields scaled 1.3× |
| Native map icons | Three shared shaders, revision 2; texture alpha and clipping retained |
| Atlas fog | One inspected fog graph |
| Weather | 566 changed environments out of 925 eligible |
| Ambient fog | 653 changed environments out of 925 eligible |
| Screen filters | Bloom and vignette reduced; depth of field retained |
| Delirium haze | Two inspected fog/ash resources; sound and scripts retained |
| Cosmetic particles | 18,721 changed MTX resources; portals and protected scenes excluded |
| Modifier highlighting | Three description resources, including the shared stat descriptions; 412 localized text variants |

Environment changes compose into one replacement per resource. Named boss/cinematic/startup environments and environments referencing monster-effect assets are excluded. Other environment fields, including attached effects and audio, remain. This is a conservative resource boundary, not proof that every visual dependency has been identified.

## Apply, switch and restore

Choose the main `Bundles2/_.index.bin`, select controls and values, close POE2, and use **Apply selections**. It holds one operation lock across restoring the prior transaction, preparing the new selection and applying it. A recoverable failure attempts to restore the previous verified profile. It never overwrites an index changed by Steam or another program. Recovery journals and backups remain available after an interrupted operation.

**Restore** returns the original index and removes only this transaction's verified custom bundle. Original bundles are not edited. **Prepare only** and **Apply prepared** remain under transaction details. Presets save every map, clarity and modifier option; selecting a preset alone changes no game files.

Saved starting presets: **Map + combat clarity**, **Map readability**, **Original files**.

The archive core now supports up to 32,768 resources and a 512 MiB batch. File-backed/hash-only extraction avoids embedding large byte arrays in API responses. Shared bundle handles and bounded decoded-chunk caching reduce repeated decompression. Inline extraction remains limited to 16 resources / 8 MiB. UI summaries are capped while complete manifests remain on disk.

## Verification receipts

- Active transaction: `cba39f06-a959-4129-8b94-3d277321c133`.
- Original index SHA-256: `c64db2d2c98d8fa6e4353eace74dce3afe68dbdeeb15bd34f46f28cbe70c8ec0`.
- Applied index SHA-256: `3f9c77543a3e89b0b7191fe786abae305f92cc12a9ff167896062cb960301b21`.
- Owned bundle SHA-256: `5167ac866898a7f7889cd777c94986f1769fc5f51c399f10e3d0a3e2fb6bdbde`.
- `state/clarity-live-final.json`, `state/clarity-live-restore.json`, and the transaction's manifest, journal, backup and installed-verification files contain full evidence.
- Backend/core regressions, native tests, Clippy and formatting checks passed. Tests cover composed patches, batches above 16 files, preserved icon columns, map-transform composition, unchanged resources, exact restoration, interruption recovery, failed preset recovery, process guards, schema drift and API authorization.

## Campaign and measurement

The installed-data audit reads verified prefixes from version-specific tables rather than treating the entire published schema as compatible. It locates 279 campaign-area entries, matching all 22 Act 5 guide areas and 8 of 9 Act 6 guide areas. Multiple variants remain explicit. Two published passive identifiers match installed passive names and values: **Mysterious Vial: +5% maximum life**, **Gemcrust Skull: +40 Spirit**. Twilight Doctrine's item identifier is present; its effect is not inferred from that fact. Character reward completion remains unknown.

**Analyze files** also refreshes campaign evidence, reporting unsupported table layouts explicitly. The guide uses dated installed area evidence. See `state/campaign-installed.json`; these are resource snapshots, not a live quest-state feed.

The Tools panel has a bounded, on-demand 30-second PresentMon capture path, filtered to one game PID and the dominant swap chain. It uses the already installed, NVIDIA-signed component, validates its SHA-256 and launches it hidden. It creates no scheduled monitor and requests no automatic elevation. Parsing and lifecycle logic are wired; the no-game smoke test exited 1 without diagnostics. **Actual game capture remains unverified**, and no performance improvement is claimed. CSV import remains available.

PresentMon CLI reference: https://github.com/GameTechDev/PresentMon/blob/main/README-ConsoleApplication.md. Installed component SHA-256: `25fcc45da599b13c434d022c57214972b9fd64608e4820c399f41d01fb1961ba`.

## Remaining limitations

- A shader can reveal submitted icons; it cannot make the client load distant encounter entities or create missing draw calls. Full-area encounter coverage remains unproven.
- All newly applied visual controls need gameplay acceptance, including active/inactive icon behavior and the empty cosmetic-resource behavior.
- Zone zoom covers the 15 audited resources. Bone-following, scripted cinematics, angle controls and other unknown camera rules are unchanged. This is camera distance, not independent FOV degrees.
- Destructive broad controls such as removing all particles, all skill effects, monsters or the world remain unavailable.
- No process-memory, executable or anti-cheat hooks were added. The compact guide, browser companion, stored progress and historical records are preserved.
