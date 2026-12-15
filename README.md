# Exile Lens — POE2 map tools and campaign overlay

Compact Windows overlay with Tab-map reveal, transparent unexplored floors and light-blue outlines, map icons, Atlas fog, camera-distance patches and a campaign guide that follows Client.txt. Acts 5 and 6 include specific reward locations and claim steps.

**[Download Windows x64 ZIP](https://github.com/AidanZach/poe2-exile-lens/releases/download/v0.1.0-preview.6/Exile-Lens-v0.1.0-preview.6-windows-x64.zip)** · **[Release and checksums](https://github.com/AidanZach/poe2-exile-lens/releases/tag/v0.1.0-preview.6)**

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

**PREPARED is not APPLIED.** Checked boxes are selections. A friend's new installation must complete Apply before launching the game; preparing files alone changes nothing in POE2.

If Apply fails, its exact error stays beside the controls, including after restarting. Use **Copy error details** to share the app version, Steam build, selected controls and failure reason. The copy removes Windows user-folder names; review it before sharing. An unfinished Steam update blocks Apply even on a new installation. Finish the update, close POE2 and retry. A completed update on an already patched installation may need **Recheck after update**. Archive analysis alone does not establish that Apply succeeded.

Changing zoom now rebuilds only camera resources: 16 with zone consistency enabled. Other setting changes rebuild their affected resources, preserving shared settings and existing bundles. Values are rebuilt from original bytes, so lowering zoom does not compound the earlier change. A matching prepared stage is reused. Patch-logic updates or 16 accumulated bundles trigger a full rebuild. Every update still requires POE2 to be closed and relaunched.

**Restore** remains visible and clickable. It restores the original index and removes all owned bundles across selective updates. If the game is open, an operation is running, or a backup fails validation, it explains what must happen first. Keep the entire `state/` folder. Double-clicking Exile-Lens.exe again shows the existing overlay after it has been hidden.

After a Steam update, use **Recheck after update**. If Steam left the patched index intact, it validates all replacement bytes and the original resources underneath them before accepting the new build, without changing game files. If Steam replaced the index, it retires the obsolete transaction and prepares against the new build without automatically applying. Older transactions without recorded build evidence require inspection.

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
| Header X / Alt+F4 | Quit overlay and its local service |
| Tray menu | Recover visibility or quit |

Closing waits for active analysis, patch and capture operations to finish safely. The overlay then exits with its WebView processes. Use Ctrl+Shift+Space to hide it while keeping it running. Launch Exile-Lens.exe again to reopen after quitting.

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

Steam builds **27353744** and **27379638** were inspected. The 14-control profile changed 19,431 unique resources and passed complete readback. Preview 4's isolated snapshot of build 27379638 passed 2.1 → 1.2 → 2.1 zoom updates, retaining 19,415 resources and writing a 21 KB bundle for each 16-resource camera change, followed by full readback and byte-exact Restore. Tests cover archive bounds, schema drift, apply/restore, interruption recovery, Steam update handling, log following and reward evidence.

Preview 5 revalidated Steam hotfix **27398086**: all 19,431 replacement resources and their original source resources matched, with the game index and restore backup unchanged. The 23 priority map/camera resources and all 31 Act 5/6 area references passed the installed-data audit. The user confirmed Tab-map transparency, checked icons and 2.1× zoom look correct in the updated game. A separate installed-data snapshot also passed selective zoom changes and byte-exact Restore. This does not establish complete coverage of every undiscovered encounter or compatibility on every machine.

Map reveal and a downward zoom change were user-confirmed. Act 5 fog appearance on another installation and complete distant-icon coverage still need gameplay checks. Future builds and other machines are not guaranteed. Broad destructive visual options remain disabled. GGPK and high/low index variants are unsupported: select the main index.

Live FPS capture is not ready: the inspected NVIDIA component produced no frames, including with a one-time elevated helper. CSV analysis works; no FPS improvement is claimed.

See the [public preview audit](PUBLIC_READINESS.md) for fixed failures, current limits and the remaining gameplay checks. Preview 2 reports missing/changed patch bundles and restore backups; it does not treat a past APPLIED journal entry as proof that the files are still intact.

## Package and maintain

```powershell
cargo build --release --locked --offline
cargo build --release --manifest-path native/Cargo.toml --locked --offline
node scripts/package-release.mjs v0.1.0-preview.6
```

Before replacing an older version, close the overlay and stop its local service while no patch operation is running. Preserve `state/` in the same installation folder. Preview 2's `Stop-ExileLens.ps1` requests graceful shutdown and finishes active operations before exiting; it never force-kills the service. There is no in-app updater.

To update to Preview 6, quit the old overlay from its tray menu and run its `Stop-ExileLens.ps1`. Extract the ZIP into the existing Exile Lens folder and replace program files while retaining `state/`. Restart Exile-Lens.exe. Existing Preview 3–5 patches remain active; use **Recheck after update** with POE2 closed if a Steam build warning appears. Older patch logic is rebuilt by **Apply selections**. Installing the update alone does not change game files. If moving to another folder instead, restore with the old installation first. From Preview 6 onward, X also stops the local service.

Packaging uses an explicit allowlist, includes dependency notices and a SHA-256 inventory, and excludes user state, game bundles, logs and research checkouts. ZIP that output and publish its checksum. Runtime paths resolve from the extracted folder, not the build machine. Preserve state during updates; restore before relocating.

MIT for this project's code; third-party notices are in [third_party/](third_party/). No game assets are redistributed. [Patch workflow](PATCH_WORKFLOW.md) · [Architecture](ARCHITECTURE.md) · [Release notes](RELEASE_NOTES.md).
