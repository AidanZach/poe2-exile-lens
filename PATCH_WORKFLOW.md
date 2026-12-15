> Current integration: 14 controls / 19,431 installed resources passed readback and byte-exact Restore. Adjustable map styling, selective clarity, modifier colors, zone zoom and presets are active. See [readability and clarity report](READABILITY_CLARITY_REPORT.md) for current coverage and remaining gameplay/capture validation.

# Installed archive patch workflow

The native overlay opens as a **300 × 260 campaign guide**. The sliders button in its header opens **Camera & map**. It detects the Steam installation, remembers the selected index and provides a Windows **Choose index.bin…** dialog. The campaign companion and its stored data are preserved.

1. Choose `Bundles2/_.index.bin`. Selecting it runs read-only analysis in the background.
2. Choose features and camera distance. Optional **Stage & review** prepares files without changing the game. PREPARED and checked selections do not mean APPLIED.
3. With POE2 and its launcher closed, **Apply selections** prepares and applies the selection, or reuses matching prepared files. It publishes a custom bundle and atomically replaces the selected index after fingerprint checks. Initial Apply reads every replacement back; selective updates read back changed resources and retain the earlier verification for unchanged resources, with index and complete bundle hashes checked again.
4. **Restore** puts back the byte-exact original index and removes every owned custom bundle after checking its hash. This also recovers interrupted transactions. The button is always available and explains blockers. If Steam or another program changed the index, restore refuses to overwrite it and retains the backup.

The current full profile supports 14 controls, including camera distance and zone consistency, map reveal and styling, native icons, Atlas fog and selective combat clarity. Map icons patches three shaders: pixel fog/opacity suppression and two visibility-scaled vertex positions. It affects submitted native icon types together and preserves texture alpha and map clipping. Removing the client opacity multiplier may expose inactive markers; it cannot create icons the game does not submit. Full-area encounter reveal remains unverified. Independent per-category controls remain disabled. Selecting an unsupported feature blocks the whole stage; no silent partial apply occurs. Camera distance is not an independent FOV angle.

## Storage and failure behavior

`state/patches/<stage-id>/` contains originals, replacements, `original.index.bin`, `patched.index.bin`, the custom bundle and `manifest.json`. Apply creates a separately hashed `restore.index.bin` plus `transaction.json`. Retain these files while a patch is active. The SQLite profile is not the backup.

The index uses a stored-block Kraken container. No proprietary encoder DLL or upstream research executable is loaded. Stored blocks make the staged index larger than the original. Game loader/render compatibility is a separate acceptance test from decoder round trips.

Atomic publication uses NTFS hard links for completed temporary files, and same-directory rename for the index swap. Unsupported filesystem permissions fail before the index swap. Files are flushed before publication. Interrupted temporary files may remain; they are not active game bundles. Hash-verified recovery, not filesystem-wide power-loss atomicity, is the guarantee. Keep the game/Steam updater closed throughout the operation; process checks cannot eliminate every race with independently started programs.

Only one patch mutation runs at a time. A local process lock plus on-disk journals survive service restarts. Shutdown waits for mutation jobs. Interrupted transactions require recovery before switching. A restored stage can be reapplied if its original index fingerprint still matches.

## Selective updates

Steam hotfixes may change the executable and build number without changing the archive. **Recheck after update** handles this by reading every replacement and its original resource from the current game bundles through the saved original index. It also checks resources previously restored by selective toggles, backup fingerprints, owned bundles and Steam's completed build. Only matching evidence updates compatibility metadata; the live index and bundles remain untouched. Changed source bytes require Restore and fresh preparation. This establishes archive compatibility, not rendering behavior in a changed game executable.

Apply compares the installed profile with the selected feature values. It recomposes affected resources from their cached originals, including all enabled transforms that share those resources. A zoom-only change touches 16 resources with zone consistency enabled. The new bundle redirects those records; prior bundles and other records are retained. The original index backup is retained in every update stage.

Do not delete earlier stage folders: unchanged resource caches and bundle sources remain part of the active profile. The update manifest records parent stages and all managed bundles. Interrupted updates roll back only the new bundle when possible; full Restore returns to the original index. Patch-logic changes and a 16-bundle limit use the full rebuild path. A public Verify performs a fresh readback of every currently modified resource.

For maintainer validation, `node scripts/validate-selective-installed.mjs INITIAL_APPLIED_STAGE_ID` copies an applied full-profile archive into `state/validation/`, runs zoom changes and Restore there, and confirms the source index was untouched. This is an archive test, not a gameplay test.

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
