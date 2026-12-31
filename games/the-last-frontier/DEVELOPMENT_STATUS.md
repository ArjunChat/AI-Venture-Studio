# Development status

Campaign build, version 0.11.0. **The whole campaign can be played: six connected missions, three endings and an epilogue,** as any of the four characters, in first person only. Saves of every earlier version still load. Stage 6 has not begun.

The Stage 5 report, with tests, performance, save format and limits in one place: [docs/STAGE5_REPORT.md](docs/STAGE5_REPORT.md).

## New in Stage 5, step 5.7: Mission 06, the endings and the epilogue

What happens in it, with spoilers: [docs/campaign/02-MISSIONS.md](docs/campaign/02-MISSIONS.md#mission-06-the-last-frontier). What leads to which ending: [docs/campaign/04-BRANCHING.md](docs/campaign/04-BRANCHING.md#conditions-as-the-game-tests-them).

### Fully implemented

- **Chhaya Tal,** the lake and the headwall at night and in the first light: crest, headworks, valve chamber, the wet side of Door Four, Gallery Two and the way out of the shaft.
- **7 main and 4 optional objectives,** no fight, and no countdown on the screen.
- **Four last actions,** of which two or three are open in any one campaign. Everything that follows from them is said aloud before the choice, and every answer can be taken back until it is carried out.
- **One person can be lost here,** nobody anywhere else, and only by winding Door Four without a known way out, after Lt Bhandari has said so.
- **Three endings that look different:** a slow release down the gorge, a night in which nothing visible happens, a door wound shut from the wrong side, or brown water that takes the lights of Devgarh part by part.
- **The epilogue, Eleven Days Later,** through the valley of Mission 01, in two forms: as it was, or under silt. It closes with plain facts about the people, the evidence, what is known, the army and the valley.
- **A lost player character** is followed by somebody else, and the campaign can still be finished.
- **The rules that decide the endings** are checked against the approved design for all 3,087,360 combinations of decisions.
- **A fault fixed for every mission.** A door or gate opened by a story event was still shut on the map companions walk by for up to 0.4 seconds.

### Partially implemented

- **The flood** is a moving surface with foam and mist that grows in stretches. It is not a simulation of water: it does not break against houses or carry them off. The lights and roofs it reaches disappear.
- **Winding the door and climbing out** happen in black, with sound, as in Mission 03.
- **The lake** does not visibly sink during a release. It has gone in the epilogue.
- **The epilogue** has about ten people in it. The others are spoken of.

## New in Stage 5, step 5.6: Mission 05, Point of No Return

What happens in it, with spoilers: [docs/campaign/02-MISSIONS.md](docs/campaign/02-MISSIONS.md#mission-05-point-of-no-return).

### Fully implemented

- **Thandi Seedhi,** the works below the headwall at night, in snow: a lorry shed, a chain across the road, a frozen fall with old rungs in it, a lookout, a moraine crest above a black lake, a lit yard with spoil heaps and huts, a relay hut, and two tunnels.
- **Three ways up:** through the gauge gallery, by the Cold Stair, or by the road, which can also be left. Which of them are open follows from Missions 02 to 04.
- **9 main and 7 optional objectives,** and the decisions about the drawing, the warning for Devgarh, and the night shift or the certificate. The warning can be given over the relay, over the old line, or not at all.
- **Four encounters,** each with a way past, a way to talk, and a fight. At the works, three masts with lamps can be switched off; in the dark, everybody sees less far, and somebody comes to look.
- **The companion who stayed with the people of Sonapani is missing,** in the squad, in scenes and in what is said.
- **Guards see less far at night,** in this mission only.

### Partially implemented

- **The snow slide** is a sound, a shaken view and a scene. The snow lies there afterwards; it is not seen moving.
- **The fire in the office** is light, smoke and a scene. The hut does not burn down.
- **The lake** is a flat dark surface with floes. It does not move.
- **The lorry to the gauge gallery** is a cut, not a drive.
- **Snow mounds and spoil** have simple surfaces up close.

## New in Stage 5, step 5.5: Mission 04, Lines of Trust

What happens in it, with spoilers: [docs/campaign/02-MISSIONS.md](docs/campaign/02-MISSIONS.md#mission-04-lines-of-trust).

### Fully implemented

- **Devgarh,** a river town with a school, clinic, shop, block office, bus stand, houses, fields, footbridge, works yard, sawmill and threshing floors. Six buildings can be walked into. Grey afternoon, dusk and night follow the story.
- **Rain,** seen, heard, and kept out by roofs.
- **11 main and 6 optional objectives,** and five campaign decisions: the order, the shelter, what people are told, Captain Lepcha, and who stays behind. Three pieces of evidence.
- **Two encounters** that can be passed unseen, talked through or fought. What can be said depends on what was found, on who is present, and on what happened before.
- **Sixteen people, of the town, of Sonapani and of the army,** with daily rounds, small talk and remarks, who take cover from shots and are somewhere else when the story has moved them.
- **Things that come and go.** Lorries drive off or turn up only while nobody is looking, and people can then walk where they stood.
- **Three faults fixed for every mission.** Somebody pressed against an open door could be held fast; a player could stick on the edge of a sill; people caught on a corner now find their way round it.

### Partially implemented

- **Forty-one people** are spoken of; seven of them are seen. The others are in the hall, asleep, or behind the bend.
- **Lorries do not drive.** They are there, or they have left.
- **The road going** is a sound, a shaken view and a scene at the footbridge. It is out of sight from there.
- **Rain** has no splashes, and clothes do not get wet. Puddles are flat, dark patches.
- **The walk from the sawmill** is not shown. The people wait out of sight and arrive ahead of the player.

## New in Stage 5, step 5.4: Mission 03, The Forgotten Station

What happens in it, with spoilers: [docs/campaign/02-MISSIONS.md](docs/campaign/02-MISSIONS.md#mission-03-the-forgotten-station).

### Fully implemented

- **Station Dhruva,** the first level that goes underground: a cutting in the forest, and seventeen rooms and galleries on two floors under the hill, with their own light, sound and air.
- **12 main and 4 optional objectives,** none of them a fight. Three ways in, two ways out of the lower level, and no answer that locks anybody out.
- **Three campaign decisions:** Stanzin's place, what happens to Ishwar Pant, and Door Four or the archive. Four pieces of evidence, two of which can be lost for good.
- **Water that rises,** room by room, slows whoever walks in it, is heard, and is saved.
- **New rules for all later missions:** doors that the story opens and shuts, shafts and long climbs, people who are somewhere else afterwards, work that takes time and ends from black.
- **Three new people here:** Ishwar Pant, Sarita Negi and Sapper Joshi. Nine more came with the later missions.

### Partially implemented

- **Water** is a flat, dark, moving surface with foam at the edge. It does not flow around things or reflect the room.
- **Winding the door shut, and climbing the shaft,** happen in black. There is no climbing animation.
- **Joshi** sits or lies in a pose folded in code. New faces are good real-time models, not scans.

## New in Stage 5, step 5.3: Mission 02, Ghost Signal

What happens in it, with spoilers: [docs/campaign/02-MISSIONS.md](docs/campaign/02-MISSIONS.md#mission-02-ghost-signal).

### Fully implemented

- **Kuhasa Meadow,** a second level with its own ground, trees, ravine, buildings, map, weather and light: road head, trail, abandoned camp, relay hut and mast, five houses with a health post, lookout, works shed. The light moves from blue half-dark to sunrise as the mission goes on.
- **16 main and 4 optional objectives,** from the road head to the headwall, with more than 25 things to look at or use. Any four finds are enough in the camp.
- **Two encounters** that can be left alone, tricked, talked through or fought, with six or seven opponents in all. They use the same senses and the same courage as those in Mission 01.
- **Four new people:** Yusuf Dar, Karan Thapa, Pema Lhamo, Gonbo, with memory and opinions like everybody else.
- **Both campaign decisions,** what Sector is told and who learns of the witness, and two smaller ones. They change what is said at once, the time of the morning shot, evidence, people's trust, the ending text and the campaign record. They are saved for Mission 03.
- **Six short scenes** through the player's eyes, skippable, with the rules of step 5.2.
- **From Mission 01 to 02,** with everything decided and found, from saves of 0.5.0 and later. Replay leaves the campaign alone.
- **A fault in walking, fixed for both missions.** Somebody held up between a step and a door frame was treated as falling, and could lose nearly all health on stepping free.

### Partially implemented

- **Performances** use the existing gestures and estimated lip movement. No voice is recorded; the recording in the hut is text and sound effects. The man in bed is a standing pose folded in code.
- **New faces** come from the same MakeHuman pipeline as the others. They are good real-time models, not scans.
- **The blast on the headwall** is a light, a cloud of dust, a sound and a shaken view. The mountain does not change shape.
- **The stream** is a flat surface without waves or reflections of the surroundings.

## New in Stage 5, step 5.2: progression

### Fully implemented

- **Going from one mission to the next.** Decisions, evidence, finds, conversations and relationships are carried over; position, doors and enemies are not. The old level leaves the graphics card before the new one is built. A bare test field for this can still be reached with `?debug&crossing`.
- **Campaign screen** with six missions, what was decided, what can be proven and who is where. The epilogue appears once it has been reached.
- **Replay beside the campaign.** A replay has its own save slot and is marked in every save. Nothing in it can reach the campaign. The HUD, pause menu and result screen say that it is a replay, and the result is compared with what counts.
- **Four short scenes** in Mission 01, seen through the player's eyes: the lower road, the barrier, the squad falling in, the relay room. The view is led, never taken: walking or looking ends that at once, E skips, talking to somebody or a fight ends the scene. Leading can be switched off in Settings, and it is off for people who ask their system for less motion.
- **Three clues:** the gate register, an enamel sign in the relay bunker, a tag on the junction generator. They are saved with the finds. No objective, hint or person mentions them.
- **The mouse is given back** when a menu opens while the browser is still granting it. This fault was in 0.5.1.

### Partially implemented

- **Scene performances** use the existing gestures and estimated lip movement. No voice is recorded, and there is no motion capture made for these scenes.
- **Scenes show, speak and move people.** Choices inside a scene, objects changing hands and lights that change come with the first mission that needs them.

## From step 5.1: the foundation

The approved campaign design is in [docs/campaign](docs/campaign/README.md) (spoilers).

### Fully implemented

- **Levels are data.** Terrain, buildings, path finding, map, weather and lights are given the level they belong to. The Silent Valley's ground, colliders, trees, paths and building shapes are identical to 0.5.0, checked by fingerprint in every test run.
- **Missions are packages.** Encounters, story rules, people, texts and hints of Mission 01 are data. The rules can run another mission on another level; a test does so with an invented one.
- **Save format 2.** It adds the campaign: missions done, evidence, where people are. All earlier saves are upgraded when loaded, and the last file in the old format is kept once.
- **Damaged saves** are set aside instead of overwritten. The last checkpoint is offered and the menu says so.
- **Long campaigns are remembered.** The save used to drop conversations beyond 200 without a word.

### Known limit

- **An old game cannot open a new save.** Version 0.5.0 treats a version 2 file as missing. That cannot be fixed in released code.

## New in Stage 4

The audit, plan and risks are in [docs/STAGE4_PLAN.md](docs/STAGE4_PLAN.md).

### Fully implemented

- **Memory and trust.** Seven people remember events, form their own opinion and carry a mood that fades. Trust changes conversations and how fast the squad obeys.
- **Conversations** that depend on what was done, found, promised and reported, with disagreements between companions, finds that are passed on, and people overheard talking.
- **Lasting state:** decisions, outcomes, places, status of people, finds, conversations and relationships. All of it is saved. It shapes hints, the terrain board, optional tasks and the debriefing.
- **Residents** with routines, a new signaller, reactions to gunfire and to a raised weapon, and a return to their post when the mission needs them.
- **Squad judgement** without orders: cover, first aid, clear doorways and line of fire, no shooting through friends, sighting reports, finding the way back along the leader's trail.
- **Enemies** split up when they search, go round a flank if they have the nerve, hear doors, and miss a comrade who stops answering. None of it uses information they could not have.
- **Field notes** in the pause menu, with standing in words.

### Partially implemented

- **Routines cover the mission's evening,** a loop of a few minutes. There is no day and night cycle.
- **Kneeling, first aid and sheltering** reuse the captured crouch. There is no captured first-aid motion.
- **Resident reactions** are to shots, to being aimed at, and to each other. Weather and vehicles do not matter to them.
- **Lighting** follows the reference pictures in mood: overcast, cool, misty. It is not a match in quality; see the table below.

## From the first-person build

What was removed and why is in [docs/FPS_MIGRATION.md](docs/FPS_MIGRATION.md).

### Fully implemented

- **One camera, at the player's eyes.** The third-person camera, its switch, key, HUD hint and rendering work are gone. The camera cannot enter walls, and step motion never turns the aim.
- **Own hands.** The selected character's arms, sleeves and gloves, in hip, aimed, crouched, sprinting, reloading, switching and inspecting positions, with sway and recoil.
- **Handling things.** Doors are pushed and pulled, switches pressed, a log is read on a clipboard, binoculars are raised, the relay's handset is held, and orders are given with hand signals.
- **Four doors** that block the way when shut, open away from the user, wait for people and are remembered in the save.
- **Conversations** in first person: the view turns to the speaker and leans in. The leaning can be switched off.
- **Torch**, which makes the player easier to notice.
- **Character selection:** first-person preview, equipment page and portraits. The full figure is shown in this menu only.
- **Thresholds.** Every doorway can be walked through. Before this build the relay bunker, the gate house and the open house needed a jump.

### Partially implemented

- **Hand and weapon motion** is calculated in code, not motion-captured. It is smooth, but not a performance.
- **The rifle scope** narrows the whole view behind a mask. It is not a separate picture inside the scope.
- **The player's own body** is only a shadow. Looking down shows no legs or feet.
- **Handling is limited to the mission's objects.** Items cannot be picked up and turned freely, and there is no personal radio.
- **The torch** casts no shadows.

## From Stage 3

### Fully implemented

- **Weapons.** Varuna R5 assault rifle, Shikhar L2 marksman rifle and Nila P3 sidearm, with a weapon rack, two slots, aiming, recoil, spread, reloading, reserve ammunition and a sling. A practice range in the outpost.
- **Hits and health.** One system for everyone: hit zones, falloff, incapacitation, recovery, helping companions up, defeat, checkpoint and mission restart. No gore.
- **Enemies.** Sight, hearing, memory, delayed calls to each other, investigation, cover, retreat and return to duty. Four people who differ in nerve, alertness and aim. They never know the player's position unless they sensed it.
- **Staying unseen.** Posture, speed, distance, forest cover and walls all count, and the exact rules are listed in Settings.
- **Squad.** Two companions follow, hold, regroup, move, take cover and handle an objective, by menu or key. Each has a trait that helps in play.
- **Mission 01.** One optional encounter that can be left alone or ended in three ways: unnoticed, noticed without a shot, or by force. The debriefing says which. No combat in the opening scenes, and no weapons drawn inside the outpost.
- **Interface.** Health, ammunition, squad, awareness, optional tasks and orders, with adjustable size and opacity. Key remapping. Three difficulty presets.

### Partially implemented

- **Weapon handling poses** are calculated in code on top of the walking motion. Hands sit on the weapon, but nobody was motion-captured shooting, reloading, kneeling or falling. The magazine does not travel in other people's hands.
- **Weapon models** are original and built in code. They are detailed enough for this game but are not hero assets.
- **Weapon sound** is synthesised. Recordings can replace each sound without code changes, see `src/data/audio/sounds.ts`.
- **Enemy appearance** reuses the existing bodies with different clothing and covered faces.

## Tests

Run on 30 December 2026 in a Linux container, Node 22, Chromium with software rendering.

| Check | Result |
| --- | --- |
| `npm run typecheck`, `lint`, `build` | No errors or warnings |
| `npm test` | 281 of 281 pass. New: Mission 02 walked from the road head to the headwall as each character, with every decision and every way past both encounters, from every old finished save, and reloaded before each objective; every conversation checked for every player. |
| `npm run test:e2e` | 39 of 39 pass: the 35 before and 4 new ones for Mission 02, against the production build in a real browser with real key presses. |
| Mission 01 against its recorded reference | Playthroughs and saves as all four characters are identical |

The browser tests move the player between areas to save time; the unit playthroughs cover the walking. Two older tests were adapted because Mission 02 now exists: the campaign screen counts four missing missions instead of five, and the test of mission order expects Ghost Signal after the Silent Valley. The browser suite of version 0.6.0 had two failures, one a texture limit exceeded and one a test standing where a new scene leads the eyes; both were settled in 0.6.1 before Mission 02 was begun.

## Rendering cost

**Mission 02, version 0.7.0,** seven places without a fight, beside Mission 01 measured the same way (three places):

| Preset | Draw calls M2 | Draw calls M1 | Triangles M2 | Triangles M1 | Textures M2 / M1 |
| --- | --- | --- | --- | --- | --- |
| Low | 297 to 443 | 238 to 609 | 0.8 to 1.3 million | 0.7 to 1.5 million | 260 / 218 |
| Medium | 385 to 570 | 317 to 784 | 1.2 to 1.7 million | 0.8 to 1.8 million | 297 / 247 |
| High | 431 to 621 | 357 to 844 | 1.5 to 1.9 million | 0.9 to 2.0 million | 310 / 253 |
| Ultra | 492 to 823 | 415 to 922 | 1.9 to 3.7 million | 1.2 to 2.3 million | 320 / 253 |

Mission 02 needs fewer draw calls than the busiest place of Mission 01 on every preset, but about a fifth to a quarter more textures, and on Ultra more triangles in the health post. That is above the 10 percent aimed for. The rules take 0.32 ms per step in Kuhasa and 0.38 ms in the Silent Valley. Going back and forth between the two levels three times leaves geometries, textures and programs level (399, 205 and 122 in Kuhasa each time).

**Earlier measurements, Mission 01:**

Measured per frame, including shadows. These are workloads, not frame rates.

| Preset | Draw calls | Triangles |
| --- | --- | --- |
| Low | 149 to 451 | 0.55 to 1.07 million |
| Medium | 200 to 575 | 0.58 to 1.28 million |
| High | 230 to 640 | 0.67 to 1.36 million |
| Ultra | 280 to 716 | 0.86 to 1.75 million |

The table above covers the main places in the valley without a fight (measured in Stage 2 and not repeated since). In the middle of the junction fight, with four opponents, two companions and continuous fire:

| Preset | Draw calls | Triangles |
| --- | --- | --- |
| Low | 438 | 1.45 million |
| Medium | 567 | 1.76 million |
| High | 634 | 1.97 million |
| Ultra | 714 | 2.32 million |

That is 3 to 5 percent more draw calls and 5 to 8 percent more triangles than in version 0.4.0, in the same scene. Geometry and texture counts stay exactly level during 24 seconds of continuous fire (433 and 153 on Low), so nothing leaks.

The rules alone (people, squad, enemies, story, physics) take about 0.22 ms per step in the outpost and 0.33 ms in the fight; version 0.4.0, measured in the same way on the same machine, takes 0.20 and 0.32 ms. A full update of rules, characters and effects takes about 3 to 4 ms per step on this processor.

**Frame rate on a real graphics card has not been measured.** The test machine has none. Turn on Settings > Show frame rate and check the presets on your hardware.

## What the graphics really do

| Looks like | Is |
| --- | --- |
| Volumetric fog and light scattering | An analytic height-fog formula with a paler lobe towards the sun, plus drifting mist sprites. Nothing is ray-marched and there are no light shafts. |
| Clouds | Animated noise painted on the sky dome. They do not cast shadows. |
| Global illumination | One HDR environment map, a hemisphere light and screen-space ambient occlusion on High and Ultra. No reflections or ray tracing. |
| Light on a speaker's face | A weak lamp that follows conversations, standing in for bounced daylight. |
| Sun shadows | One 1024 to 4096 px map covering 30 to 60 m around the player. Distant objects cast none. |
| Skin | Standard physically based shading with detailed textures. No subsurface scattering. |
| Trees | Trunks and branches at measured positions with needles on flat cards; pictures of the whole tree beyond 26 to 95 m, depending on the preset. |
| Hair | Layered transparent cards and textured caps, not strands. |
| Bloom and colour grade | Real post-processing, on Medium and above. |

## Known limits

- The people are clearly better than in Stage 1 but are **not photorealistic**. Hairlines look hard up close, and cloth does not move on its own.
- Faces use one shared set of expressions, not performances captured for each line.
- No voices are recorded. Mouth movement is estimated from the text.
- There is no captured jump or crouch-walk clip. Those poses are made in code from the standing, crouching and walking motion.
- Path finding uses a grid over walkable ground. Characters cannot climb or vault. Companions and villagers push doors open on their way; opponents have none in their area.
- The campaign has nine encounters: one in Mission 01, two each in Missions 02 and 04, four in Mission 05. Opponents do not search buildings or use vehicles.
- Characters choose from written lines. Nothing is generated while playing, and they do not understand free text.
- If a companion is following, far behind and has no route at all, they are placed behind the player. This is the only teleport.
- Large vehicles, tents and buildings are still geometry generated in code with scanned surfaces.
- Attributes shown on the character screen and outfits do not affect play. Each character's trait does.
- No inventory beyond the two weapon slots.
- Saving is refused during a fight. The last checkpoint is kept.
- Changing Quality takes effect at the main menu, because the level is rebuilt.
- After Esc, Chrome refuses to recapture the mouse for about a second. Click the game if the hint appears; dragging also looks around.
- Browsers usually block a page from closing itself, so Exit explains that it is safe to close the tab.
- Desktop only: no gamepad or touch. Tested in Chromium only.

## Needs outside assets or tools

| Want | Needs |
| --- | --- |
| Close to photorealistic faces | Sculpted or scanned heads from a character artist |
| Real performances | Voice recordings, then facial capture or Audio2Face, see [docs/VOICE_PIPELINE.md](docs/VOICE_PIPELINE.md) |
| Hero vehicles and buildings | Modelled or purchased assets with written licence terms |
| Weapon, reload, fall and first-aid motion | Motion capture, or a licensed animation set for these skeletons |
| Close-up weapon models | Original models from a weapon artist |
| Sound | Weapon and field recordings, foley and a composed score. Everything is synthesised today. |

Licences for every third-party asset are in [docs/ASSETS.md](docs/ASSETS.md).
