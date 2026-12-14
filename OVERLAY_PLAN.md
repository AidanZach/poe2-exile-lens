# Unified overlay direction

> Latest update: Steam build 27353744 is installed. Five controls across seven actual resources, including shared native icon shaders, are implemented with journaled Apply/Restore and installed-resource verification. Distant icon availability and in-game acceptance remain pending. [Installed findings](INSTALLED_BUILD_REPORT.md) and [current workflow](PATCH_WORKFLOW.md) supersede older pre-installation status below.

User direction, December 13: preserve the companion, include zoom/visual controls, and drive the overlay automatically from local files. The user rejected manual run logging and asked to prioritize research and file analysis. Acts 5/6 are integrated as sourced reference data. See FILE_ANALYSIS_READINESS.md and CAMPAIGN_ACTS_5_6.md.

## Research conclusion

PoE Overlay II is an interaction reference: hotkey panels, price inspection, campaign guidance, market tools and compact in-game workflows. Its current official site offers both Overwolf and standalone versions; Overwolf is not intrinsically required for this kind of UI. The public GitHub repository contains historical code and a deprecation document, so it is not a verified source release of the current commercial product or its price model.

References checked: [official features](https://www.poeoverlay.com/), [install methods](https://www.poeoverlay.com/download), [Overwolf listing](https://www.overwolf.com/app/kyusung4698-poe_overlay_ii), [public repository](https://github.com/Kyusung4698/PoE-Overlay).

The already cloned MIT `maluramichael/poe2overlay` is the preferred native host reference: Rust/Tauri, transparent frameless windows, game-window bounds/focus tracking, hotkeys and a compact guide. `P4wnyhof/p4wny-poe2-companion` provides an alternative Electron host with click-through handling, collapsed mode, tray controls and item inspection. Reuse reviewed mechanisms and existing local services; do not fork the entire commercial feature surface or depend on its private backend.

## Product behavior

- A small draggable overlay, opened/hidden by a global hotkey, with a compact mode.
- Game-focused visibility: hide when the game loses focus; restore without stealing keyboard focus. A clearly labeled desktop preview while the game is not installed/running.
- Mouse pass-through with a reliable hotkey escape. Input capture only during explicit interaction.
- Automatic campaign zone following with read-only cues, published reward benefits and explicit unknown completion. Native guide checkboxes and the Runs screen are removed. Other existing manual utilities remain legacy prototypes, not the planned automatic product behavior.
- Separate settings view for index selection, patch toggles, zoom distance, profile preview and eventual apply/restore.
- Preserve the full browser companion as an optional secondary view and retain the same SQLite state.

The overlay itself cannot change game camera geometry. Camera zoom is a separate asset capability. The observed Smoother implementation changes distance through `CreateCameraZoomNode`; independent FOV-angle control remains unverified. Archive-backed controls cannot be advertised as active until a complete index/codec/writer/restore chain is implemented and tested on the installed build. Asset writes must not occur while the game holds the relevant files open.

## Architecture

Native Tauri 2 + WebView2 host, local embedded frontend, and a narrow native bridge to the existing loopback service. The native bridge allowlists API routes. The game-window adapter handles visibility, bounds and keyboard recovery; gameplay logic remains in the CLI/service modules. No process injection or game-memory access is needed for the overlay.

The Rust parser, SQLite data, campaign data and browser companion remain available. The 18 patch families are a source-derived selection catalogue. A bounded archive reader now decodes indices and selected bundle chunks; the native Analyze files action runs it in the background. Camera-resource staging works. Visual transforms, repacking, application and rollback remain pending. Checkpoint/Breach/icon candidates can be found by name, but their exact patch rules are not verified. See FEATURE_STATUS.md.

## Smoothness acceptance criteria

These are targets, not measurements:

1. Hotkey show/hide, collapse/expand and input recovery work repeatedly without stuck click-through or stolen game focus.
2. Position stays on screen across monitor/DPI changes and game resize. No fullscreen invisible window blocks game input.
3. No repaint/polling storms: update only changed state, suspend UI polling while hidden, bounded log batches, no network activity by default.
4. Target under 1% idle CPU and responsive interaction on this workstation; measure native host, WebView2 children and local service together. Report actual values rather than claiming zero overhead.
5. Preserve state across app restarts and display failures clearly. No false success for a patch that did not run.
6. Test synthetic window focus transitions before installation, then repeat in POE2 borderless/windowed mode. Exclusive-fullscreen behavior is not promised.

## Delivery order

1. Preserve the working host and companion; prepare file-source contracts and current campaign references.
2. Use the implemented archive reader/catalogue on the installed files. Resolve quest/reward, icon-template and patch-target uncertainties.
3. Validate log-event mappings and campaign following in the game. Do not substitute manual forms for missing data feeds.
4. Reliability pass: focus, hotkeys, pass-through, bounds, idle usage and recovery during real gameplay.
5. Verified patch encoder/writer, backups, dry runs and rollback; enable visual transforms only after validation.

No current claim of full PoE Overlay II parity, trained rare-item valuation, automatic trading, replay capture, hidden encounter knowledge or working live zoom is made.
