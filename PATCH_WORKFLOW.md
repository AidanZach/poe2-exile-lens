> Current integration: 14 controls / 19,431 installed resources passed readback and byte-exact Restore. Adjustable map styling, selective clarity, modifier colors, zone zoom and presets are active. See [readability and clarity report](READABILITY_CLARITY_REPORT.md) for current coverage and remaining gameplay/capture validation.

# Installed archive patch workflow

The native overlay opens as a **300 × 260 campaign guide**. The sliders button in its header opens **Camera & map**. It detects the Steam installation, remembers the selected index and provides a Windows **Choose index.bin…** dialog. The campaign companion and its stored data are preserved.

1. Choose `Bundles2/_.index.bin`. Selecting it runs read-only analysis in the background.
2. Choose features and camera distance, then **Prepare patches**. This extracts the actual resources, checks their structure, builds replacement bytes and verifies a rewritten index/custom bundle. The report lists every resource, original/replacement SHA-256 and blocker. Staging does not write to the game.
3. With POE2 and its launcher closed, **Apply** publishes the custom bundle and atomically replaces the selected index. It rechecks the index and original resource hashes immediately beforehand. Existing game bundles are never rewritten. Apply then reads all seven replacements back through the installed index and writes an installed-verification receipt.
4. **Restore** puts back the byte-exact original index and removes the owned custom bundle after checking its hash. This also recovers interrupted transactions. If Steam or another program changed the index, restore refuses to overwrite it and retains the backup.

Five controls patch seven resources: camera distance, minimap terrain reveal, experimental light-blue unexplored tint, shared native Map icons, and Atlas fog. Map icons revision 2 patches three installed shaders: pixel fog/opacity suppression and two visibility-scaled vertex positions. It affects all submitted native icon types together and preserves texture alpha and map clipping. Removing the client opacity multiplier may expose inactive markers; it cannot create icons the game does not submit. Full-area encounter reveal remains unverified. Independent per-category controls remain disabled. Selecting an unsupported feature blocks the whole stage; no silent partial apply occurs. Independent FOV angle and scripted camera overrides are not implemented.

## Storage and failure behavior

`state/patches/<stage-id>/` contains originals, replacements, `original.index.bin`, `patched.index.bin`, the custom bundle and `manifest.json`. Apply creates a separately hashed `restore.index.bin` plus `transaction.json`. Retain these files while a patch is active. The SQLite profile is not the backup.

The index uses a stored-block Kraken container. No proprietary encoder DLL or upstream research executable is loaded. Stored blocks make the staged index larger than the original. Game loader/render compatibility is a separate acceptance test from decoder round trips.

Atomic publication uses NTFS hard links for completed temporary files, and same-directory rename for the index swap. Unsupported filesystem permissions fail before the index swap. Files are flushed before publication. Interrupted temporary files may remain; they are not active game bundles. Hash-verified recovery, not filesystem-wide power-loss atomicity, is the guarantee. Keep the game/Steam updater closed throughout the operation; process checks cannot eliminate every race with independently started programs.

Only one patch mutation runs at a time. A local process lock plus on-disk journals survive service restarts. Shutdown waits for mutation jobs. An active/interrupted transaction must be restored before another stage is applied. A restored stage can be reapplied if its original index fingerprint still matches. Changed selections require fresh preparation.

## CLI and API

```powershell
# JSON input: {"index_path":"C:\\...\\Bundles2\\_.index.bin","zoom":1.8,
#              "enabled":["camera","minimap","minimap-blue-fog","map-icons","atlas-fog"]}
Get-Content .\my-profile.json -Raw | node app/cli.mjs patch-stage
node app/cli.mjs patch-status
node app/cli.mjs patch-apply STAGE_ID
node app/cli.mjs patch-restore STAGE_ID
```

Authenticated POST routes: `/api/patch-stage`, `/api/patch-apply`, `/api/patch-restore`. Stage takes a profile; apply/restore take only `{id}`. Jobs return 202 and are polled through `/api/patch-job`. `/api/patch-stages` reloads durable manifests/journals. The native bridge allowlists these routes.

See [installed-build observations](INSTALLED_BUILD_REPORT.md) and [feature status](FEATURE_STATUS.md).

## Guide interaction

The compact guide is about 76% smaller than the previous 480 × 680 window. Mouse activation is suppressed with the window focusability flag and WM_MOUSEACTIVATE/MA_NOACTIVATE handling on our own window. Show/hide never calls set_focus, and dragging uses pointer capture instead of native caption dragging. Guide area choices use inline buttons instead of a native select popup. None of these operations hook or control the game. Actual exclusive-fullscreen/DPI behavior still needs an in-game user check.

A new unknown/loading scene resets the current-area label; old areas remain clearly marked as saved reference. Source data, historical browser features and SQLite history are retained. The log does not establish quest completion.

Windows activation reference: [Microsoft WM_MOUSEACTIVATE](https://learn.microsoft.com/en-gb/windows/win32/inputdev/wm-mouseactivate). MA_NOACTIVATE delivers the mouse message without activating the window. Our in-game result still requires physical testing.
