# Development status

First-person build, version 0.4.0. The mission's objectives, order and ending are unchanged, all four characters are playable, and saves from version 0.3.0 still load.

## New in the first-person build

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

## New in Stage 3

### Fully implemented

- **Weapons.** Varuna R5 assault rifle, Shikhar L2 marksman rifle and Nila P3 sidearm, with a weapon rack, two slots, aiming, recoil, spread, reloading, reserve ammunition and a sling. A practice range in the outpost.
- **Hits and health.** One system for everyone: hit zones, falloff, incapacitation, recovery, helping companions up, defeat, checkpoint and mission restart. No gore.
- **Enemies.** Sight, hearing, memory, delayed calls to each other, investigation, cover, retreat and return to duty. Four people who differ in nerve, alertness and aim. They do not flank or coordinate beyond sharing a sighting and limiting who fires. They never know the player's position unless they sensed it.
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

Run on 29 December 2026 in a Linux container, Node 22, Chromium with software rendering.

| Check | Result |
| --- | --- |
| `npm run typecheck` | No errors |
| `npm run lint` | No errors or warnings |
| `npm run build` | Succeeds |
| `npm test` | 111 of 111 pass (96 in Stage 3). Includes walking the whole mission as each of the four characters. |
| `npm run test:e2e` | 27 of 27 pass (23 in Stage 3), against the production build in a real browser with real key presses. |

The browser tests move the player between areas to save time; the unit playthroughs cover the walking. Earlier tests that switched the camera or read the third-person view were rewritten for first person, because that feature was removed on purpose. New tests cover the camera, doors, thresholds, conversations, handling and third-person saves.

## Rendering cost

Measured per frame, including shadows. These are workloads, not frame rates.

| Preset | Draw calls | Triangles |
| --- | --- | --- |
| Low | 149 to 451 | 0.55 to 1.07 million |
| Medium | 200 to 575 | 0.58 to 1.28 million |
| High | 230 to 640 | 0.67 to 1.36 million |
| Ultra | 280 to 716 | 0.86 to 1.75 million |

The table above covers the main places in the valley without a fight (measured in Stage 2, before the first-person change). In the middle of the junction fight, with four opponents, two companions and continuous fire:

| Preset | Draw calls | Triangles |
| --- | --- | --- |
| Low | 419 | 1.34 million |
| Medium | 548 | 1.65 million |
| High | 615 | 1.86 million |
| Ultra | 696 | 2.21 million |

That is 1 to 6 percent less than in Stage 3. The numbers barely change during five seconds of firing. Tracers, cases, marks and voices come from fixed pools, and in Stage 3 four mission restarts in a row ended with the same number of geometries, textures and scene objects. All rules and character updates together took about 2.7 ms per simulated step on Low on the test machine's processor.

**Frame rate on a real graphics card has not been measured.** The test machine has none. Turn on Settings > Show frame rate and check the presets on your hardware.

## What the graphics really do

| Looks like | Is |
| --- | --- |
| Volumetric fog and light scattering | An analytic height-fog formula with a warm lobe towards the sun, plus drifting mist sprites. Nothing is ray-marched and there are no light shafts. |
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
- There is one encounter, with four opponents. They do not search buildings or use vehicles.
- If a companion is following, far behind and has no route at all, they are placed behind the player. This is the only teleport.
- Large vehicles, tents and buildings are still geometry generated in code with scanned surfaces.
- Attributes shown on the character screen and outfits do not affect play. Each character's trait does.
- No inventory beyond the two weapon slots.
- Saving is refused during a fight. The last checkpoint is kept.
- Changing Quality takes effect at the main menu, because the valley is rebuilt.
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
