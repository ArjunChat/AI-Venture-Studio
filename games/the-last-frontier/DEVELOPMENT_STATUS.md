# Development status

Stage 1, version 0.1.0.

## Working

- Main menu over the live valley: New Game, Continue, Character Selection, Settings, Credits, Exit
- Loading screen, character selection with a turnable 3D preview, HUD, dialogue with choices, map, pause menu, settings, mission briefing, completion screen
- 400 x 400 m playable valley: outpost, settlement, forest, relay station, observation post, connecting road and trails, with unwalkable mountains around it
- Walking, sprinting with stamina, jumping, crouching, slopes, steps, fall damage and recovery, collision with terrain, buildings, props, trees and people
- First-person and third-person cameras; switching keeps position and heading
- Mission 01, all seven objectives, playable as any of the four characters; officer and squad roles are recast around your choice
- 4 people to talk to and 11 things to inspect
- Autosave, manual save and Continue; damaged or missing saves are handled

## Tests

Run on 29 December 2026 in a Linux container, Node 22, Chromium with software rendering.

| Check | Result |
| --- | --- |
| `npm run typecheck` | No errors |
| `npm run build` | Succeeds |
| `npm test` | 30 of 30 pass. Includes walking the whole mission as each of the four characters, with real physics and collision. |
| `npm run test:e2e` | 7 of 7 pass, against the production build in a real browser with real key presses. The mission test moves the player between areas to save time; the unit playthroughs cover the walking. |

## What the graphics really do

| Looks like | Is |
| --- | --- |
| Volumetric fog and light scattering | An analytic height-fog formula with a warm lobe towards the sun, plus drifting mist sprites. Nothing is ray-marched and there are no light shafts. |
| Clouds | Animated noise painted on the sky dome. They do not cast shadows. |
| Global illumination | One HDR environment map, a hemisphere light and baked darkening near the ground. No ambient occlusion pass, reflections or ray tracing. |
| Sun shadows | One 1024 to 3072 px map that follows the player for 32 to 48 m around. Distant objects cast none. |
| Distant trees | Camera-facing pictures of the real tree models beyond about 80 m. |
| Bloom and colour grade | Real post-processing, on Medium and High only. |

## Known limits

- **No combat, enemies, inventory or companions.** They belong to later stages.
- Character attributes and the uniform field in saves are recorded but do not affect play yet.
- NPCs stand in place, turn and gesture. They do not walk or follow.
- There is no jump clip: airborne poses blend the run and crouch clips. Crouch-walking blends crouch and walk, so feet slide slightly. No foot placement on slopes.
- Facial animation, lip movement and recorded voices are missing; dialogue is text with a radio blip.
- Changing Quality takes effect at the main menu, because the valley is rebuilt.
- After Esc, Chrome refuses to recapture the mouse for about a second. Click the game if the hint appears; dragging also looks around.
- Browsers usually block a page from closing itself, so Exit explains that it is safe to close the tab.
- Desktop only: no gamepad, touch or key remapping.
- Frame rate has only been measured with software rendering, which says nothing useful about a real graphics card. Please check Settings > Show frame rate on your machine.
- Tested in Chromium only.

## Temporary assets

| Asset | Now | Needed later |
| --- | --- | --- |
| Six character models | Microsoft Rocketbox avatars with original camouflage textures and adjusted skin tones. They are generic, not portraits of the written characters, and are not photorealistic. | Purpose-made models (Stage 2) |
| Animation | Seven Rocketbox clips per body type | Jump, crouch-walk, turn and gesture clips |
| Vehicles, tents, buildings, towers, sandbags | Simple geometry generated in code with scanned surface textures | Modelled hero assets |
| Conifers and grass | Generated in code | Scanned or modelled foliage |
| Sound and music | Everything is synthesised live: wind, footsteps, generator, radio noise, interface, music pad | Field recordings, foley and a composed score |
| Voices | None | Cast and recorded dialogue |

## Licences

| Source | Used for | Licence |
| --- | --- | --- |
| [Poly Haven](https://polyhaven.com) | Surface textures, prop models, sky HDRI | CC0 |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | Character meshes and motion, modified | MIT, text in `public/assets/characters/` |
| Barlow and Barlow Condensed | Interface type | SIL OFL 1.1 |
| Everything else | World, story, code, sound | Original to this project |
