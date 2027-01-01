# Stage 5 report: the campaign

Version 0.11.0. Contains spoilers. **Newer results for tests, performance and the picture, for 0.11.1, are in [STAGE5_VALIDATION.md](STAGE5_VALIDATION.md).**

| Asked for | Where |
| --- | --- |
| Six-mission campaign, three endings | Playable; [what is in each mission](campaign/02-MISSIONS.md) |
| Mission progression | [below](#mission-progression) |
| Branching decision diagram | [campaign/04-BRANCHING.md, campaign flow](campaign/04-BRANCHING.md#campaign-flow) |
| Ending conditions, campaign state | [campaign/04-BRANCHING.md, conditions](campaign/04-BRANCHING.md#conditions-as-the-game-tests-them) |
| Save migration | [below](#saves) |
| Tests, performance | [below](#tests) |
| Assets and licences | [ASSETS.md](ASSETS.md) |
| Known limits | [below](#known-limits) and [DEVELOPMENT_STATUS.md](../DEVELOPMENT_STATUS.md#known-limits) |

## Mission progression

| Mission | Place, hour | Objectives, main and optional | Encounters | What it hands on |
| --- | --- | --- | --- | --- |
| 1 The Silent Valley | Outpost, valley, relay; overcast afternoon | 7 and 6 | 1 | Junction, the wounded guard, Dhanraj Negi, the recording, three clues |
| 2 Ghost Signal | Kuhasa Meadow; before dawn to sunrise | 16 and 4 | 2 | What Sector is told, where Yusuf Dar is |
| 3 The Forgotten Station | Station Dhruva, under the hill | 12 and 4 | none | Stanzin, Ishwar Pant, Door Four or the archive, the shaft |
| 4 Lines of Trust | Devgarh; rain, afternoon to night | 11 and 6 | 2 | The order, where people sleep, what they know, who stays, Captain Lepcha |
| 5 Point of No Return | Thandi Seedhi; night, snow | 9 and 7 | 4 | The drawing, the warning, the night crew or the certificate |
| 6 The Last Frontier | The lake and the headwall; night to morning | 7 and 4 | none | The ending |
| Epilogue, Eleven Days Later | The valley of Mission 1, whole or under silt | 5 and 1 | none | |

At the end of a mission the player goes on at once or later from the campaign screen. Decisions, evidence, finds, conversations, trust and the state of people are carried over. Position, doors, water and opponents are not. A finished mission can be replayed in a slot of its own.

The rules never ask for something an earlier decision took away: every mission has a way to its end from every state the design allows. That is checked in three ways, see the tests below.

## When a main character can be lost

Only in Mission 6, only by winding Door Four shut from the wet side, only if the shaft was found neither in Mission 3 nor in Mission 5 and Ishwar Pant is not there to tell of it. Lt Bhandari says so before anybody goes. The player can go, let a companion go who offers, or leave the door and get everybody out. The campaign is then finished with somebody else.

## Saves

| | |
| --- | --- |
| Format | Version 2, unchanged since 0.5.1 |
| Version 1 (0.1.0 to 0.5.0) | Upgraded when read. The original is kept once under a key of its own |
| Saves of 0.5.1 to 0.10.0 | Read as they are. Missions 2 to 6 and the epilogue only add new facts |
| Finished in an older version | The campaign screen offers the next mission |
| Damaged | Set aside, not overwritten. The last checkpoint is offered |
| Newer than the game | Recognised, set aside and named as such |
| Replay | Own slot, marked in the file. It cannot reach the campaign |
| Not saved | During a fight |

## Tests

Run on 31 December 2026 in a Linux container, Node 22, Chromium with software rendering.

| Check | Result |
| --- | --- |
| `npm run typecheck`, `lint`, `build` | No errors |
| `npm test` | 430 of 430 pass |
| `npm run test:e2e` | 56 of 57 passed in the full run. The one that failed was the new memory test, which counted before everything had been drawn. It was changed to draw everything once before counting, with the same limits, and then passed on its own. The game's code was not changed after the full run |

What the unit tests cover, with the real rules and without a picture:

- **Whole campaigns.** Four saves are played from a finished Mission 1 (three of them real files of 0.5.0) through Missions 2 to 6 to the last word of the epilogue, one as each character, one to each kind of ending: slow release, held door, a door closed from the wrong side with a loss, and an emptied valley.
- **The rules of the endings,** compared with the approved design for all 3,087,360 combinations of decisions. No difference.
- **Every mission** walked to its end as all four characters, with its decisions and every way past its encounters, and reloaded before each main objective.
- **Saves** from 0.5.0 on continue. Saves in the older formats are read and finish Mission 1.
- **Every conversation** for every player: known speakers, valid gestures, length, no lines used twice in small talk.
- **Mission 1** is still identical to its recorded reference as all four characters.

The browser tests use the production build with real key presses. They go from each mission into the next, play the decisions that matter most, reload, replay, reach the endings and walk the epilogue. They move the player between places to save time. **No single test plays all six missions in a row by hand and in the browser:** Mission 1 is played on its own, and the unit tests above carry one save through the rest.

## Performance

**No graphics card was available, so there are no frame rates here.** The test machine draws in software, on the processor. What was measured is the work in a frame, which does not depend on the machine. To see real frame rates, turn on Settings > Show frame rate.

Six places in each level, spread as far apart as possible, two directions each, shadows on. Draw calls per frame, quietest and busiest view:

| Level | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| 1 The Silent Valley | 175 to 550 | 246 to 680 | 295 to 756 | 338 to 1336 |
| 2 Ghost Signal | 120 to 474 | 191 to 592 | 213 to 652 | 246 to 721 |
| 3 The Forgotten Station | 212 to 523 | 281 to 599 | 312 to 652 | 335 to 724 |
| 4 Lines of Trust | 362 to 746 | 427 to 882 | 452 to 947 | 494 to 1032 |
| 5 Point of No Return | 153 to 460 | 220 to 564 | 268 to 632 | 308 to 674 |
| 6 The Last Frontier | 194 to 388 | 229 to 461 | 244 to 496 | 259 to 531 |
| Epilogue, valley whole | 112 to 459 | 174 to 610 | 207 to 664 | 253 to 735 |
| Epilogue, under silt | 166 to 452 | 222 to 583 | 240 to 648 | 273 to 717 |

Triangles per frame in millions, and textures in memory:

| Level | Low | Medium | High | Ultra | Textures, Low to Ultra |
| --- | --- | --- | --- | --- | --- |
| 1 The Silent Valley | 0.6 to 1.6 | 0.6 to 1.9 | 0.7 to 2.0 | 0.9 to 4.0 | 228 to 255 |
| 2 Ghost Signal | 0.5 to 1.6 | 0.8 to 1.8 | 0.9 to 2.1 | 1.1 to 2.5 | 285 to 320 |
| 3 The Forgotten Station | 0.7 to 1.7 | 0.8 to 2.2 | 0.9 to 2.9 | 1.0 to 3.8 | 348 to 389 |
| 4 Lines of Trust | 0.9 to 2.2 | 1.1 to 2.4 | 1.2 to 2.7 | 1.7 to 3.1 | 395 to 419 |
| 5 Point of No Return | 0.5 to 1.4 | 0.7 to 1.8 | 1.0 to 2.1 | 1.1 to 2.3 | 311 to 357 |
| 6 The Last Frontier | 0.7 to 1.3 | 0.8 to 1.5 | 0.8 to 1.7 | 0.9 to 1.9 | 253 to 281 |
| Epilogue, valley whole | 0.4 to 1.2 | 0.4 to 1.5 | 0.5 to 1.7 | 0.8 to 2.1 | 237 to 264 |
| Epilogue, under silt | 0.7 to 1.3 | 0.8 to 1.7 | 1.0 to 1.9 | 1.2 to 2.3 | 239 to 268 |

- **The aim was at most 10 percent more draw calls than Mission 1. Every level meets it except Mission 4,** a town with many people, which needs about 25 percent more on High in its busiest view (947 against 756). Before this version it was 1,154 against 842. Small things that stand near each other are now drawn together, which lowered every level.
- **The rules** (people, squad, opponents, story, physics) take 0.24 to 0.75 ms per step of 16.7 ms, the most in Mission 2.
- **Memory:** going round all seven later levels twice leaves the graphics memory level, checked by a browser test (`tests/e2e/rounds.spec.ts`).
- **Download:** 84 MB of models, textures and sky pictures in all, against a limit of 160 MB in the plan. Only what a level needs is fetched.

## Known limits

- **Frame rates are unknown.** No graphics card was available. The numbers above say how much work a frame is, not how fast it is.
- **It is not photorealistic.** The people are good real-time models from an open pipeline, buildings are made in code with scanned surfaces, and nobody was motion-captured for these scenes.
- **No voices.** Everything is text, with estimated lip movement and synthesised sound.
- **Water, snow slide and fire are pictures of the thing, not simulations.** What each one really is stands under "Partially implemented" in DEVELOPMENT_STATUS.md.
- **Long work happens in black:** winding the door, climbing the shaft, digging.
- **Lorries do not drive** and most of the forty-one villagers are spoken of, not seen.
- **Chromium only, desktop only.** No other browser was tested, and there is no gamepad or touch.
- **It was tested by programs, not by players.** The tests show that it can be finished and that it is consistent. Whether pace, difficulty and tone work, only people can say.

## Commits

| Commit | What |
| --- | --- |
| `c7d78ad` | The Last Frontier 5.2a: missions lead into each other, level changes free memory, replay slot |
| `0553b65` | The Last Frontier 5.2b: campaign screen, record, mission replay beside the campaign, mouse given back in menus |
| `0a2f72c` | The Last Frontier 0.6.0: first-person scenes and the three clues of Mission 01 |
| `f9f8132` | Free shared people from graphics memory between levels, and warm them while loading |
| `b76e848` | Mission 02 A: Kuhasa Meadow, its light and its ground |
| `688e0e6` | Characters for Kuhasa: Yusuf Dar, Karan Thapa, Pema Lhamo and Gonbo |
| `cc31f5a` | Mission 02, Ghost Signal: people, objectives, encounters, dialogue, decisions and their consequences |
| `d66ad42` | Mission 02: standing in a doorway no longer counts as falling; the wounded man, the scenes and the light before dawn as seen in the browser |
| `c255b7d` | Mission 02 in the browser: tests from Mission 01 to the ending and a replay, the light on the headwall, measurements and documents (0.7.0) |
| `ebee47e` | The blanket in the health post covers the wounded man's boots |
| `0c4b1e6` | The Last Frontier 0.8.0: Mission 03, The Forgotten Station |
| `70bf7b1` | The Last Frontier 0.9.0: Mission 04, Lines of Trust |
| `5921ed1` | The Last Frontier 0.10.0: Mission 05, Point of No Return |
| `18a77ed` | Stage 5.7: Mission 06, three endings and the epilogue (0.11.0) |
| `5c4ffba` | Fewer draw calls in every level, rain puddles, Stage 5 report |

The commits before these are the earlier stages and step 5.1.

Nothing outside `games/the-last-frontier` was changed in any of them. The only changes ever made outside it are from the first commit of Stage 1 (`e9b2335`): one line in the root README, and entries in `eslint.config.mjs`, `tsconfig.json` and `src/app/globals.css` that tell the other project's tools to leave the game alone.
