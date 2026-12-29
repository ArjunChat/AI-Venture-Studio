# Stage 3 plan: combat, enemy awareness and squad

## What the audit found

- `Simulation` already owns every rule and runs headless with real Rapier physics. Combat, enemies and the squad join it there; `GameEngine` only presents them.
- There was no weapon, projectile, damage or enemy code. `health` lived in `PlayerController` and was only changed by falls.
- People walked fixed legs. There was no path finding.
- The motion library has no weapon, stealth or knockdown clips, so those poses are layered in code over the existing locomotion.
- Baseline before any change: typecheck, lint and build clean, 57 of 57 unit tests, 16 of 16 browser tests.

## Shape of the new code

| Part | Where | Owns |
| --- | --- | --- |
| Definitions | `data/combat` | Weapons, difficulty presets, squad roles and lines, the encounter |
| Weapons | `game/combat/Firearm`, `Arsenal` | Magazine, reserve, reload, spread; slots, drawing, aiming |
| Shots and health | `game/combat/Ballistics`, `Health`, `CombatSystem` | Ray casts, hit volumes, damage, one register of everybody's health |
| Moving around | `game/ai/NavGrid`, `Walker` | Walkable cells from the real colliders, A*, steering |
| Enemies | `game/ai/Perception`, `EnemyBrain`, `EnemyForce` | Sight, hearing, memory, states, shared alerts |
| Squad | `game/squad` | Orders, formation, cover, support fire |
| Mission | `data/missions/mission01Encounter`, `game/missions/EncounterDirector` | Optional objectives, outcome, checkpoints |
| Presentation | `game/combat/view`, `game/audio/SoundBank`, `components/hud` | Models, poses, effects, sound, HUD |

Rules emit plain events; nothing in the rules knows about Three.js, sound or React.

## Milestones

A weapons, B presentation, C health, D enemies, E squad, F stealth, G mission, H HUD, balance, performance and tests.

## Story placement

The opening, the outpost and the main road stay free of combat. The one encounter is optional: four men in borrowed uniforms, the "clean boots" the elder describes, guard an uncharted cable junction in open forest 45 m south of the relay road. It opens only after two locations are surveyed, and it can be avoided, observed, slipped past, disturbed or fought.
