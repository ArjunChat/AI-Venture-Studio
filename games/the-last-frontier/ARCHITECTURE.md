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
| `src/game/characters`, `npcs` | GLB character loading, animation blending, NPC placement and turning |
| `src/game/missions`, `narrative`, `interaction` | Objective tracker, role casting and dialogue flags, target picking |
| `src/game/effects`, `audio`, `map`, `save` | Pooled particles, synthesised sound, chart drawing, IndexedDB |
| `src/data` | Characters, mission, dialogue and world layout as plain data |
| `src/store` | `gameStore` (screens, mission view), `playerStore` (HUD telemetry at 10 Hz), `settingsStore` |
| `tools` | Offline asset pipeline: download, retexture, convert |

## Decisions worth knowing

- **One layout, many readers.** `data/world/layout.ts` places pads, roads, forests and locations. Terrain, physics, mission triggers and the map all read it, so the map always matches the ground.
- **Imperative Three.js for the world, React Three Fiber for the character preview.** The valley has its own fixed-step loop and hundreds of pooled objects; React adds nothing there. The preview is a small declarative scene and suits R3F and drei.
- **One canvas for menu and game.** The menu background is the live valley.
- **Coordinates.** Metres; +X east, +Z south. Yaw 0 faces north and positive yaw turns left.
- **Cameras never move the player.** `CameraController` blends between two rigs that read the same yaw and pitch. In first person the body still casts a shadow but is not drawn.
- **Atmosphere in one place.** `atmosphere.ts` replaces Three's fog shader chunks, so terrain, buildings, trees and characters share the same haze. It runs in linear light just before tone mapping; Three's default order differs between direct and composed rendering.
- **Quality tiers** rebuild the engine from the main menu only. Resolution, shadows, field of view and sound change live.
- **Saves are parsed, not trusted.** `parseSave` rejects anything malformed. A bad save counts as no save; bad settings fall back key by key. If IndexedDB is blocked, the session continues in memory.

## Extending it

- **New mission:** add a `MissionDef` in `data/missions`, dialogue in `data/dialogue`, targets in `data/world/interactables.ts`. `Simulation` currently loads `MISSION_01`; choosing between missions is Stage 5 work.
- **New character model:** any GLB with the same bone names (`b_root`, `b_Pelvis`, ...) works with the shared clips. Put it in `public/assets/characters` and name it in `data/characters`.
- **Recorded voices:** `AudioManager.dialogue()` is called once per line and is the place to play a file.
- **Debugging:** open the game with `?debug` to get `window.__TLF__` (engine and stores). The browser tests use it.
