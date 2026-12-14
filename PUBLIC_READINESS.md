# Public preview audit — December 14, 2026

Recommendation: suitable for a limited preview with the documented limits; not a claim of complete PoE2 tool parity.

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
