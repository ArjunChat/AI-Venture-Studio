# Stage 5 final validation

Version 0.11.1. Contains spoilers. What the campaign is: [STAGE5_REPORT.md](STAGE5_REPORT.md). What comes next: [STAGE6_READINESS.md](STAGE6_READINESS.md).

**Result: the campaign is complete and consistent, and the code is ready for Stage 6.** Two things a container cannot show are still open: how fast it runs on a graphics card, and whether it is good to play. Nobody has played it from start to end by hand.

## Results

Run on 1 January 2027 in a Linux container: Node 22, Chromium with software rendering, four cores. Tested commit: `9abb3d3`. Later commits change documents only.

| Check | Result |
| --- | --- |
| `npm run typecheck`, `lint`, `build` | No errors |
| `npm test` | 453 of 453 pass |
| `npm run test:e2e` | 57 of 57 pass |

Three complete browser runs were made:

| Commit | Passed | |
| --- | --- | --- |
| `36705dd` (0.11.0 as delivered) | 57 of 57 | The run that had been missing |
| `ae49d5a` | 55 of 57 | Two real faults in the first version of this audit's own changes, see below |
| `9abb3d3` | 57 of 57 | Final |

The two faults, both mended in the game and not in the tests:

- People out of view reached the graphics card only when first seen. They are now all drawn once while loading.
- The new shade behind the HUD made the page 52 pixels wider than the window, so it could be pushed sideways.

## The test that had failed

`rounds.spec.ts` goes round all later levels twice and checks that graphics memory does not grow. It failed once in the last run of 0.11.0.

**Cause: the test counted at a moment, not a state.** Three.js puts a shape on the graphics card when it is first drawn. The old test counted 1.5 seconds after the start, when only what stood in view had been drawn. Measured on the unchanged 0.11.0 build, in one level, without ever leaving it:

| When counted | Shapes | Textures | Shaders |
| --- | --- | --- | --- |
| 0.5 to 5 s after the start | 337 | 189 | 119 |
| 15 s, without touching anything | 356 | 198 | 121 |
| After turning round once | 493 | 275 | 128 |

Three runs gave the same numbers. So the count grows by half with no leak at all, just by looking round. The test now draws everything once before counting. Its limits are the same as before.

**What still differs between the first and second visit** to Kuhasa is 38 or 39 shapes. Listing them by name shows one person's body, clothes and equipment: a companion who is there on the second visit because of what the save between had set. The second and third visits are equal.

The corrected test has now passed six times: in the three complete runs and in three repeats of the final build. All four runs of the final build gave the same counts to the digit.

## The campaign

The unit tests play the real rules on the real ground, without a picture. The browser tests play the built game with keys.

**New:** eleven campaigns from the first step of a new game to the last word of the epilogue. With the four that existed, **every character now reaches every kind of ending.** At every boundary the save is closed, opened again and compared. Afterwards all missions are replayed beside each campaign, one of them to another ending, and the campaign's save must not have changed.

| Asked for | Checked by | Result |
| --- | --- | --- |
| Missions 1 to 6 | 15 whole campaigns; every mission as every character; browser tests for each | Pass |
| Compatibility of Missions 1 and 2 | Recorded reference of Mission 1; saves of 0.5.0 and 0.7.0 continue | Pass |
| Four characters | At least three campaigns each | Pass |
| Three endings | 15 campaigns, and the rules against the design for 3,087,360 combinations | Pass |
| Both epilogues | Valley whole and under silt, in both kinds of test | Pass |
| Transitions, save and reload | Six boundaries in each new campaign, and before each main objective of each mission | Pass |
| Replay isolation | Eight chapters beside each new campaign; two browser tests | Pass |
| Who can be played, and consequences | A lost character is followed by somebody else, a hurt one is missing afterwards | Pass |
| Evidence | Compared after every boundary | Pass |
| Door Four | Not wound, walked out, hurt, lost | Pass |
| The people | Safe, moved, late, lost | Pass |

No fault in the story, the rules or the saves was found.

## Performance

**These are amounts of work, not frame rates.** No graphics card was available.

Six places in each level, two directions each, High, shadows on. Before is 0.11.0, after is 0.11.1, measured in the same way:

| Level | Draw calls, mean | Busiest view | Triangles, mean (millions) | Textures in graphics memory |
| --- | --- | --- | --- | --- |
| 1 The Silent Valley | 546 → 410 | 756 → 609 | 1.50 → 1.37 | 569 → 568 MB |
| 2 Ghost Signal | 499 → 382 | 651 → 532 | 1.69 → 1.45 | 708 → 704 MB |
| 3 The Forgotten Station | 505 → 392 | 652 → 497 | 1.83 → 1.70 | 1052 → 764 MB |
| 4 Lines of Trust | 739 → 494 | 954 → 707 | 1.92 → 1.46 | 1053 → 998 MB |
| 5 Point of No Return | 451 → 331 | 631 → 482 | 1.44 → 1.30 | 835 → 842 MB |
| 6 The Last Frontier | 373 → 293 | 496 → 439 | 1.33 → 1.19 | 655 → 645 MB |
| Epilogue, whole | 500 → 385 | 664 → 493 | 1.27 → 1.21 | 639 → 630 MB |
| Epilogue, under silt | 456 → 332 | 648 → 490 | 1.46 → 1.28 | 645 → 640 MB |

**Mission 4's busiest view now needs fewer draw calls than Mission 1 did in 0.11.0** (707 against 756). It is still the heaviest level.

