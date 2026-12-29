# First-person migration

From version 0.4.0 the game is played in first person only. This is an architectural decision: there is no second camera to keep working, and hands, doors, papers and faces can be built for one point of view.

## Audit: what depended on the third-person camera

| Found in | What happened to it |
| --- | --- |
| `CameraController`, `ThirdPersonCamera`, `FirstPersonCamera` | Deleted. `PlayerCamera` and `HeadMotion` replace them. |
| `CameraMode` in player state, saves, stores and HUD | Deleted. Old saves that contain it still load; the value is ignored. |
| V key, its HUD hint and its entry in Settings | Now inspects the weapon. A custom key for the camera moves to the inspection. |
| Second aim line from the camera to the character in `CombatSystem` | Deleted. A shot starts at the eye and goes where the player looks. |
| Player's full body: face, gaze, foot placement, gestures, high detail | No longer loaded or calculated. A low-detail body casts the shadow. |
| `ConversationStage` directing the player's own face and hands | Directs only the other person. |
| Footsteps measured by distance | Taken from the same step counter as the head and the weapon, so they agree. |
| Full models of companions, villagers and opponents | Kept unchanged. |

## What first person needed

- **Hands** (`src/game/firstperson`): inspection of weapon and gloves, crouched and sprinting positions, gestures for doors, switches, crates, first aid and orders, and a clipboard, binoculars and radio handset that are really held.
- **Gloves** were rebuilt. The old knuckle guard was half inside the hand, which nobody could see from outside.
- **Doors**, which open away from whoever pushes them, stop short of people and are saved.
- **Interaction** goes by where the eyes point, including up and down, and does not reach through walls.
- **A torch** for dark rooms. It makes the player easier to notice.
- **Character selection** gained a first-person view, an equipment page and portraits.

## How each requirement is checked

| Requirement | Test |
| --- | --- |
| Starts in first person; nothing leads to another camera | `e2e/play.spec.ts`, `e2e/save.spec.ts` |
| Camera never in or behind a wall, always points where the player looks, bob stays small | `unit/camera.test.ts` |
| All four characters can finish the mission on foot | `unit/playthrough-*.test.ts` |
| Weapons, sights, scope, reload, inspection | `e2e/combat.spec.ts`, `unit/firstperson.test.ts` |
| Doors and interactions | `unit/firstperson.test.ts`, `e2e/firstperson.spec.ts` |
| Conversations | `e2e/firstperson.spec.ts` |
| Squad orders | `e2e/combat.spec.ts`, `unit/tactics.test.ts` |
| Saves from version 0.3.0 | `unit/systems.test.ts`, `e2e/save.spec.ts` |
