# Asset architecture and camera zoom

> Latest update: Steam build 27353744 is installed. Five controls across seven actual resources, including shared native icon shaders, are implemented with journaled Apply/Restore and installed-resource verification. Distant icon availability and in-game acceptance remain pending. [Installed findings](INSTALLED_BUILD_REPORT.md) and [current workflow](PATCH_WORKFLOW.md) supersede older pre-installation status below.

## What the selected index does

The screenshot selects the index in the game's `Bundles2` directory. The indexed public source uses the filename `_.index.bin` (the leading underscore matters). High-quality assets may have a separate index, as shown in the screenshot; support for that variant is not yet validated.

The index maps path hashes to a bundle number, uncompressed offset and byte length. The associated `*.bundle.bin` containers hold the resource bytes. Selecting the index gives an asset tool access to that mapping; it does not mean all changed resource contents live in the index itself.

The pinned tiny-poe2smoother implementation decodes resources, writes replacements to a generated bundle, and updates index records to point to those replacements. Its standalone-client adapter can instead locate the Bundles2 index inside `Content.ggpk`. See `src/bundle/index.rs`, `replacements.rs` and `store.rs` at commit `1115d94d4e246ec6ad78bf6457ed572c8062ad9b` in the research checkout.

```mermaid
flowchart LR
  Index[Bundles2/_.index.bin] --> Records[Path hash → bundle, offset, size]
  Records --> Bundle[Associated bundle file]
  Bundle --> Decode[Decode selected resource]
  Decode --> Camera[metadata/characters/character.ot]
  Camera --> Preview[Zoom preview and original hash]
  Preview --> Stage[Staged replacement bundle]
  Stage --> NewIndex[Updated staged index]
  NewIndex --> Validate[Round-trip and compatibility validation]
```

The replacement-bundle and rewritten-index steps remain unimplemented. A separate Rust reader now decodes loose indices and their nested path bundles, resolves paths and extracts selected resources by chunk range. `asset-index` remains the lightweight 60-byte header check; `asset-read`, `asset-extract` and `asset-analyze` use the decoder. Fixture validation is complete; the actual installed archives remain unavailable. See ARCHIVE_READER.md for usage and limits.

## Camera mechanism verified in source

The primary camera resource in the inspected implementation is UTF-16 text at `metadata/characters/character.ot`. The zoom patch adjusts a `CreateCameraZoomNode(5000.0, 5000.0, multiplier)` call in the initial-position handler. The fuller upstream feature also removes scripted camera/pan overrides from other `.ot`/`.otc` resources. A character-only change can therefore be overridden by zone scripts; it is not full behavioral parity.

The first Exile Lens transformer stages this specific resource from an extracted file, preserving encoding/BOM/newlines and unrelated statements. It refuses malformed or ambiguous script structures rather than silently replacing a whole line. This is a build-time prototype, not proof that a current game build accepts the changed resource. The archive writer must resolve the source span, back up original bytes and mapping, and round-trip the output before applying anything.

## Storage and codecs

Loose Bundles2 containers have a numeric header with compressed/uncompressed sizes, encoding and a chunk-size table. The current source uses 256 KiB chunks; this is a format observation, not a promise that every future archive matches it. GGPK is a record container with directory/file records; the inspected code handles path encodings differently by version. Nested index path data can itself require bundle decoding.

The mixed-license C/C++ codec stack from the research applications was not incorporated. The reader uses pinned oozextract 0.5.7 as a Rust dependency, with provenance in third_party/oozextract-NOTICE.md and targeted malformed-data tests. tiny-poe2smoother's root MIT label does not cover its GPL/educational-only vendor files. LibGGPK3 remains an unselected AGPL-3.0 alternative. No compressor or archive writer has been integrated.

## Information boundaries

Static resource definitions can describe camera behavior, visuals and object metadata. They do not establish the procedural instance layout, current encounter state or information not provided by the server. A screenshot of map icons is evidence of advertised UI behavior, not of the mechanism or completeness of undiscovered encounter locations. Camera zoom is now explicitly requested; hidden-state extraction and protection bypasses are separate and remain out of scope.
