# Stage 2 plan and audit

## Baseline found in Stage 1

Type check and build clean, 30 of 30 unit tests, 7 browser tests. There was no lint script.

| Area | Stage 1 | Decision for Stage 2 |
| --- | --- | --- |
| Rules | Headless `Simulation`, separate from rendering | Kept. All new behaviour that affects play (patrols, outfits in saves) lives there and is tested without a browser. |
| Characters | Recoloured Rocketbox avatars, generic faces | Replaced with four purpose-built people. Rocketbox is now used for motion only. |
| Animation | Seven clips, simple cross-fade | State machine, gait blending, layered upper body, foot placement, face units |
| World | Procedural buildings, cone-like trees | Same layout and colliders, new vegetation, second detail pass on buildings |
| Quality | Three presets spread through the code | One table, `world/quality.ts`, four presets |
| Saves | IndexedDB, parsed defensively | Format unchanged; outfits fill a field that Stage 1 had reserved |

## Milestones

1. Audit and plan
2. Characters
3. Animation
4. Faces and dialogue performance
5. Environment
6. Character preview and customization
7. Optimisation, regression tests, documentation

Results are in [DEVELOPMENT_STATUS.md](../DEVELOPMENT_STATUS.md).
