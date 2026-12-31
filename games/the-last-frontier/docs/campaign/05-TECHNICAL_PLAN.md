# 5. Technical plan

## Audit

Version 0.5.0 at `e4c2750`, before step 5.1. Type check, lint, build, 160 unit tests and 29 browser tests passed on that commit. **The right-hand column is what step 5.1 set out to change; see [Built in step 5.1](#built-in-step-51).**

| System | Ready to carry a campaign | Has to change |
| --- | --- | --- |
| `WorldState`, `Mind`, `Bonds` | Decisions with fixed answers, places, outcomes, intelligence, trust, pair bonds, strict repair on load. **This becomes the campaign state; no second engine** | Lists of allowed values cover M1 only. Person status knows only well, hurt, sheltering |
| `StoryDirector` | Events, opinions, topics, remarks, overheard talk, hints | The junction, aiming at the elder and `open(id)` are written into the class |
| `MissionManager` | Data-driven, optional goals, story gates | One mission per game. Restoring a save from another mission is **silently ignored** |
| `EncounterDirector` | Joining, reviving, orders, checkpoints | Range and junction are written into the class |
| `Simulation` | Headless, owns all rules | Imports Mission 01, its people and its objects directly |
| World data | Terrain, roads, forest, buildings and path grid all come from one description | It is a set of module constants with one cache. 26 source files depend on it or on Mission 01's data |
| `GameEngine` | Clean start and end of a session | The valley is built once at start-up and never removed |
| `SaveManager` | Strict parser, checkpoint, memory fallback | Rejects any version but 1. Places are checked against Mission 01's list. One slot |
| Conversations | First person framing, faces, gestures, choices | One person at a time holds the view. No scenes with several people |
| Interface | Menu, notes, completion screen | No campaign, briefing or record screens |

**Two faults waiting to happen, found in this audit**

1. `parseWorld` keeps at most 200 topics and drops the rest without a word. Mission 01 alone can use close to 90 (41 conversations, 22 reported findings, 17 remarks, 7 overheard). At that rate a campaign would start forgetting conversations in Mission 03.
2. Trust runs from -100 to 100 and its steps were tuned for one mission. Changes shrink near the limits, but six missions of the same size would still push people towards an extreme.

**Measured for level changes** (this machine, no graphics card): terrain 1.1 s, buildings 0.26 s, path grid 0.17 s, first simulation 0.26 s. Textures and shaders come on top and are not measured yet.

## Campaign state

```ts
// data/campaign/missions.ts
type MissionId = 'm01_silent_valley' | 'm02_ghost_signal' | 'm03_forgotten_station' | 'm04_lines_of_trust' | 'm05_no_return' | 'm06_last_frontier';

// Extends WorldState. Everything is a named fact.
interface CampaignSave {
  mission: MissionId;                                   // being played, or next
  completed: { id: MissionId; at: number }[];           // no stored text: summaries are written from facts, so wording can improve
  evidence: Record<EvidenceId, 'held' | 'copied' | 'given' | 'lost'>;
  people: Record<CastId, 'with_us' | 'elsewhere' | 'hurt' | 'held' | 'lost'>;
  villagers: 'devgarh' | 'home' | 'school' | 'ridge';
  ending: { id: 'A' | 'B' | 'C'; facts: EndingFacts } | null;
}
```

| Needed | Where it lives |
| --- | --- |
| Mission completion | `completed`, plus `WorldState.outcomes` |
| Major decisions | `WorldState.decisions`, extended with the ids in 04-BRANCHING |
| Intelligence | `WorldState.intel` |
| Evidence | New `evidence`: knowing something and being able to prove it are different |
| Trust and relationships | `Mind` and `Bonds`, unchanged |
| Character status, squad availability | `people`. Availability is **worked out** from it, never stored twice |
| Civilians | `villagers`, plus `truth` |
| Mission consequences | `WorldState.places` |
| Ending eligibility | **Worked out** by one pure function, `endingFacts(world, campaign)`, tested against `branching-model.mjs` |

**Rules**

- Conditions in story data may ask for a decision, an event, a piece of evidence, a status or a trust **band** ("firm"). Never a number, never a sum. Lint-style tests enforce it.
- Between missions trust keeps its band and is pulled a third of the way to that band's middle, so later acts still matter.
- `StoryDirector` stays the only writer.
- Topic and event ids of M2 to M6 carry their mission as a prefix. Mission 01 ids stay as saved.

## Mission progression

```ts
interface MissionPackage {
  def: MissionDef; level: LevelDef; cast: CastEntry[]; objects: InteractableDef[];
  encounters: EncounterDef[]; dialogue: Script; topics: Topic[]; remarks: Remark[]; briefing: SceneDef;
  enter(c: CampaignView): Setup;      // who is here, which routes are open, what has changed
  leave(w: WorldState): Consequence;  // what is written down at the end
}
```

- **Level:** `LevelDef` holds what `layout.ts` holds today, plus height function, light, weather, sound and buildings. Every system receives the level instead of importing it. Mission 01 becomes the first package with **identical** data, checked by comparing terrain, colliders and path grid byte for byte.
- **Objectives** gain two abilities, both optional: `when` (exists only if a fact holds) and `next` (goes on to a named objective). Mission 01 uses neither.
- **Encounters** become data: people, places, notice text, outcomes, ways out.
- **Underground** uses the same ground grid as a tunnel floor, with walls and roofs as building parts and no sky. The path grid cannot handle two floors above one another, so the station is on one level with ramps.
- **Changing level:** end the session, remove the old world and free its graphics memory, build the next, warm up its materials, start. A test repeats this and compares graphics memory.

## First-person scenes

`SceneDef` is a list of beats played by an extension of the existing `ConversationStage`:

- Beats: somebody walks to a mark, looks, speaks, gestures, hands something over; a light or a sound changes; the player's view is **drawn** towards something and can always look away.
- The camera stays at the player's eyes and the existing first-person tests are extended to cover every scene. No cuts except a fade between missions.
- At most three scenes per mission: briefing, one turning point, the way out. None over 90 seconds of reading. All can be skipped and the choices still appear.
- Several people can speak in one scene; whoever speaks gets the player's attention, the others react.

## Saves

| Step | Rule |
| --- | --- |
| Version | `SAVE_VERSION` becomes 2. `migrate()` runs 1 to 2, later 2 to 3, each a pure function |
| 1 to 2 | Adds `campaign` with Mission 01 current or complete. Story from versions before 0.5 is worked out as today |
| Backup | The untouched version 1 save is kept once under its own key before the first write |
| Fields by mission | Position, doors, enemies and discovered places belong to the mission they were saved in and are checked against that mission's level |
| Mission start | A snapshot at each mission's start enables "Replay from here" |
| Replay | **As built:** a finished mission is played again beside the campaign, in its own slots. It never replaces anything |
| Limits | Topic and event limits raised to 4,000, with a test that a full campaign survives |
| Damaged save | Is set aside, not overwritten. Falls back to the checkpoint, later also to the mission start, and tells the player |
| Newer save, older game | From version 2 on it is recognised, set aside and named as such, and no older progress is offered in its place |
| Older game, newer save | Treated as missing by 0.5.0, as any unknown version is. Cannot be changed in released code. Stated in the notes |

**Tests:** the 16 saves already in `tests/fixtures/old-saves.json` plus eleven real 0.5.0 saves load, keep every fact and finish Mission 01 (done in 5.1), **and** start Mission 02 with the right people and facts (5.2 and 5.3).

## Built in step 5.1

| Part | Where | Now true |
| --- | --- | --- |
| Level | `game/world/Level.ts`, `data/levels/silentValley.ts` | Terrain, buildings, path grid, map, weather and lights are given a `LevelDef`. Several can exist at once and be let go |
| Mission | `game/missions/MissionPackage.ts`, `data/missions/mission01Package.ts`, `data/campaign/missions.ts` | `Simulation`, the engine and the interface work for whatever package they are given |
| Encounters | `EncounterDef` | Any number per mission, each with its own people, notices, outcomes and way out |
| Story rules | `StoryRules` in `mission01Story.ts` | `StoryDirector` names no place, person or event of Mission 01, except when it reads saves from before 0.5 |
| Campaign | `game/campaign/CampaignState.ts` | Beside `WorldState`, holding only what that does not: missions done, evidence, whereabouts, villagers, ending |
| Saves | `game/save/migrate.ts`, `SaveManager.recover` | Version 2, backup of the old file, fallback, message in the menu |

**Not built yet, on purpose:** `enter`, `leave`, `when`, `next` and `SceneDef` belong to 5.2, because nothing can use them before. The building code of the valley (`structures.ts`, `details.ts`, `junction.ts`) stays its own; a new level brings its own builder and shares `StructureBuilder`.

**How it was proven:** a small invented mission on an invented level, in `tests/unit/secondMission.ts`, runs, fights, finishes, saves and loads without touching the valley's data.

## Campaign interface

Same type, colours and spacing as today.

| Screen | Holds |
| --- | --- |
| **Campaign** (from the main menu) | Six missions, where you are, continue, replay from here |
| **Briefing** | Played in the world. A one-page written version for reading again |
| **Record** (extends Field Notes) | Findings, evidence and its state, people in words, decisions in the order they were made |
| **Mission summary** | What happened, what it changed, no score and no percentages |
| **Ending** | The epilogue walk, then a page of facts. Other endings are hinted at only after the first |

Relationship summaries keep the present wording ("Trusts you"). Undiscovered branches are never listed, to avoid spoilers.

## Built in step 5.2

| Part | Where | Now true |
| --- | --- | --- |
| Next mission | `game/campaign/progress.ts` | A finished save becomes the start of the next mission. The finished one is kept as a backup |
| Level change | `GameEngine.enterLevel`, `WorldManager.dispose` | Going back and forth does not add graphics memory, checked in the browser |
| Replay | `SaveManager`, `GameEngine.replay` | Marked in the save itself, own slots, compared at the end |
| Campaign screen | `components/menus/CampaignScreen.tsx`, `game/campaign/record.ts` | Missions, decisions, evidence, people |
| Scenes | `game/scenes/SceneDirector.ts`, `data/scenes/mission01.ts` | Eyes only, led and never held, skippable, once per campaign |
| Clues | `data/world/clues01.ts` | Added by the mission, not solid. The valley's own fingerprint is unchanged |

Differences from this plan: Mission 01 has four scenes, not three, because its opening is in two short halves. `when` and `next` for objectives, and choices inside scenes, move to 5.3, where they are first used. The step was to end in an empty Mission 02 level; it ends in a test field that is not part of the campaign.

## Roadmap

Every step ends with all checks passing, a playable build, updated documents and a push. Later steps start only when the earlier one is complete.

| Step | Contents | Size | Done when |
| --- | --- | --- | --- |
| **5.1 Foundation** (built) | `LevelDef`, `MissionPackage`, encounters as data, save version 2 | Large | Mission 01 is byte-identical in terrain and paths. All 189 existing tests pass unchanged |
| **5.2 Progression** (built) | Level change, mission starts, campaign screen, record, scenes, Mission 01's three clues | Large | Finish M1, continue into an empty M2 level, reload, replay |
| **5.3 Mission 02** (built) | Kuhasa Meadow, two encounters, four new people, both decisions, evidence | Large | Played through headless as all four characters, with every decision, from every old save |
| **5.4 Mission 03** | Underground building parts, station, water, five people | Very large | As above, plus no route needs combat |
| **5.5 Mission 04** (built) | Town, crowd, depot | Very large | As above, plus crowd within the performance budget |
| **5.6 Mission 05** (built) | Snow level, camp, three ways up | Large | As above |
| **5.7 Mission 06** (built) | Headwall, finale, endings, epilogue | Large | Every ending state in the model reached by a real playthrough |
| **5.8 Validation** | Balance, text pass, performance, full campaigns | Medium | See below |

The order follows your list, except that the basic campaign screen comes with 5.2, because progression cannot be tested without it. Its final form still comes after the endings.

**Final tests:** full campaigns for all four characters; each decision's immediate and later effect; every state in `branching-model.mjs` against the real `endingFacts`; save and load at every objective; memory after six level changes; first-person view throughout; browser run of one complete path to each ending.

## Assets needed

All obtainable with the existing CC0 sources and tools, and both sources answer from this environment.

| Kind | Needed | Notes |
| --- | --- | --- |
| Named people | 9: Sanyal, Pant, Sarita, Suri, Meher, Arvind, Lepcha, Dar, Joshi | About 3 to 4 MB each with today's pipeline. The young guard keeps his face covered |
| Townspeople | 6 bodies with several outfits, two of them children | New clothing shapes. Children need their own proportions and a lighter skeleton check |
| Motion | Sitting, lying injured, carrying a person, winding a wheel, kneeling to treat | First choice the MIT library already in use. What it lacks is made in code, and will look it |
| Places | Tunnel lining, flood door, bunks, typewriter, lamps, rope bridge, school furniture, floodlights, snow and ice surfaces | Props from Poly Haven where they exist, otherwise built in code as today |
| Sound | River, underground drips, wind on snow, crowd, siren, blast far away | Made in the browser as today |
| Not planned | Recorded voices, captured faces, licensed music | Would raise quality most. They need people and money, not code |

**Download budget:** assets are 43 MB today. Each mission loads only its own; target under 25 MB extra per mission and under 160 MB in total.

## Risks

| Risk | Weight | Answer |
| --- | --- | --- |
| **Scope.** Five new levels and roughly five times today's written text | High | One mission at a time, each finished before the next. If something must shrink, optional scenes go first, then level size, never the decisions |
| **Frame rate on real hardware has never been measured** | High | Please try 0.5.0 on your computer before step 5.3. Budgets: M1's draw calls plus 10 percent in every level |
| Crowd in Mission 04 | High | 12 people at full detail, the rest simple and far away. 41 are counted, not all shown at once |
| Refactoring breaks Mission 01 | Medium | Data comparison, old saves, existing tests unchanged, before anything new is added |
| Graphics memory after several levels | Medium | Explicit release and a repeated-change test |
| Too many combinations to write for | Medium | Text reacts to one fact at a time, with a plain line when none applies. Tests list every reachable line |
| Four players times many branches | Medium | Scenes are written by role with character variants where it matters, as in Mission 01 |
| The hazard is misread | Low | "Radios off" is explained in M2 twice, on a sign and by a person. No technical detail |
| The mystery is guessed early | Low | The rescue may be guessed in M2. That our side erased the tunnel that matters is not visible before M3 |
