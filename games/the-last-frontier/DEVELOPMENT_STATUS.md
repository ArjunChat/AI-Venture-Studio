# Development status

Stage 2, version 0.2.0. The Stage 1 mission, story, controls and save format are unchanged.

## New in Stage 2

- **People.** Aditya, Nandita, Rohan, Vikram, the gate sentry and the village elder each have their own face, build, hair and equipment, made for this game.
- **Customization.** Uniform pattern, boots, gloves, scarf, vest, pack, belt, headgear, headset, knee pads, hair and facial hair.
- **Preview.** Turn each person, switch between full, kit and face views, and play stand, walk, run, crouch and eight expressions.
- **Animation.** A state machine with blended gaits, jump, fall and landing, turning, a gaze that follows points of interest, gestures and foot placement on slopes.
- **Faces.** Eight reusable expressions, blinking, mouth shapes timed to dialogue, and reactions from the listener.
- **People of the valley.** Personal idle habits, short patrols for the sentry and the squad member, attention to the player.
- **Valley.** Real tree shapes, bushes, ferns and grass, detailed rock, and a second layer of detail on the outpost, settlement, relay and observation post.
- **Rendering.** Ambient occlusion, reworked light and haze, four quality presets, adaptive resolution, culling by size and distance.

## Tests

Run on 29 December 2026 in a Linux container, Node 22, Chromium with software rendering.

| Check | Result |
| --- | --- |
| `npm run typecheck` | No errors |
| `npm run lint` | No errors or warnings |
| `npm run build` | Succeeds |
| `npm test` | 57 of 57 pass (30 in Stage 1). Includes walking the whole mission as each of the four characters. |
| `npm run test:e2e` | 16 of 16 pass (7 in Stage 1), against the production build in a real browser with real key presses. |

The browser mission test moves the player between areas to save time; the unit playthroughs cover the walking. One Stage 1 browser test changed: the squad member now walks a short patrol, so the test steps up to where he is instead of to his old fixed position. It also runs for all four characters instead of one.

## Rendering cost

Measured per frame, including shadows. These are workloads, not frame rates.

| Preset | Draw calls | Triangles |
| --- | --- | --- |
| Low | 149 to 451 | 0.55 to 1.07 million |
| Medium | 200 to 575 | 0.58 to 1.28 million |
| High | 230 to 640 | 0.67 to 1.36 million |
| Ultra | 280 to 716 | 0.86 to 1.75 million |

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
- Patrols follow short fixed legs. There is no navigation mesh, and nobody follows the player.
- Large vehicles, tents and buildings are still geometry generated in code with scanned surfaces.
- Character attributes and outfits do not affect play.
- No combat, enemies or inventory. They belong to later stages.
- Changing Quality takes effect at the main menu, because the valley is rebuilt.
- After Esc, Chrome refuses to recapture the mouse for about a second. Click the game if the hint appears; dragging also looks around.
- Browsers usually block a page from closing itself, so Exit explains that it is safe to close the tab.
- Desktop only: no gamepad, touch or key remapping. Tested in Chromium only.

## Needs outside assets or tools

| Want | Needs |
| --- | --- |
| Close to photorealistic faces | Sculpted or scanned heads from a character artist |
| Real performances | Voice recordings, then facial capture or Audio2Face, see [docs/VOICE_PIPELINE.md](docs/VOICE_PIPELINE.md) |
| Hero vehicles and buildings | Modelled or purchased assets with written licence terms |
| Sound | Field recordings, foley and a composed score. Everything is synthesised today. |

Licences for every third-party asset are in [docs/ASSETS.md](docs/ASSETS.md).
