# Campaign and event schemas

`data/campaign.json`: schema v1; dataset revision `p4wny-0f1a58dc1390`; 5 act groups, 81 zones, 273 tasks. Source commit, URL, file and license are embedded in the document. Imported text originated with P4wny and ExileXP; notices are in `third_party/`. Images are excluded.

The original file is preserved. `app/campaign.mjs` composes it with `data/campaign-acts-5-6.json` into schema v2: six active acts, 102 zones, 300 cues, plus `legacy_acts` containing the ten historical Interlude zones and 23 tasks. The extension adds `area_level` (published area level, distinct from a player recommendation), `role`, `source_refs`, `bosses`, quest catalogue, unresolved claims and metadata inspection candidates. Source IDs resolve to dated URLs in `sources`. Unknown levels are null. `next` contains guide choices and returns, not geometric adjacency; Act 6's hub has multiple branches.

Every new task has `completion_policy: requires_unambiguous_local_event`. No such task-completion rules are enabled yet. Reward benefits are reference values and must not be presented as claimed character stats. The native guide is read-only and follows zones automatically. Existing browser completion records remain historical user state, separate from observations. Normalization additionally handles Unicode compatibility and curly apostrophes; repeated area names stay ambiguous.

| Field | Meaning |
|---|---|
| `acts[].id`, `name` | Stable group and display name |
| `zones[].id` | Namespaced `act/source-zone-id` |
| `aliases` | Display-name alternatives; exact match after lowercasing/removing leading “The” |
| `level_hint` | Unverified guide recommendation, not a detected character level |
| `tasks[].id` | Stable source task ID for persisted completion |
| `tasks[].rewards[].kind` | Upstream reward classification; `perm` means permanent |
| `next` | Next guide step in the same act; not geographic adjacency |
| `layout` | Null until a licensed, validated layout template exists |
| `game_build_compatibility` | `unverified` until tested against an installed build |

A zone match returns `matched` with confidence 1 only for a unique normalized alias. This confidence describes name matching, not navigation accuracy. Unknown/ambiguous names do not advance the checklist. `layout` CLI transforms user-supplied normalized points through horizontal mirroring then clockwise quarter turns; it returns `template_only` evidence and unknown map match confidence.

Events have `schema_version`, `logged_at` (local log string), and a `kind` discriminant:

- `zone`: `zone`.
- `area`: `area_id`, `area_level` (never the character level).
- `level`: `character`, `class`, `level`.
- `reward`: nullable `character`, `text`; no automatic completion.
- `death`: named `character`.

Progress is explicit state scoped by profile and task ID. Levels/deaths require an exact character filter. A profile is manually selected; there is no automatic character identification or inference from party messages. The initial log window does not represent complete lifetime character history.

SQLite schema version is stored in `meta`. The v1 tables are `meta`, `events`, `cursors`, `tasks`, `runs`, and `encounters`. Future schema changes must migrate existing state transactionally rather than delete it.
