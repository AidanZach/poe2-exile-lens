# Public preview audit — December 14, 2026

Preview 3 includes the corrections below. Fog appearance, zoom distance and undiscovered-icon coverage still require the gameplay checks listed here; do not present them as verified in-game.

## Fixed for preview 3

- The previous tint transform retained the native frontier blend, which can add 50% opacity. The corrected transform removes that fill, makes unexplored walkable floor transparent and tints outlines light blue. Explored colours, geometry transparency keys and the game's opacity controls remain intact.
- The reveal floor now changes only the visibility channel; unrelated channels remain untouched.
- Patch preparations record a transform revision. Updated logic rebuilds an otherwise unchanged profile, and outdated prepared stages cannot be applied directly. Restore remains available for older transactions.
- Archive extraction and staging now resolve their allowed directories from the actual executable location. Preview 2's core retained a build-machine path even though the overlay itself was portable. A relocated-folder test now exercises extraction, staging, Apply and byte-exact Restore.
- The index picker separates the initial directory from the filename and normalizes saved forward-slash paths, fixing Windows error 12290. Its regression test covers spaces and non-ASCII folder names.

Validation: the two shader previews were generated from hash-verified installed originals and passed a standalone FXC syntax compile with stubbed engine macros and colour output. This does not establish game rendering. Automated archive tests use synthetic game assets. No installed game files have been changed for this correction yet.

Pending gameplay checks:

1. Capture the currently installed profile with the Tab map open before changing it.
2. Compare the corrected fog at the same location and settings: transparent unexplored floor, readable light-blue outlines, no solid blue frontier veil.
3. Compare camera distance 1.0 and 1.8 at fixed landmarks, relaunching after Apply. Check a zone transition for scripted zoom resets.
4. Observe checkpoint and encounter icons before approaching them, then compare after discovery. Only observed icon categories can be marked verified; shader visibility changes cannot establish missing draw data.

The current installed transaction and its backup are retained for the baseline comparison.

## Fixed for preview 2

| Failure | Result |
|---|---|
| Discovery ran before Client.txt existed | The watcher checks for the newly created log on subsequent ticks. |
| Index manually selected outside discovered installs | Campaign following uses the selected installation's log. An explicit `--log` keeps precedence. |
| Install switched with old campaign events saved | Current-area evidence is scoped to the selected log. History remains preserved. |
| Patched index changed externally, or bundle/backup disappeared | Status reports the problem; APPLIED requires current evidence. Restore eligibility reflects the backup and payload checks. |
| Apply clicked again with identical settings | Fingerprints are checked; no new stage or game-file writes. |
| Fresh installation sees a game patched by another copy | Camera is reported as uninspected. Staging refuses an existing Exile Lens custom bundle without its original transaction. |
| Stop script used during Apply/Restore | Shutdown waits for active work and never force-kills the service. |
| Older service left running during an upgrade | Startup rejects the version mismatch. |
| Readiness claimed with WebView2 missing or a protected folder | Doctor reports the missing prerequisite or write-access failure. |

## Remaining limits

- **FPS:** no validated live capture. CSV analysis works; do not advertise FPS gains.
- **Camera:** installed resource changes have been read back, but an in-game before/after comparison is still required. The slider selects a file patch; it is not live FOV control.
- **Icons:** visibility changes cannot establish every undiscovered encounter at every distance. Full coverage remains unverified.
- **Campaign:** automatic area following, not verified quest completion or item consumption. Act 5/6 route details combine installed definitions and user-verified video references; no complete gameplay walkthrough was independently reproduced.
- **Items/layouts:** reference utilities, not live pricing, automatic encounter recognition or map matching. Text entry is disabled while the game is open to preserve focus.
- **Distribution:** unsigned Windows x64 preview requiring WebView2. No in-app updater. Preserve the installation's state/ and restore before relocating it. Patch publication uses hard links and requires a filesystem that supports them, such as NTFS.
- **Acceptance:** independent machines, exclusive fullscreen, DPI variations and final camera/icon gameplay behavior need testing. A portable smoke test on the development machine is not a substitute.

## Validation scope

Automated tests exercise synthetic archives and actual Windows file operations without changing the installed game. Installed-build byte verification from the previous preview remains documented in README.md. No new live-game Apply was performed during this audit.