Where the work was in Mission 4's busiest view, and what was done:

| Part | Calls before | Calls after | Change |
| --- | --- | --- | --- |
| Buildings, with shadow | 317 | 166 | Joined over wider squares |
| People, with shadow | 255 | 184 | Skipped when out of view. They were always drawn before |
| Props, with shadow | 126 | 126 | |
| Plants, with shadow | 95 | 95 | |
| Signs | 63 | 40 | All signs of a level share a few sheets |

Shadows cost no extra shadow maps: there is one, of 36 MB on High. Transparent parts and effects are about ten draw calls and no concern. Geometry takes about 250 MB in Mission 4, of which 157 MB are the shapes of faces.

On Low, faces now use half-size pictures. Graphics memory for people falls there; the other presets look exactly as before.

All presets, quietest to busiest view:

| Draw calls | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| 1 The Silent Valley | 107 to 423 | 160 to 533 | 183 to 609 | 231 to 1054 |
| 2 Ghost Signal | 110 to 326 | 181 to 484 | 207 to 532 | 240 to 607 |
| 3 The Forgotten Station | 117 to 384 | 200 to 454 | 232 to 497 | 252 to 579 |
| 4 Lines of Trust | 168 to 526 | 230 to 645 | 259 to 707 | 286 to 793 |
| 5 Point of No Return | 98 to 321 | 154 to 405 | 188 to 483 | 229 to 574 |
| 6 The Last Frontier | 92 to 310 | 120 to 397 | 129 to 439 | 137 to 474 |
| Epilogue, whole | 79 to 332 | 140 to 435 | 171 to 493 | 216 to 573 |
| Epilogue, under silt | 121 to 320 | 160 to 424 | 188 to 490 | 221 to 557 |

| Triangles, millions | Low | Medium | High | Ultra |
| --- | --- | --- | --- | --- |
| 1 The Silent Valley | 0.5 to 1.4 | 0.5 to 1.8 | 0.7 to 2.1 | 0.9 to 3.9 |
| 2 Ghost Signal | 0.5 to 1.2 | 0.7 to 1.5 | 0.9 to 1.8 | 1.1 to 2.4 |
| 3 The Forgotten Station | 0.6 to 1.6 | 0.7 to 1.9 | 0.8 to 2.6 | 0.9 to 3.5 |
| 4 Lines of Trust | 0.5 to 1.5 | 0.6 to 1.8 | 0.8 to 2.1 | 1.1 to 2.6 |
| 5 Point of No Return | 0.5 to 1.3 | 0.6 to 1.7 | 0.7 to 2.1 | 1.0 to 2.3 |
| 6 The Last Frontier | 0.5 to 1.2 | 0.5 to 1.5 | 0.6 to 1.7 | 0.6 to 1.8 |
| Epilogue, whole | 0.4 to 1.2 | 0.4 to 1.4 | 0.5 to 1.6 | 0.7 to 2.0 |
| Epilogue, under silt | 0.5 to 1.2 | 0.6 to 1.5 | 0.9 to 1.8 | 1.0 to 2.2 |

**These savings do not show in the picture.** Ten still views in each of Missions 3, 4 and 6 and the epilogue were taken from 0.11.0 and from a build with the savings alone, and compared. Between 0.01 and 4 percent of pixels differ noticeably, along the edges of leaves and where a view had moved by a pixel. Side by side no difference was seen.

**What is left, by value:** compressed textures (KTX2) would save more graphics memory than everything else together, and joining the pieces of each person would save the most draw calls. Both belong to step 6.1.

## The picture

All six missions and both epilogues were photographed at Low, Medium, High and Ultra, from six to nine places each: 32 series, no errors in the console, nothing missing. Hands and both weapons were looked at held, aimed, against a wall and while running.

**Mended:**

- Text of the HUD could not be read over snow and bright gravel. The corners now have a soft shade.
- Long notices ran into the weapon list in small windows.
- Papers and the register in the epilogue, and the "Boots" sign in Mission 3, stood upright in the table or the floor.
- Loose rocks covered name plates in Gallery Two.
- Awnings cut through four shop names. A board in the clinic hung over a window, one in the works office behind a shelf, and pipes crossed four door plates in Mission 3.
- Pale masonry stuck out of dark rock in the tunnels.
- The far side of the lake shimmered in stripes.

A new test looks at every sign from where a person would stand, and fails if something is in the way.

**Not mended, listed for Stage 6:**

- Window panes are black from inside, also by day.
- The coats on the seven hooks in Mission 6 are plain blocks of colour.
- Rock faces repeat their pattern over large surfaces, clearest beside the lake.
- Spoil heaps in Mission 5 are dark and simple.
- Companions' idle movements are not chosen for the mood. Somebody may stretch in the buried valley.
- The sign of the relay station in Mission 1 is half hidden by the eave from close by. Its place is part of the recorded reference of Mission 1 and was left alone.
- Small grey text over very bright surfaces is readable, but not comfortable.

No hand or weapon went through the view or a wall, and the camera did not enter one.

## Known limits

- **Frame rates are unknown.**
- **Not photorealistic.** Details: [what the graphics really do](../DEVELOPMENT_STATUS.md#what-the-graphics-really-do).
- **No voices,** and every sound is synthesised.
- **Chromium on a desktop only.**
- **Tested by programs, not by players.** The browser tests move the player between places to save time.

## Outside the game's folder

Nothing outside `games/the-last-frontier` was changed in Stage 5 or in this validation. The only changes ever made outside it are from the first commit of Stage 1 (`e9b2335`).
