# Architecture

## The main idea

`game/core/Simulation.ts` holds every rule of the game and knows nothing about rendering, sound or the page. `GameEngine` presents it. Tests play the same `Simulation` directly in Node, so "the mission can be finished" is checked by walking the real terrain and colliders, not by mocking them.

```
keyboard, mouse -> InputManager -> MoveIntent
                                      |  fixed 1/60 s steps (GameLoop)
                                      v
      data/*  ->  Simulation: physics, player, mission, narrative, interaction,
                              combat, enemies, squad, encounter, story
                                      |
                                      v
      GameEngine: camera, characters, world, audio, CombatPresenter  ->  Zustand stores  ->  React UI
                                      ^                                        |
                                      +---------- commands (resume, save) -----+
```

## Folders

| Path | Contents |
| --- | --- |
| `src/app` | `App` (which screen is shown), `Game` (owns the canvas and engine), `gameConfig` (tuning numbers) |
| `src/components` | React UI: `menus`, `hud`, `character`, shared `ui` controls |
| `src/game/core` | `Simulation`, `GameEngine`, `GameLoop`, `SceneManager` (renderer, post-processing), `InputManager`, asset loading |
| `src/game/world` | Terrain data and mesh, structures, vegetation, sky, lighting, atmosphere, weather, `WorldManager` |
| `src/game/player`, `physics`, `camera` | Movement rules, Rapier capsule, collision set-up, `PlayerCamera` (the only camera in play) and `HeadMotion` |
| `src/game/firstperson` | `ViewModel` (own arms, weapon, inspection, sway), hand gestures, things held in hand, `closeUp` depth |
| `src/game/characters` | Modular character models, outfits, animation state machine, foot placement, face control |
| `src/game/campaign` | `CampaignState`: missions done, evidence, who is where. `progress`: the way into the next mission. `record`: what the campaign screen shows and how a replay compares |
| `src/game/scenes` | `SceneDirector`: plays a mission's scenes without drawing anything. The engine shows them |
| `src/game/story` | `Mind` (one person's memories, trust and mood), `WorldState` (the lasting record), `StoryDirector` (the only writer of both) |
| `src/data/story` | Who thinks what of which event, finds, remarks, overheard talk, routines, briefing texts |
| `src/game/npcs` | `Patrol` (routines and reactions, part of the rules) and `NPCManager` (how they look, turn and react) |
| `src/game/missions`, `narrative`, `interaction` | Objective tracker, role casting and dialogue flags, conversation staging and speech timing, target picking, doors |
| `src/game/combat` | `Firearm`, `Arsenal`, `Ballistics`, `Health`, `CombatSystem`: the rules of fighting, the same in every mission |
| `src/game/combat/view` | Weapon models, arm posing, effects, `CombatPresenter` |
| `src/game/ai` | `NavGrid` and `Walker` (path finding), `Perception`, `Cover`, `EnemyBrain`, `EnemyForce` |
| `src/game/squad` | Orders, formation, cover and support fire |
| `src/game/effects`, `audio`, `map`, `save` | Pooled particles, synthesised sound, chart drawing, IndexedDB |
| `src/data/levels`, `missions`, `campaign` | One `LevelDef` per level, one `MissionPackage` per mission, and the list of missions |
| `src/data` | Characters, mission, dialogue, world layout, weapons, difficulty, controls and sounds as plain data |
| `src/store` | `gameStore` (screens, mission view), `playerStore` (HUD telemetry at 10 Hz), `combatStore` (combat HUD), `settingsStore`, `wardrobeStore` (outfits) |
| `tools` | Offline asset pipeline, see [docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md) |

## Decisions worth knowing

- **A mission is a package on a level.** `MissionPackage` holds everything one mission is made of, `LevelDef` everything one place is made of. The rules, the engine and the interface receive them and import neither. A test runs an invented mission on an invented level to keep it so.
- **Mission 02 adds data and a few general rules, not a second engine.** Objectives may ask for any few of several objects, light may move on with the objectives (`hour`), an encounter may end by talk (`parley`, `withdraw`) or by somebody else sending the men home, objects may go away for good (`gone`), hostile people may stay near their post (`holds`), and half-light makes everybody harder to see. Mission 01 uses none of these; recorded playthroughs show it unchanged. `world/Moments.ts` shows the few things that happen far away.
- **One layout, many readers.** `data/world/layout.ts`, through `data/levels/silentValley.ts`, places pads, roads, forests and locations. Terrain, physics, mission triggers and the map all read it, so the map always matches the ground.
- **Imperative Three.js for the world, React Three Fiber for the character preview.** The valley has its own fixed-step loop and hundreds of pooled objects; React adds nothing there. The preview is a small declarative scene and suits R3F and drei.
- **One canvas for menu and game.** The menu background is the live valley.
- **Coordinates.** Metres; +X east, +Z south. Yaw 0 faces north and positive yaw turns left.
- **There is one camera, at the player's eyes.** `PlayerCamera` points exactly where the player looks. Steps, landings and leaning only shift the eye by a few centimetres and roll it slightly, never turn it, so aim stays true. The eye may only go where a small ball can follow from the middle of the body, so it cannot enter a wall.
- **The player's body is a shadow.** A low-detail model casts it and is never drawn. With shadows off it is not updated at all.
- **Conversations use the same camera.** `GameEngine.attend` turns the eyes to the other person, leans in and narrows the view; a setting turns the leaning off.
- **Doors are part of the rules.** `StructureBuilder` records each leaf with its doorway, `Doors` moves it and its collider, and `WorldManager` only draws the angle. Doors are not in the path-finding grid, because people open them on their way.
- **Atmosphere in one place.** `atmosphere.ts` replaces Three's fog shader chunks, so terrain, buildings, trees and characters share the same haze. It runs in linear light just before tone mapping; Three's default order differs between direct and composed rendering.
- **One table for quality.** `world/quality.ts` holds every number that differs between presets. Static objects are culled by size and distance, trees switch from rebuilt geometry to pictures, characters switch to `_lod1` meshes, and `SceneManager.adapt` lowers the resolution when frames are late.
- **People move by the rules, not by the renderer.** Routines run in `Simulation` on the same path-finding grid as everybody else, and a test walks every leg. People stop when the player is near, return to their post when the mission needs them, and take cover from shots they could hear. Beyond 85 m they are updated every sixth step.
- **Outfits are data.** `Customization.ts` maps choices to mesh parts and materials and repairs unknown values. The wardrobe has its own storage key, so trying clothes cannot change a mission save.
- **Few draw calls, by joining what never moves.** `world/neighbours.ts` joins building parts of one material that stand in the same square, and `world/signboards.ts` paints all signs of a level on shared sheets and joins them in the same way. Whatever the story can take away stays a mesh of its own. People are skipped when a sphere around them is out of view, in the picture and in the shadow map.
- **Lamps are a pool.** A level lists its lamps; `WorldManager` gives the few real lights to the nearest ones that are on.
- **Quality tiers** rebuild the engine from the main menu only. Resolution, shadows, field of view and sound change live.
- **Saves are parsed, not trusted.** `parseSave` rejects anything malformed. Positions, places and progress are checked against the mission they were saved in. Older formats go through `migrate.ts`, one pure step per version, and the last file in the old format is kept once. A save that cannot be read is set aside, the checkpoint is offered and the menu says so; bad settings fall back key by key. If IndexedDB is blocked, the session continues in memory.

## Combat, enemies and squad

- **Rules emit, the presenter shows.** `CombatSystem.events` holds what happened in one step: shots, hits, cues, orders, spoken lines. `CombatPresenter` turns them into flashes, sound and HUD messages. No rule waits for an animation, and tests read the same events.
- **Shots are ray casts** against the scenery's real colliders and three hit volumes per person. A round starts at the eye, so the crosshair is true. A muzzle against a wall does not fire.
- **One register of health.** `Health` is the only place where anyone is hurt, incapacitated or helped up. Nobody dies on screen.
- **Enemies know only what they sensed.** `Perception` turns distance, angle, posture, movement, forest cover and walls into a rate at which awareness builds. `EnemyBrain` acts on a remembered position, never on the player's real one. A new contact reaches the others only after a delay.
- **States:** idle, patrol, suspicious, investigating, alert, cover, retreating, incapacitated, gone. Randomness is seeded, so a test replays exactly.
- **Path finding** uses a grid built once from the same colliders the player walks into. It has no entry for a wall, so nobody can plan a way through one.
- **The squad never blocks.** Companions have no collider against the player, step aside, and get up by themselves after a quiet spell. If one is following, far behind and no path to the player exists, they are placed on walkable ground behind the player's back; this is the only teleport, and `fallbacks` counts it.
- **The encounter is data plus a director.** `mission01Encounter.ts` lists people, posts, routes and lines. `EncounterDirector` runs any number of them, opens each, records the outcome and asks for checkpoints. Weapons and AI know nothing about the mission.
- **Weapons in hands.** The motion library has no weapon clips. `ArmRig` solves both arms onto the weapon after the walking animation has run, so legs and arms stay independent.
- **The player's hands** are the character's own arms, sleeves and gloves. `ViewModel` poses them in the eye's own space, places them at half scale close to the lens and gives them the nearest part of the depth range (`closeUp`), so they never sink into a wall and need no second render pass.
- **Inspection is a rule, its look is not.** `Arsenal` keeps the progress and ends it on anything urgent; `handling.ts` and `gestures.ts` turn progress into poses.

## Memory, trust and consequences

- **One path in.** Something happens, `StoryDirector.happen` records it, and everybody who was there forms an opinion from `TEMPER` in `data/story/people.ts`. No code knows a character's name; how they differ is data. Hearing about something counts for 70 percent of seeing it.
- **Lines carry effects.** A dialogue line or choice may have an `effect`: a find, an event, a decision, a change in trust. Effects apply when the line is spoken, so nothing is learned from a conversation that was never had.
- **Conversations are chosen, not scripted.** `data/dialogue/living.ts` lists topics with a condition and a weight. The mission's own script always comes first, then the heaviest topic that fits, then up to three questions the player may ask, then small talk in a tone that follows trust.
- **`WorldState` is what the campaign branches on:** decisions with fixed answers, outcomes, places, status of people, finds, minds and bonds. It holds facts and no rules.
- **Optional work can depend on the story.** `MissionManager.gate` asks the director whether it is on offer.
- **Old saves** have no `world`. The director works out what the flags and progress prove. `parseWorld` repairs a damaged one entry by entry.
- **Judgement in the squad** lives in `Squad.ts` with its distances in `SENSE`: shelter, first aid, doorways, line of fire, sighting reports. An order always overrides it.
- **Enemies share only what they could.** A comrade who stops answering is missed after a while, and they look at his post, not at the player.

## The campaign

- **Six missions and an epilogue, one save.** `CampaignState` holds what is done, what can be proven and where people are. `leave` of one mission writes it, `enter` of the next reads it. `data/campaign/rules.ts` alone decides the ending, what becomes of people and which epilogue follows. Tests compare it with the approved design for every combination.
- **The world changes by flags.** A group named `thing@flag` is there only while its condition in `shown` or `parked` holds, with its colliders and its squares on the path-finding grid. Lorries, barriers, flood and burnt huts all work like this. What could be seen changing waits until nobody looks.
- **Water** (`flood`) is a list of areas with a height. The rules raise it, slow whoever stands in it and save it; the picture only follows.
- **Time and weather** belong to the level. Its `light` moves from the first hour to the second with the objectives.
- **Places under the ground** are `chamber`s with their own floor height. `under` tells light, sound and weather that there is a roof of rock.
- **Long work and climbs** (`cuts`, `passages`) run in the rules and are shown as black with sound, until there is motion for them.
- **The epilogue** is the valley of Mission 01 as a second level definition, whole or under silt.

## Extending it

- **New weapon:** add a `WeaponDef` in `data/combat/weapons.ts` and a model function in `combat/view/WeaponModel.ts`.
- **New hand gesture:** add a pose function to `GESTURES` in `firstperson/gestures.ts` and name it in `HANDS` in `GameEngine.ts`.
- **New door:** give an opening in `structures.ts` a `leaf`.
- **Recorded sounds:** set `sample` on an entry in `data/audio/sounds.ts`; the synthesised version is then no longer used.
- **New conversation:** add a `Topic` in `data/dialogue/living.ts`. Every way through must set `effect.topic` to its id unless it may repeat; a test checks this.
- **New resident:** an entry in `data/world/npcs.ts`, a routine in `data/story/routines.ts`, a temper in `data/story/people.ts`.
- **Another encounter:** add an `EncounterDef` to the mission's `encounters`. Balance lives in `data/combat/difficulty.ts`.

- **New mission:** write a `MissionPackage` in `data/missions` and add it to `data/campaign/missions.ts`. Its id is what saves refer to and must not change. `leave` says what it writes down for later missions, `enter` how it begins after earlier ones, `scenes` and `dress` add passages and things to look at.
- **New scene:** add a `SceneDef` to the mission's `scenes`. It may lead the view but never holds it, must not give mission credit, and is remembered as the topic `scene_<id>`.
- **Replay:** a simulation with `replay` set writes that mark into its saves, and `SaveManager` sends marked saves to the replay slots. Do not write a campaign slot in any other way.
- **New level:** write a `LevelDef` in `data/levels` with a `build` function that returns its buildings, trees and props.
- **New character model:** follow the contract in [docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md) and name the file in `data/characters`.
- **Recorded voices:** add an entry to `data/dialogue/voice.ts`, see [docs/VOICE_PIPELINE.md](docs/VOICE_PIPELINE.md).
- **Debugging:** open the game with `?debug` to get `window.__TLF__` (engine and stores). The browser tests use it.

## How it is tested

| Where | What |
| --- | --- |
| `tests/unit/model.test.ts` | The rules of the endings against the design, for every combination |
| `tests/unit/wholeCampaign.test.ts` | Whole campaigns from old saves of Mission 01 to the epilogue |
| `tests/unit/matrix-*.test.ts` | Every character to every kind of ending from a new game, with the save closed and opened at every boundary, and all missions replayed beside it |
| `tests/unit/*Ways.test.ts` and the playthroughs | Every way through each mission, walked on the real ground |
| `tests/unit/signboards`, `neighbours`, `signsReadable` | Joining loses nothing, and no sign is hidden from whoever reads it |
| `tests/e2e` | The built game in a browser: keys, pictures, saves, memory |

Mission 01 has a recorded reference. If a change moves its ground, colliders, signs or outcome, `foundation.test.ts` fails. Do not renew the reference for the sake of a change in presentation.

Stage 6 works on the presentation side only: [docs/STAGE6_READINESS.md](docs/STAGE6_READINESS.md).
