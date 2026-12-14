# Architecture

Version 0.1.0 uses a Rust capability executable, a dependency-free Node service, SQLite, a Tauri 2 native overlay and a preserved browser companion. Both interfaces consume the same capabilities available through the CLI.

```mermaid
flowchart LR
  Log[Client.txt, read only] --> Tail[Bounded incremental reader]
  Tail --> Core[Rust typed event parser]
  Core --> DB[(SQLite)]
  CLI[JSON CLI] --> Service[Local application modules]
  UI[Local browser] --> HTTP[Loopback HTTP + session token]
  Overlay[Native Tauri overlay] --> Bridge[Allowlisted native bridge]
  Bridge --> HTTP
  HTTP --> Service
  Service --> DB
  Service --> Core
  INI[Graphics INI, read only] --> Inspector[Allowlisted config inspector]
  Inspector --> Service
  Data[Versioned MIT campaign data] --> Service
```

## Modules and contracts

| Module | Responsibility |
|---|---|
| `src/parser.rs` | Typed, versioned events; system-message and chat separation; no filesystem access |
| `src/tools.rs` | Item inspection, benchmark statistics, normalized geometry transforms |
| `app/core.mjs` | JSON subprocess boundary; fixed executable path, no shell interpolation |
| `app/ingest.mjs` | 256 KiB batches, byte offsets, file identity, prefix/boundary checks, transactional event/cursor updates |
| `app/store.mjs` | SQLite schema v1, profiles, manual task state, currency-isolated run ledger |
| `app/inspect.mjs` | Read-only host/config/container reports and frame-time CSV adapter |
| `app/cli.mjs` | Structured CLI; shared service functions |
| `app/server.mjs` | 127.0.0.1 only; fixed routes/assets; origin/host checks; POST token; payload bounds |
| `web/` | Vanilla HTML/CSS/JS; no CDN or frontend framework |
| `native/src/` | Native window, global hotkeys, tray recovery, focus/bounds tracking and fixed loopback bridge |
| `native/ui/` | Embedded compact interface for all existing modules; no frontend framework |
| `app/patches.mjs`, `app/asset-tool.mjs` | Saved selections, source catalog, index-header validation and extracted-camera staging; no live archive writer |
| `src/archive/` | Bounded container decoding, path hashing/spec parsing, catalogue queries and exact resource extraction |
| `app/archive-tool.mjs` | Timed async reader process, one-job service controller, extraction manifests and camera-preview provenance |

SQLite uses WAL and a busy timeout. Event insertion and cursor advancement commit together. Event IDs hash the profile plus exact source log line, preventing duplicate replays across truncations/rotations. Unrelated chat is not stored. File truncation, replaced file identity, changed prefix or changed read-boundary bytes reset the cursor. In-place rewrites preserving both sampled regions can evade detection; filesystem notification and stronger generation checks are future work.

## Architecture decision

Use Rust/Tauri 2 with the already installed WebView2 runtime for the overlay. Retain Node's SQLite and HTTP modules as the shared local service. The native bridge only accepts known capability routes and bounded JSON, runs blocking requests off the UI thread, and attaches the service's mutation token internally. The native UI cannot navigate to remote pages. Window tracking follows the inspected MIT poe2overlay design; its notice is retained in third_party/. The smoother requires a newer Rust toolchain and has codec files with mixed terms, so its archive engine has not been imported wholesale.

The runtime makes no outbound HTTP requests. Discovery/research/audit scripts use the network only when explicitly run. Persistent state is separate from immutable campaign data and research references. HTTP clients cannot supply arbitrary log/config file paths. Authenticated archive analysis accepts a selected index path, performs read-only parsing and writes numbered extraction artifacts only under project state outside the selected archive directory. The native bridge exposes job start/status. No request accepts a shell command or game-output path.

## Practical limits

The Rust subprocess runs synchronously per new log batch; HTTP parsing and DB work are serialized. This is adequate for a personal companion, not a multiuser service. Logs in languages other than English and future format changes can remain unknown. Timestamps from Client.txt are not interpreted as UTC. Route data is not validated against a local game build. There is no inference of reward completion, hidden map state, or automatic screenshot capture.
