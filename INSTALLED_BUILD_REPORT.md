> Historical development record. For current setup, supported behavior and limitations, read [README.md](README.md) and [RELEASE_NOTES.md](RELEASE_NOTES.md). Later installed-build validation supersedes pre-installation statements below.

> Current integration: 14 controls / 19,431 installed resources passed readback and byte-exact Restore. Adjustable map styling, selective clarity, modifier colors, zone zoom and presets are active. See [readability and clarity report](READABILITY_CLARITY_REPORT.md) for current coverage and remaining gameplay/capture validation.

# Installed POE2 integration

Observed December 13, 2026, Steam build **27353744**. The five selected controls below are **applied**, now with **map-icons revision 2**. Seven replacements were re-extracted through the installed index and their SHA-256 hashes matched. The previous transaction was restored to the byte-exact original index before preparing and applying revision 2. The user confirmed terrain reveal works but requested undiscovered icons that revision 1 did not establish. Revision 2 still needs gameplay validation; full-area encounter reveal is not proven.

## Applied controls

| Control | Installed resources and behavior | Remaining gameplay check |
|---|---|---|
| Camera distance | metadata/characters/character.ot; initial-position CreateCameraZoomNode distance 1.8× | Camera inheritance and scripted overrides. Independent FOV angle is not implemented. |
| Tab-map terrain reveal | shaders/minimap_visibility_pixel.hlsl; final visibility floor 0.18 (doubled to 0.36 downstream) | Shader loading and full terrain display |
| Light-blue unexplored tint | shaders/minimap_blending_pixel.hlsl; visibility-conditioned RGB tint, preserving explored RGB and alpha | Contrast, opacity and explored boundary |
| Shared native map icons, revision 2 | shaders/minimap_pixel.hlsl, minimap_vertex.hlsl and minimap_projected_vertex.hlsl; remove fog/opacity suppression and visibility-scaled positions | All submitted native icon types share this change. Undiscovered encounter availability remains unverified; inactive markers may become visible. |
| Atlas fog removal | metadata/materials/environment/worldmap/worldmap_fogofwar.fxgraph; clear nodes/links, retain metadata | Atlas loading and rendering |

No other catalogued toggles were applied. Original game bundles, executable files and process memory were not edited. The new bundle contains the seven replacement resources; the index redirects only those records. The writer checked every unrelated record mapping.

## Verified transaction

- Main index: **4,929,511 records, 28,084 original bundles**.
- Original index SHA-256: c64db2d2c98d8fa6e4353eace74dce3afe68dbdeeb15bd34f46f28cbe70c8ec0
- Applied index SHA-256: ae6444daa2e147b2b89ae63bf9dcb082e720092c0eaccc994aecbcf1ff73a5a1
- Stage / transaction: 3563adda-c70f-4feb-9e12-f4b3f1b84bcc
- Original size: 142736378 bytes; patched size: 178674390 bytes.
- Owned bundle: exilelens_3563adda-c70f-4feb-9e12-f4b3f1b84bcc.bundle.bin (35721 bytes).
- Previous transaction Restore: byte-exact, passed; no retained temporary files. Revision 2 uses the same tested restore engine; its installed transaction has not yet been restored.
- Final installed-resource verification: 2026-12-13T21:48:18.985Z; seven resources matched.
- Backup: state/patches/3563adda-c70f-4feb-9e12-f4b3f1b84bcc/restore.index.bin. Retain this directory while the patch is active.
- Current receipts: state/icon-revision-2-preview.json, icon-revision-2-prior-restore.json, icon-revision-2-stage.json and icon-revision-2-apply.json. Earlier installed-integration receipts describe the superseded transaction.

The main _.index.bin workflow is supported. Quality indices _.index.high.bin and _.index.low.bin have an unsupported layout and were not changed. The picker accepts the main index only.

## Native icon evidence and limits

The original RenderIcons entry point calculates visibility from ReadVisibilitySample(poi_position), then multiplies texture alpha by visibility and alpha_override. Revision 1 removed only the fog contribution. Revision 2 also removes alpha_override from the multiplication, retaining the texture's transparent outline, subgraph clipping and render-circle clipping. Only minimap_pixel.hlsl differs from revision 1; the other six replacement hashes are identical. Two vertex shaders remove position scaling by input.visibility while preserving coordinates, transforms and UVs. The unconditional vertex shader is unchanged.

This shared rendering change has no encounter-category whitelist. It cannot create missing icon draw calls or load distant entities. The producer of alpha_override is not established by these assets; describing it definitively as only depleted/hidden-state alpha was too strong. Removing it may reveal inactive markers or alter fading. Whether undiscovered encounters appear across a whole area must be tested in game.

Checkpoint/endgame/Breach templates and the 1,244-row MinimapIcons table were also inspected. Their unknown flags were not changed. In particular, icon radius and pointer-distance fields were not treated as reveal switches. Earlier reports that no icon transform existed are superseded by the inspected shader implementation above.

The follow-up inspected 16 encounter templates covering Ritual runes, Expedition detonators/markers/relics, Abyss nodes, Delirium mirrors/shards, shrines, strongboxes, Conquerors markers and Breach markers. Eleven declare native icon values and three explicitly hide icons in particular states. Their state transitions and ShowMinimapIcon/HideMinimapIcon calls were not altered. Evidence is saved in state/encounter-icon-audit.json and state/encounter-icon-samples.json. This is an asset audit, not proof of runtime encounter positions.

## Guide and launch integration

The guide is **300 × 260**, with full controls behind the header sliders button. The guide uses a non-activating window policy, explicit mouse-activation suppression and pointer-capture dragging. Hotkey show/hide no longer calls set_focus. Native select popups were replaced with inline area buttons. Keyboard fields and the file picker are disabled while the game is detected. No game hooks or input injection were added.

The user has not yet confirmed the focus fix in gameplay. Automated desktop input would activate the window itself, so that cannot establish a physical-click result. The compact guide and applied control panel were visually inspected; gameplay/DPI/exclusive-fullscreen checks remain pending.

Fresh December 13 Client.txt startup lines include an unknown scene. The parser now invalidates a previously current zone on that event while retaining saved history. A bounded replay migrated the saved cursor, and the service correctly reports no current zone instead of presenting the August area as live. No recognized new campaign-area line was present at that check. Campaign data and browser/SQLite history are preserved.

## Validation

For revision 2, all 49 core/integration tests passed: 14 Rust and 35 Node tests. The updated shader test checks removal of both opacity gates and preservation of all other bytes, with ambiguous/changed anchors rejected. Transaction tests cover interrupted recovery, stale/changed files, both index hash modes and exact restores. The earlier two native host tests, Clippy and formatting checks passed; native code was unchanged in this revision. Installed revision-1 Restore and revision-2 Apply/readback passed separately. These checks verify file integration; they do not establish visual/gameplay success.
