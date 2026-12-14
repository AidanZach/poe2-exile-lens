> Historical development record. For current setup, supported behavior and limitations, read [README.md](README.md) and [RELEASE_NOTES.md](RELEASE_NOTES.md). Later installed-build validation supersedes pre-installation statements below.

> Current integration: 14 controls / 19,431 installed resources passed readback and byte-exact Restore. Adjustable map styling, selective clarity, modifier colors, zone zoom and presets are active. See [readability and clarity report](READABILITY_CLARITY_REPORT.md) for current coverage and remaining gameplay/capture validation.

# What works and what does not

Audit date: December 13, 2026. Steam build 27353744 is installed and its main archive was analyzed. See INSTALLED_BUILD_REPORT.md and PATCH_WORKFLOW.md. “Implemented” below describes executable behavior, not proven in-game compatibility.

| Feature | Current reality | Missing work |
|---|---|---|
| Index and bundle reader | Implemented: decoding, name lookup/search, chunk-range extraction, hashes and reports; tested with fixtures and the 4.93-million-record installed main index | GGPK and high/low variants |
| Analyze files button | Wired to a real background worker and local report; authenticated API tested | In-game UI/focus/performance acceptance |
| Camera zoom | Actual character resource transformed, staged and round-trip verified | Gameplay acceptance, scripted zone overrides |
| Independent FOV angle | No implementation or verified setting | Determine whether a distinct asset control exists |
| Tab-map terrain reveal | Actual visibility shader transformed and staged | Game loader/render acceptance |
| Light-blue unexplored fog | Actual blending shader transformed and staged; preserves explored RGB and alpha | In-game contrast and opacity acceptance |
| Checkpoint/Breach/other map icons | Revision 2 removes both fog and client opacity suppression in the shared shader; preserves texture outlines and map clipping | Full-area encounter availability is unresolved. Revision 1 was insufficient in the user's test; revision 2 needs gameplay validation and may show inactive markers. |
| Atlas fog | Actual graph nodes/links transform staged | Game loader/render acceptance |
| Other visual toggles | Source-derived catalogue; selections persist | The five priority controls (seven resources) have a write path; other catalog entries remain blocked |
| Apply / Restore buttons | Implemented with journal, exact backup, fingerprints and process guard; fixture-tested; installed replacements re-read after Apply | First game acceptance; updates correctly block stale restore |
| Campaign guide | Real source data, including Acts 5/6; unique log zone names select guide cues | Validate current logs, earlier-act route changes and new-act details on the installed build |
| Quest/reward completion | Generic observed log messages are stored | Exact character-specific completion rules; visits do not prove completion |
| Log ingestion | Implemented, restart-safe; recognizes current startup scene-reset lines without labeling old zones live | Additional current-game message coverage and reliable automatic character identity |
| Native overlay shell | 300 × 260 guide, full controls on demand, click-without-activation policy, pointer-capture dragging, hotkeys and pass-through | Actual game focus/DPI/multiple-monitor behavior, persistence of placement and measured overhead |
| Items and prices | Pasted item-text parser works; price remains unknown | Automatic local item/inventory feed and live market adapter |
| Runs, loot and profit | Native manual Runs screen removed; old browser ledger/data preserved | No automatic loot/revenue/run-completion feed exists |
| Encounter detection | Legacy manual journal remains in browser | No CV recognition, live object-position feed or complete encounter detection |
| Layouts | Coordinate rotation/mirroring utility works | No map recognition, layout dataset or procedural navigation |
| Performance | Imported frame-time CSV statistics and existing-INI proposals work | No live FPS/VRAM capture, config writer or measured FPS improvement |

The UI is a real native/local-service prototype, but several panels expose saved configuration or manual utilities rather than automatic game functionality. Patch switches are now labeled accordingly. No switch silently changes the game.

The priority is the **game-rendered Tab map, native icons, Atlas clarity and adjustable camera distance**. The campaign companion and all existing data remain preserved. Building another map renderer is not required for shader/template patches; proving current template behavior still requires the actual files.

Next: verify the seven-resource patch visually in game, check distant checkpoint/Breach behavior and confirm physical guide clicks preserve game focus. File-level verification and gameplay acceptance are tracked separately.
