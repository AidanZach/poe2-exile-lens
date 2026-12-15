# Exile Lens — POE2 map tools and campaign overlay

Compact Windows overlay with Tab-map reveal, transparent unexplored floors and light-blue outlines, map icons, Atlas fog, camera-distance patches and a campaign guide that follows Client.txt. Acts 5 and 6 include specific reward locations and claim steps.

**[Download Windows x64 ZIP](https://github.com/AidanZach/poe2-exile-lens/releases/download/v0.1.0-preview.3/Exile-Lens-v0.1.0-preview.3-windows-x64.zip)** · **[Release and checksums](https://github.com/AidanZach/poe2-exile-lens/releases/tag/v0.1.0-preview.3)**

## Fastest installation

1. Download the ZIP. Choose **Extract All** into a writable folder, such as `Documents\Exile Lens`.
2. Double-click **Exile-Lens.exe** inside that folder. Keep the other files beside it.
3. Choose the game's **Bundles2\_.index.bin** when prompted. Steam installs are detected automatically. Launch POE2 once first to generate its log.

Node.js and both app executables are included. **No npm install, Rust, Git, account login or build tools are needed.** Requires Windows x64 and [Microsoft WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/); the launcher reports a missing runtime.

This is an unsigned preview. The launcher starts its bundled PowerShell script hidden, using a process-only execution policy; it does not change your system policy or request administrator access. Keep the installation folder: `state/` contains progress and patch restore data. Restore patches before deleting or moving an installation with active patches.

## Give this to your coding agent

> Set up Exile Lens from https://github.com/AidanZach/poe2-exile-lens. Read README.md and AGENTS.md. Prefer the Windows release ZIP, verify its SHA-256 against the release's SHA256SUMS.txt, extract to a writable folder, and run scripts/doctor.mjs with runtime/node.exe. Launch Exile-Lens.exe and confirm the local service is healthy. Discover this computer's POE2 installation; never reuse another user's paths or state. Leave game files unchanged until I choose patches and Apply. Do not install a Rust toolchain unless I ask to develop the source.

Run these from the extracted folder:

```powershell
.\runtime\node.exe .\scripts\doctor.mjs
Invoke-RestMethod http://127.0.0.1:4782/api/health
.\runtime\node.exe .\app\cli.mjs status
```

First launch performs local Steam/log/config discovery. After installing or moving POE2, refresh it:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\discover-host.ps1
```

If Steam detection misses a custom install, choose the main index in Visuals. The watcher follows that installation's `logs/Client.txt` and detects it when the game creates it. If the log is elsewhere, stop the existing service and run `runtime\node.exe app/cli.mjs serve --port 4782 --log "D:\Game\logs\Client.txt"`, then launch the overlay. This explicit override takes priority over automatic discovery. Keep that service running. Do not post `HOST_MANIFEST.json`, `state/` or `logs/` in public issues.

## Map, fog and zoom

Open the **sliders button in the guide header → Visuals**. Choose camera distance, map reveal, blue fog, icons or Atlas fog. Brightness, tint and icon size are under **Map readability**.

**Moving a slider selects a value; it does not change the running game.** The panel distinguishes installed and selected values. Camera distance is zoom, not FOV in degrees.

1. Close POE2.
2. Choose settings and click **Apply selections**. Wait for **APPLIED**.
3. Relaunch POE2 to load the resources.
4. To undo, close POE2 and click **Restore**.

**Save for later** preserves selections without applying them. First launch selects no patches. Apply builds changes from your own installed resources, validates their format, creates a custom bundle and backs up the original index. Restore checks fingerprints and refuses unrelated or updated indices.

After a Steam update, **Recheck after update** can retire the obsolete transaction and prepare against the new build. It does not automatically apply or overwrite the updated index. Older transactions without recorded build evidence require inspection.

Native icons become visible where the client has the corresponding draw data. Complete coverage of every undiscovered encounter at every distance is not verified.

## Campaign guide

The 300 × 260 guide follows recognized local-log zone changes and shows area levels. It has no manual run logging or completion checkboxes. Acts 5–6 include 31 areas, rescue branches, bosses, return visits and six expandable reward cards:

| Act | Route | Reward |
|---|---|---|
| 5 | Cisterns Waterwheel → Elwynian → drink Vial | +5% maximum Life |
| 5 | Grand Arena / Thrax → return Veronica → use book | +2 weapon-set points |
| 5 | Blighted Crypt / Heart → consume Gemcrust Skull | +40 Spirit |
| 5 | Den of Pleasure / Armando → use book | +2 weapon-set points |
| 6 | Oriana's Dream / Oriana → use book | +2 weapon-set points |
| 6 | Beast → Doryani at Ziggurat Refuge → use book | +2 weapon-set points |

These are rewards to claim, **not detected character completion**. Installed tables establish item definitions; the owner's verified 1.0 video references establish route details. Client.txt does not provide verified complete quest or item-consumption state. See [campaign evidence](CAMPAIGN_ACTS_5_6.md).

| Control | Action |
|---|---|
| Ctrl+Shift+Space | Show/hide |
| Ctrl+Shift+X | Mouse pass-through |
| Header sliders button | Open controls |
| Header minus | Collapse to a 38-pixel header |
| Tray menu | Recover visibility or quit |

The original browser companion remains at http://127.0.0.1:4782 with shared local data. Windowed/borderless game mode is the practical starting point; exclusive fullscreen and every DPI combination have not been validated.

## Develop from source

Prerequisites: Windows x64, Node.js **22.13+** (26.15 LTS used for this release), Rust **1.93+ MSVC**, Visual Studio C++ build tools with Windows SDK, and WebView2. There are no npm dependencies.

```powershell
git clone https://github.com/AidanZach/poe2-exile-lens.git
cd poe2-exile-lens
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\setup-source.ps1 -Launch
```

Setup fetches both locked Cargo graphs, builds the core and native host, discovers local files and checks readiness. It does not install system prerequisites or patch POE2. Cached builds use `--locked --offline`.

```powershell
npm test
npm run check
cargo fmt --check
cargo test --manifest-path native/Cargo.toml --locked --offline
cargo fmt --manifest-path native/Cargo.toml --check
```

UI changes are embedded in the native executable: close the overlay and run `Start-Overlay.ps1 -Build`. Core: `src/`; service/patch logic: `app/`; native host/UI: `native/`; campaign reference: `data/`. Read [AGENTS.md](AGENTS.md); keep business logic out of UI handlers.

## Validation and current limits

Steam build **27353744** was inspected. The 14-control profile changed 19,431 unique resources and passed complete readback plus byte-exact Restore/reapply. The 23 priority map/camera resources were freshly read back. Tests cover archive bounds, schema drift, apply/restore, interruption recovery, Steam update handling, log following and reward evidence.

Map reveal was user-confirmed. Exact zoom appearance and complete distant-icon coverage need further gameplay checks. Future builds and other machines are not guaranteed. Broad destructive visual options remain disabled. GGPK and high/low index variants are unsupported: select the main index.

Live FPS capture is not ready: the inspected NVIDIA component produced no frames, including with a one-time elevated helper. CSV analysis works; no FPS improvement is claimed.

See the [public preview audit](PUBLIC_READINESS.md) for fixed failures, current limits and the remaining gameplay checks. Preview 2 reports missing/changed patch bundles and restore backups; it does not treat a past APPLIED journal entry as proof that the files are still intact.

## Package and maintain

```powershell
cargo build --release --locked --offline
cargo build --release --manifest-path native/Cargo.toml --locked --offline
node scripts/package-release.mjs v0.1.0-preview.3
```

Before replacing an older version, close the overlay and stop its local service while no patch operation is running. Preserve `state/` in the same installation folder. Preview 2's `Stop-ExileLens.ps1` requests graceful shutdown and finishes active operations before exiting; it never force-kills the service. There is no in-app updater.

To update to Preview 3, extract the ZIP into the existing Exile Lens folder and replace program files while retaining `state/`. Restart Exile-Lens.exe. With POE2 closed, use **Apply selections** to rebuild an existing profile with the corrected fog logic, then relaunch POE2. Installing the update alone does not change game files. If moving to another folder instead, restore with the old installation first.

Packaging uses an explicit allowlist, includes dependency notices and a SHA-256 inventory, and excludes user state, game bundles, logs and research checkouts. ZIP that output and publish its checksum. Runtime paths resolve from the extracted folder, not the build machine. Preserve state during updates; restore before relocating.

MIT for this project's code; third-party notices are in [third_party/](third_party/). No game assets are redistributed. [Patch workflow](PATCH_WORKFLOW.md) · [Architecture](ARCHITECTURE.md) · [Release notes](RELEASE_NOTES.md).
