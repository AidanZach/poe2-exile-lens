# oozextract dependency provenance

- Package: oozextract 0.5.7, pinned through Cargo.lock.
- Repository: https://github.com/lvlvllvlvllvlvl/oozextract
- Published crate source revision: 8acaeb2bc375dd56c413a83aae4e87156136fdac, from .cargo_vcs_info.json.
- Registry checksum: 890a74cc43300b8e482f62f989bcab89ec760921b0cea87aa5bbb7fdfef1c013.
- Declared license: MIT. The original package manifest is retained in oozextract-Cargo.toml.txt. The package has no separate LICENSE file or copyright header to reproduce; no author attribution has been invented.
- Runtime use: decompression library only, with optional CLI/async/wasm/SSE features disabled. No unoodle executable or upstream application was run.
- Reviewed build.rs: emits only the rustc check-cfg directive for nightly. Source searches found no different GPL/educational-only header in the Rust implementation. This is a targeted provenance review, not a line-by-line audit.
- Decoder checksum handling is incomplete upstream. Exile Lens rejects checksummed blocks and bounds input/output sizes, runs the decoder in a separate timed process, and refuses malformed results.
- Small format tests reference documented Oodle block commands and include literal, Mermaid run-length and LZB16 cases. They do not establish current POE2 corpus compatibility.

Index/hash/path-spec behavior was also checked against kengzzzz/tiny-poe2smoother revision 1115d94d4e246ec6ad78bf6457ed572c8062ad9b. Its first-party MIT notice is preserved separately in tiny-poe2smoother-LICENSE.txt. Its vendored C/C++ codec and compressor are not incorporated.

All transitive packages, versions and declared licenses are listed in reports/DEPENDENCY_AUDIT.json. The local advisory scan does not replace those licenses or certify all dependency behavior.
