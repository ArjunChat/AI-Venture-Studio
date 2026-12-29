# Architecture

## The main idea

`game/core/Simulation.ts` holds every rule of the game and knows nothing about rendering, sound or the page. `GameEngine` presents it. Tests play the same `Simulation` directly in Node, so "the mission can be finished" is checked by walking the real terrain and colliders, not by mocking them.

```
keyboard, mouse -> InputManager -> MoveIntent
                                      |  fixed 1/60 s steps (GameLoop)
                                      v
      data/*  ->  Simulation: physics, player, mission, narrative, interaction,
                              combat, enemies, squad, encounter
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
| `src/game/npcs` | `Patrol` (where people walk, part of the rules) and `NPCManager` (how they look, turn and react) |
| `src/game/missions`, `narrative`, `interaction` | Objective tracker, role casting and dialogue flags, conversation staging and speech timing, target picking, doors |
| `src/game/combat` | `Firearm`, `Arsenal`, `Ballistics`, `Health`, `CombatSystem`: the rules of fighting, the same in every mission |
| `src/game/combat/view` | Weapon models, arm posing, effects, `CombatPresenter` |
| `src/game/ai` | `NavGrid` and `Walker` (path finding), `Perception`, `Cover`, `EnemyBrain`, `EnemyForce` |
| `src/game/squad` | Orders, formation, cover and support fire |
| `src/game/effects`, `audio`, `map`, `save` | Pooled particles, synthesised sound, chart drawing, IndexedDB |
| `src/data` | Characters, mission, dialogue, world layout, weapons, difficulty, controls and sounds as plain data |
| `src/store` | `gameStore` (screens, mission view), `playerStore` (HUD telemetry at 10 Hz), `combatStore` (combat HUD), `settingsStore`, `wardrobeStore` (outfits) |
| `tools` | Offline asset pipeline, see [docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md) |

## Decisions worth knowing

- **One layout, many readers.** `data/world/layout.ts` places pads, roads, forests and locations. Terrain, physics, mission triggers and the map all read it, so the map always matches the ground.
- **Imperative Three.js for the world, React Three Fiber for the character preview.** The valley has its own fixed-step loop and hundreds of pooled objects; React adds nothing there. The preview is a small declarative scene and suits R3F and drei.
- **One canvas for menu and game.** The menu background is the live valley.
- **Coordinates.** Metres; +X east, +Z south. Yaw 0 faces north and positive yaw turns left.
- **There is one camera, at the player's eyes.** `PlayerCamera` points exactly where the player looks. Steps, landings and leaning only shift the eye by a few centimetres and roll it slightly, never turn it, so aim stays true. The eye may only go where a small ball can follow from the middle of the body, so it cannot enter a wall.
- **The player's body is a shadow.** A low-detail model casts it and is never drawn. With shadows off it is not updated at all.
- **Conversations use the same camera.** `GameEngine.attend` turns the eyes to the other person, leans in and narrows the view; a setting turns the leaning off.
- **Doors are part of the rules.** `StructureBuilder` records each leaf with its doorway, `Doors` moves it and its collider, and `WorldManager` only draws the angle. Doors are not in the path-finding grid, because people open them on their way.
- **Atmosphere in one place.** `atmosphere.ts` replaces Three's fog shader chunks, so terrain, buildings, trees and characters share the same haze. It runs in linear light just before tone mapping; Three's default order differs between direct and composed rendering.
- **One table for quality.** `world/quality.ts` holds every number that differs between presets. Static objects are culled by size and distance, trees switch from rebuilt geometry to pictures, characters switch to `_lod1` meshes, and `SceneManager.adapt` lowers the resolution when frames are late.
- **People move by the rules, not by the renderer.** Patrols run in `Simulation` along short fixed legs that a test keeps clear. People stop when the player is near and return to their post when an objective needs them.
- **Outfits are data.** `Customization.ts` maps choices to mesh parts and materials and repairs unknown values. The wardrobe has its own storage key, so trying clothes cannot change a mission save.
- **Quality tiers** rebuild the engine from the main menu only. Resolution, shadows, field of view and sound change live.
- **Saves are parsed, not trusted.** `parseSave` rejects anything malformed. A bad save counts as no save; bad settings fall back key by key. If IndexedDB is blocked, the session continues in memory.

## Combat, enemies and squad

- **Rules emit, the presenter shows.** `CombatSystem.events` holds what happened in one step: shots, hits, cues, orders, spoken lines. `CombatPresenter` turns them into flashes, sound and HUD messages. No rule waits for an animation, and tests read the same events.
- **Shots are ray casts** against the scenery's real colliders and three hit volumes per person. A round starts at the eye, so the crosshair is true. A muzzle against a wall does not fire.
- **One register of health.** `Health` is the only place where anyone is hurt, incapacitated or helped up. Nobody dies on screen.
- **Enemies know only what they sensed.** `Perception` turns distance, angle, posture, movement, forest cover and walls into a rate at which awareness builds. `EnemyBrain` acts on a remembered position, never on the player's real one. A new contact reaches the others only after a delay.
- **States:** idle, patrol, suspicious, investigating, alert, cover, retreating, incapacitated, gone. Randomness is seeded, so a test replays exactly.
- **Path finding** uses a grid built once from the same colliders the player walks into. It has no entry for a wall, so nobody can plan a way through one.
- **The squad never blocks.** Companions have no collider against the player, step aside, and get up by themselves after a quiet spell. If one is following, far behind and no path to the player exists, they are placed on walkable ground behind the player's back; this is the only teleport, and `fallbacks` counts it.
- **The encounter is data plus a director.** `mission01Encounter.ts` lists people, posts, routes and lines. `EncounterDirector` opens it, records the outcome and asks for checkpoints. Weapons and AI know nothing about the mission.
- **Weapons in hands.** The motion library has no weapon clips. `ArmRig` solves both arms onto the weapon after the walking animation has run, so legs and arms stay independent.
- **The player's hands** are the character's own arms, sleeves and gloves. `ViewModel` poses them in the eye's own space, places them at half scale close to the lens and gives them the nearest part of the depth range (`closeUp`), so they never sink into a wall and need no second render pass.
- **Inspection is a rule, its look is not.** `Arsenal` keeps the progress and ends it on anything urgent; `handling.ts` and `gestures.ts` turn progress into poses.

## Extending it

- **New weapon:** add a `WeaponDef` in `data/combat/weapons.ts` and a model function in `combat/view/WeaponModel.ts`.
- **New hand gesture:** add a pose function to `GESTURES` in `firstperson/gestures.ts` and name it in `HANDS` in `GameEngine.ts`.
- **New door:** give an opening in `structures.ts` a `leaf`.
- **Recorded sounds:** set `sample` on an entry in `data/audio/sounds.ts`; the synthesised version is then no longer used.
- **Another encounter:** write `EnemyDef` entries and spawn them from a director. Balance lives in `data/combat/difficulty.ts`.

- **New mission:** add a `MissionDef` in `data/missions`, dialogue in `data/dialogue`, targets in `data/world/interactables.ts`. `Simulation` currently loads `MISSION_01`; choosing between missions is Stage 5 work.
- **New character model:** follow the contract in [docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md) and name the file in `data/characters`.
- **Recorded voices:** add an entry to `data/dialogue/voice.ts`, see [docs/VOICE_PIPELINE.md](docs/VOICE_PIPELINE.md).
- **Debugging:** open the game with `?debug` to get `window.__TLF__` (engine and stores). The browser tests use it.
