# Architecture

## The main idea

`game/core/Simulation.ts` holds every rule of the game and knows nothing about rendering, sound or the page. `GameEngine` presents it. Tests play the same `Simulation` directly in Node, so "the mission can be finished" is checked by walking the real terrain and colliders, not by mocking them.

```
keyboard, mouse -> InputManager -> MoveIntent
                                      |  fixed 1/60 s steps (GameLoop)
                                      v
      data/*  ->  Simulation: physics, player, mission, narrative, interaction
                                      |
                                      v
      GameEngine: cameras, characters, world, audio  ->  Zustand stores  ->  React UI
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
| `src/game/player`, `physics`, `camera` | Movement rules, Rapier capsule, collision set-up, both camera rigs |
| `src/game/characters` | Modular character models, outfits, animation state machine, foot placement, face control |
| `src/game/npcs` | `Patrol` (where people walk, part of the rules) and `NPCManager` (how they look, turn and react) |
| `src/game/missions`, `narrative`, `interaction` | Objective tracker, role casting and dialogue flags, conversation staging and speech timing, target picking |
| `src/game/effects`, `audio`, `map`, `save` | Pooled particles, synthesised sound, chart drawing, IndexedDB |
| `src/data` | Characters, mission, dialogue and world layout as plain data |
| `src/store` | `gameStore` (screens, mission view), `playerStore` (HUD telemetry at 10 Hz), `settingsStore`, `wardrobeStore` (outfits) |
| `tools` | Offline asset pipeline, see [docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md) |

## Decisions worth knowing

- **One layout, many readers.** `data/world/layout.ts` places pads, roads, forests and locations. Terrain, physics, mission triggers and the map all read it, so the map always matches the ground.
- **Imperative Three.js for the world, React Three Fiber for the character preview.** The valley has its own fixed-step loop and hundreds of pooled objects; React adds nothing there. The preview is a small declarative scene and suits R3F and drei.
- **One canvas for menu and game.** The menu background is the live valley.
- **Coordinates.** Metres; +X east, +Z south. Yaw 0 faces north and positive yaw turns left.
- **Cameras never move the player.** `CameraController` blends between two rigs that read the same yaw and pitch. In first person the body still casts a shadow but is not drawn.
- **Atmosphere in one place.** `atmosphere.ts` replaces Three's fog shader chunks, so terrain, buildings, trees and characters share the same haze. It runs in linear light just before tone mapping; Three's default order differs between direct and composed rendering.
- **One table for quality.** `world/quality.ts` holds every number that differs between presets. Static objects are culled by size and distance, trees switch from rebuilt geometry to pictures, characters switch to `_lod1` meshes, and `SceneManager.adapt` lowers the resolution when frames are late.
- **People move by the rules, not by the renderer.** Patrols run in `Simulation` along short fixed legs that a test keeps clear. People stop when the player is near and return to their post when an objective needs them.
- **Outfits are data.** `Customization.ts` maps choices to mesh parts and materials and repairs unknown values. The wardrobe has its own storage key, so trying clothes cannot change a mission save.
- **Quality tiers** rebuild the engine from the main menu only. Resolution, shadows, field of view and sound change live.
- **Saves are parsed, not trusted.** `parseSave` rejects anything malformed. A bad save counts as no save; bad settings fall back key by key. If IndexedDB is blocked, the session continues in memory.

## Extending it

- **New mission:** add a `MissionDef` in `data/missions`, dialogue in `data/dialogue`, targets in `data/world/interactables.ts`. `Simulation` currently loads `MISSION_01`; choosing between missions is Stage 5 work.
- **New character model:** follow the contract in [docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md) and name the file in `data/characters`.
- **Recorded voices:** add an entry to `data/dialogue/voice.ts`, see [docs/VOICE_PIPELINE.md](docs/VOICE_PIPELINE.md).
- **Debugging:** open the game with `?debug` to get `window.__TLF__` (engine and stores). The browser tests use it.
