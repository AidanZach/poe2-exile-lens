# v0.1.0-preview.6

X now quits Exile Lens completely, and Apply failures stay visible instead of returning to an unexplained NOT APPLIED state.

- Header X, Alt+F4 and tray Quit stop this installation's local service, wait for active operations and then exit the overlay. Ctrl+Shift+Space still hides it. Launching again starts a fresh instance.
- Apply, preparation, verification, recheck and Restore failures remain visible after restarting. Copy error details includes app version, Steam build, selections and the exact error; Windows user-folder names are redacted.
- Pending Steam updates are detected before the first patch, with a clear UPDATE PENDING state. Existing build-change revalidation remains available.
- Settings shows the running app version.

Validation: 79 Node tests, 14 core Rust tests and 9 native-host tests pass. Checks include a real fixture Apply draining during service shutdown, rejected new work during shutdown, persistent failures, first-install Steam update detection, selective patch changes and byte-exact Restore. The native closed-port regression covers Windows taking slightly over two seconds to report connection refusal. This release does not establish the cause of a reported failure on another machine; its exact error is needed for that diagnosis.

The final physical-click exit/relaunch check remains outstanding; automated shutdown checks pass.

**Update from Preview 5 or older:** quit from the tray and run Stop-ExileLens.ps1. Extract the full ZIP into the same folder, replacing program files and preserving **state/**. Launch Exile-Lens.exe. Finish any Steam update before applying; close POE2 for Apply, Restore or Recheck. This app update does not change game files.

## v0.1.0-preview.5

Fixes the build-warning dead end after a Steam hotfix changes the executable without replacing the patched archive.

- **Recheck after update** now validates unchanged patched indices against the completed new build.
- It reads back all active replacements and original resources from current game bundles, including resources restored by a previous toggle. Changed originals, altered backups and pending Steam updates still block acceptance.
- Successful revalidation updates Exile Lens metadata while preserving the installed settings, original backup and all game files. Selective Apply and full Restore continue to work afterward.

Validation: 76 Node tests and 14 core Rust tests pass; core lint and formatting checks pass. Fixture tests cover unchanged-index hotfixes, changed bytes hidden beneath a patch, interrupted updates, original-index replacement, selective changes and full Restore. Runtime rendering in a new game executable still requires a gameplay check.

Installed build **27398086** passed readback of **19,431 replacements and 19,431 original resources** without changing game files or the restore backup. The 14-control profile remains installed at 2.1× zoom. The campaign audit resolved all 31 Act 5/6 guide areas and six permanent-reward routes; character reward completion is not inferred.

The user confirmed Tab-map transparency, checked icons and 2.1× zoom look correct after the hotfix. A separate snapshot passed 2.1 → 1.2 → 2.1 zoom updates, full readback and byte-exact Restore. The extracted Windows ZIP passed hotfix revalidation, selective Apply/Restore, six-act API and doctor checks. Complete undiscovered-encounter coverage and other machines remain separate checks.

**Update:** quit the overlay and stop its local service while no patch job is running. Extract the full ZIP over the same folder, preserving **state/**. Launch Exile-Lens.exe; with POE2 closed, use **Recheck after update** if the build changed. No full repatch is needed when all archive checks pass.

## v0.1.0-preview.4

Faster patch changes and clearer installation state:

- Zoom changes update only the affected camera resources, retaining existing map and clarity bundles. Other controls update their affected resources and preserve settings that share a shader or environment file. Rebuilds use pristine originals, including when reducing zoom.
- Apply reuses a matching prepared stage. Selecting or preparing features is explicitly labelled as not applied.
- Full Restore covers every selective update. Interrupted updates can roll back to the prior profile or restore the original index. The button stays available and explains any game-running, busy or backup blocker.
- Launching again shows an existing hidden overlay instead of leaving it inaccessible. The launcher prefers the current source build and does not start a duplicate host.

Validation: 71 Node tests, 14 core Rust tests and 5 native-host tests pass. Coverage includes downward zoom, shared-resource composition, interrupted updates, complete Restore, bundle compaction, full-rebuild rollback and a relocated portable installation. A separate snapshot of installed build 27379638 passed 2.1 → 1.2 → 2.1 changes (16 resources / 21 KB per update), full readback of 19,431 resources and byte-exact Restore. Checked snapshot updates took 54–56 seconds including an extra camera readback; index validation still takes time. Source game files stayed unchanged. Camera zoom changes were user-confirmed; Act 5 fog appearance and complete distant-icon coverage still need gameplay checks on the affected installation.

**Update:** quit the overlay and run Stop-ExileLens.ps1 with no patch operation in progress. Extract over the same folder, preserving **state/**, then launch Exile-Lens.exe. Preview 3 patches remain active. Close POE2 before Apply/Restore and relaunch it afterward. A PREPARED badge means the game has not been patched by that preparation.

## v0.1.0-preview.3

Transparent map fog and portable patching fixes:

- Removes the opaque blue frontier fill. Unexplored walkable floors become transparent, with light-blue outlines; explored colours and the game's opacity controls remain intact.
- Changes only the visibility channel when revealing terrain.
- Rebuilds an applied profile when patch logic changes, even if the selected settings are unchanged. Old prepared stages must be prepared again; older transactions remain restorable.
- Fixes archive extraction and staging on friends' machines by resolving paths from the extracted installation instead of the build machine.
- Fixes the index picker rejecting saved paths with forward slashes (Windows error 12290); it now opens the existing folder with the main index filename separately.

Validation: 59 Node tests, 14 core Rust tests and 4 native-host tests pass, including relocated-folder extraction, staging, Apply and byte-exact Restore. Both installed-source shader previews passed a standalone syntax compile. In-game fog appearance, camera distance and complete undiscovered-icon coverage remain unverified; this release does not claim those gameplay checks passed.

**New installation:** extract the complete ZIP and launch **Exile-Lens.exe**. Node and the app executables are included; Windows x64 and WebView2 are required.

**Update:** quit the overlay and run the old installation's Stop-ExileLens.ps1 while no patch operation is running. Extract over the same folder, replacing program files and preserving **state/**. Launch Exile-Lens.exe. Close POE2 and click **Apply selections** to rebuild with the new fog logic, then relaunch the game. Updating the program does not automatically patch the game. Restore using the old installation before moving to a new folder.

## v0.1.0-preview.2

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
