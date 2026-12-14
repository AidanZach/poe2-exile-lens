# Targeted security and reuse review

## Current execution and file boundaries

Only the project's own Rust and JavaScript code was run. Public research repositories were downloaded and inspected without executing their applications or release binaries. Existing host toolchains were used. The companion reads game logs/configuration; it does not attach to a process, simulate input, scan memory, patch an executable or contact a game account service. The asset prototype writes preview files only to project-local staging.

The user has now explicitly requested camera zoom. That changes the implementation scope, but the current build still does not apply archive modifications. The requested index pipeline must be validated against actual files, preserve originals and support reliable restoration before live use. Game-file changes may create account or integrity risks even when performed offline; backups address file recovery, not account consequences. This review does not claim approval by Grinding Gear Games.

## Local service controls

- Bind only to `127.0.0.1`; strict Host, Origin and fetch-site checks prevent accidental exposure through another hostname or site.
- Random per-process token on mutations; JSON content type, request/body bounds and timeouts.
- Fixed static-file/API allowlists; no HTTP endpoint for arbitrary filesystem paths or command execution.
- Fixed Rust binary/arguments with no shell interpolation. No runtime network calls, telemetry or automatic update mechanism.
- Render user strings as escaped text. Graphics inspector returns only allowlisted keys, excluding account, binding and build-planner sections.
- Parameterized SQLite statements; transactional event/cursor commits; separate progress profiles. Test fixtures are isolated under state/tests.

Loopback access is not authentication against another malicious program already running as the same user. Such a program can read local state and session endpoints. The service is a single-user tool, not a security boundary between OS users.

## Source and license observations

Tiny's root MIT license does not supersede codec file terms. GPL decoder and educational-only compressor source were found in its vendor directory. POE2AssetBrowser's codec README conflicts with a GPL source header. The C# smoother forks and Config Doctor have no identified project licenses in the pinned checkouts. Reliquary uses additional terms. These components are research references, not incorporated dependencies. The reuse notices actually applicable to this build are retained in `third_party/`.

No code from unclear-licensed repositories or commercial release binaries is required by the MVP. LibGGPK3 is an AGPL candidate for future archive work; selecting a compatible licensing model is an engineering decision still to be made, not a protection bypass.

## Dependency and test evidence

OSV was queried for all 15 pinned Rust packages. Three initial serde_json findings were addressed by updating to 1.0.157; the repeat scan returned zero advisories on the recorded date. See the JSON report for scope. There are zero npm packages to audit. Research dependency graphs are static lockfile/declaration inventories; they were not resolved or comprehensively vulnerability-scanned.

Core tests cover recognized system messages, unknown states, item values, layout bounds and metric units. Integration tests cover Unicode partial reads, duplicate events, replaced/truncated files, SQLite restart recovery, profile isolation, chat spoofing, file non-mutation, currency separation, HTTP origin/token/path controls. Browser testing verified checklist persistence and reversal, actual settings inspection and item parsing, with no console errors observed.

Remaining assurance work: archive parser fuzzing, codec-specific memory/resource bounds, backup integrity, atomic apply/restore and rollback failures, live-build compatibility, OS/runtime advisory review, and a broader source audit before distributing a native asset tool.
