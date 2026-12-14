# v0.1.0-preview.2

Reliability fixes before wider testing:

- Custom index selection connects the campaign watcher to that installation. Logs created after initial discovery are detected without a restart. Explicit CLI log overrides remain authoritative.
- Switching installations no longer labels the previous installation's saved zone as current.
- Patch status checks the custom bundle and restore backup, and stops showing APPLIED after external changes or a build update.
- Reapplying unchanged settings checks fingerprints and leaves the active transaction intact.
- A fresh installation does not call an uninspected camera "Original", and refuses to layer patches over another installation's custom bundle.
- The stop script requests authenticated graceful shutdown and waits for active work. It no longer force-kills the patch service.
- Startup rejects an older running service; doctor checks WebView2 and folder write access.
- FPS capture is explicitly experimental. The item tool explains that keyboard entry is unavailable during gameplay.

Automated validation: 56 Node tests and 14 core Rust tests pass, including archive round trips, interrupted Apply/Restore, Steam update recovery, delayed log creation and missing/corrupt patch files. Gameplay zoom, distant icons, fullscreen/DPI combinations and independent machines still need testing. This remains a preview.

Keep `state/` in the same installation folder when updating. Stop the old overlay and service first, while no patch operation is running. Restore before moving an installation with active patches.

## Previous preview

Initial public Windows x64 package. Extract the complete ZIP and launch Exile-Lens.exe. Node 26.15.0 and both app executables are included; WebView2 is a separate prerequisite.

- Map reveal, blue fog, brightness, native icon size/visibility, Atlas fog and camera-distance controls with staged Apply/Restore.
- Installed versus selected zoom feedback; save selections while playing, apply with POE2 closed, then relaunch.
- Compact log-following guide, six specific Act 5/6 permanent-reward cards and preserved browser companion.
- Hash checks, game-running guard, transaction recovery, Steam build-change recheck and portable runtime paths.

Tested installed build: Steam 27353744. Complete 14-control readback and byte-exact restore/reapply were verified; 23 priority map/camera resources were rechecked. Map reveal was user-confirmed. Zoom appearance, all distant encounter icons, exclusive fullscreen and additional machines need further testing.

FPS capture produced no frames from the inspected NVIDIA component; CSV analysis works. No FPS gain is claimed. GGPK and high/low index variants are unsupported; choose the main Bundles2/_.index.bin.

Keep state/ while patches are applied. Restore before moving/deleting the installation. No game assets, saved profiles, logs or restore backups are included.
