# Acts 5 and 6: route and reward evidence

The guide includes 31 area references, 50 objective cues, 15 quest records and six permanent-reward routes. Earlier-act data and historical Interlude records are preserved. Native guidance follows Client.txt zone events without manual checkboxes.

| Act | Location and claim steps | Benefit |
|---|---|---|
| 5 | Clear the Cisterns Waterwheel Roach Nests; return to Elwynian; drink Mysterious Vial | +5% maximum Life |
| 5 | Defeat Thrax in the Grand Arena; return Veronica to Cedrus or Elwynian; use book | +2 weapon-set points |
| 5 | Finish the Heart of the Blight encounter in Blighted Crypt; consume Gemcrust Skull | +40 Spirit |
| 5 | Defeat Armando in Den of Pleasure; collect and use book | +2 weapon-set points |
| 6 | Finish the three rescue branches; defeat Oriana in her Dream; use book | +2 weapon-set points |
| 6 | Defeat the Beast in Nexus of Nightmare; speak to Doryani at Ziggurat Refuge; use book | +2 weapon-set points |

The [Act 5 video](https://www.youtube.com/watch?v=ni300S-kN-s) and [Act 6 video](https://www.youtube.com/watch?v=7_ZybvLkVak) were verified by the project owner as 1.0 references. They were not independently viewed by the coding agent. The [ZiggyD playthrough](https://www.youtube.com/watch?v=miC-5JEQv-g) and [Beast guide](https://www.youtube.com/watch?v=24kBxKCO21Q) remain further references, not grounds for invented timestamps or phase timings.

The supplied full-campaign reference total is 24 weapon-set points and 100 Spirit. These six cards contribute eight points, 40 Spirit and 5% maximum Life. Neither is a detected character balance.

## Installed evidence

Steam build 27353744 verifies the Vial's 5% Life stat, the Skull's 40 Spirit stat and four two-point book descriptions. Quest links include Act5TrarthanGladiator → Cyclops book, Act5DenOfPleasure → DwarvenPipeBossSkillBook, and A6Beast → Beast book. The internal DwarvenPipe name does not justify moving the Den reward to another boss.

All 31 guide areas have installed candidates. Twilight Watchtower has variants at levels 57 and 60; live area ID/level identifies the current variant. Ziggurat Refuge is act 10/endgame and level 65 in the installed table, presented as the Act 6 handoff without relabeling the underlying data. Oriana's Dream is level 63. Live logged levels take precedence over reference levels.

`app/campaign-evidence.mjs` uses bounded, validated table prefixes. Unknown layouts fail rather than yield speculative fields. `scripts/validate-priorities.mjs STAGE_UUID` refreshes local read-only evidence against the applied index fingerprint.

## Automatic progress boundaries

The watcher imports new log lines every two seconds, retains partial lines, detects rotation/truncation, deduplicates events and clears the current area on loading scenes. Zone names/aliases select guide areas. Area ID/level can disambiguate variants.

Zone entry does not prove boss death, quest completion, reward pickup or consumption. Installed quest flags describe definitions, not this character's state. Cards remain reference instructions with unknown completion. No encounter coordinates or seeded route geometry are invented.

Supporting records: [Pleasure and Pain](https://poe2db.tw/us/Pleasure_and_Pain), [The Edge of Oblivion](https://poe2db.tw/us/The_Edge_of_Oblivion), [Act 5](https://poe2db.tw/us/Act_5) and [Act 6](https://poe2db.tw/us/Act_6). Evidence types and links are explicit in `data/campaign-acts-5-6.json`.
