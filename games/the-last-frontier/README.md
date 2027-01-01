# The Last Frontier

*Some borders are drawn on maps. Others are tested by people.*

A browser-based 3D military thriller set in 2026 on a fictional Himalayan frontier. An Indian task force enters the Silent Valley to find out why a settlement was evacuated, why a relay station went quiet and where a four-person reconnaissance team has gone.

The whole game is played in **first person**: walking, fighting, reading, opening doors and talking to people. The whole campaign is playable: six connected missions, three endings and an epilogue. They are the Silent Valley, Ghost Signal in Kuhasa Meadow, the Forgotten Station under the hill, Lines of Trust in the river town of Devgarh, Point of No Return below the headwall, and the Last Frontier at the lake above it, with weapons, hostile people who see and hear, a squad that takes orders, and people who remember what you did and say so. Every fight can be avoided. A campaign screen records what you decided and can prove, and a finished mission can be played again without changing any of it. See [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) for what is finished, approximate or missing.

All people, units, places and events are invented. The game depicts no real operation, border position or serving soldier.

## Install and run

You need Node.js 20.19 or newer (tested on 22), npm, and a current desktop Chrome with hardware acceleration on.

```bash
cd games/the-last-frontier
npm install
npm run dev        # http://localhost:5173
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Type check, then production build into `dist/` |
| `npm run preview` | Serves the production build at http://localhost:4173 |
| `npm test` | Unit and simulation tests, including full playthroughs of every mission as every character |
| `npm run test:e2e` | Real-browser tests against the production build |
| `npm run typecheck` | TypeScript only |
| `npm run lint` | ESLint |
| `npm run assets:fetch` | Re-downloads the Poly Haven source assets (already included) |

`test:e2e` uses a Chromium at `/opt/pw-browsers/chromium` if there is one. Otherwise run `npx playwright install chromium` once.

## Controls

Every key below except movement, sprint and pause can be changed in **Settings > Controls**.

| Key | Action |
| --- | --- |
| W A S D or arrows, Shift | Move, sprint (uses stamina) |
| Mouse | Look (click the game once to capture the mouse) |
| Space, C | Jump, crouch (hold, or toggle in Settings) |
| E | Interact, open or close a door, continue dialogue |
| N | Torch |
| 1 to 3 | Choose a dialogue reply |
| 1, 2, X | Rifle, sidearm, sling the weapon. The mouse wheel switches |
| Left mouse or J | Fire |
| Right mouse or L | Aim (hold, or press to switch in Settings) |
| R | Reload |
| Q, then 1 to 6 | Order menu |
| F, H, G | Squad: follow me, hold position, regroup |
| T, B, Y | Squad: move where I am looking, take cover, handle that objective |
| V | Look over the weapon, or your hands when they are empty |
| M | Map: drag to pan, scroll to zoom |
| Esc | Pause |

The mouse fires only while the game holds the pointer, so dragging to look around never fires a shot.

## Weapons, squad and staying unseen

- **Weapons** stay on safe inside the outpost, except on the practice range. The rack beside the range offers the Varuna R5 rifle or the scoped Shikhar L2. The Nila P3 sidearm always comes along.
- **Squad.** Two of the other three characters join after you speak with them. They follow, hold, take cover, shoot back once a fight has started, and can be helped up when hurt.
- **Hostile people** notice you by sight and sound. The arcs around the crosshair point to whoever is noticing you, and a full arc means they are certain. Crouch, keep to the trees, stay out of view and walk slowly. **Settings > Staying unseen** gives the exact distances.
- **Being hurt.** Health returns after a quiet spell. If you go down, restart from the last checkpoint or from the start of the mission.
- **Torch.** It helps in the bunker and the houses, and makes you easier to notice from outside.
- **Difficulty:** Recruit, Regular or Veteran, chosen before the mission and changeable at any time.

## People who remember

- **Trust.** Every main character judges what you do by their own measure. Rohan likes a quick plan, Vikram does not, and Nandita minds being kept in the dark. Trust changes what people say and how soon your squad acts on an order. **Esc > Field notes** describes it in words, never as a number.
- **Field notes** collect what you have found and what it adds up to. Two finds are enough to report to the duty officer, who will have something to say about them.
- **Disagreements.** Your two companions sometimes want different things and ask you to decide. Both remember the answer.
- **The outpost and the settlement** go on without you. People walk between their places, talk when they meet, and take cover when shots are fired nearby. A weapon pointed at a villager is not forgotten.
- **Squad.** Without an order, companions take cover under fire, help each other up, keep doorways and your line of fire clear, and tell you how many people they see, where and how far.

## Characters

**Character Selection** in the main menu shows each person in 3D. Drag or use the left and right arrow keys to turn them. Switch between full, kit, face and first-person views, see them stand, walk, run or crouch, and try eight expressions. **Uniform and kit** changes clothing, equipment and appearance. **Equipment** lists what the person adds to the squad and the weapons. The first-person view shows the sleeves, gloves and weapon you will see during play. The full figure appears only in this menu. Outfits are remembered, appear in the mission and never touch your saved progress.

## Performance

**Settings > Quality** has four presets. Low is meant for integrated graphics, Medium for a typical desktop, High and Ultra for a dedicated graphics card. **Adaptive resolution** is on by default and lowers sharpness for a moment when the frame rate drops. **Show frame rate** displays the result.

## Mission 01: The Silent Valley

1. Enter the forward operating base
2. Speak with the assigned officer
3. Visit the briefing area
4. Speak with a squad member
5. Explore the surrounding area (any two of three locations)
6. Locate the communications building
7. Access the relay console

Optional tasks open along the way, some of them only if you learn or promise something. Two are always there: the practice range, and a cable junction in the forest that is on nobody's map. The junction can be left alone, watched, entered quietly, disturbed by switching off its generator, or fought over. If you get what is there, the debriefing says how: unnoticed, noticed, or by force. It also lists what you carry with you: promises, people and open questions.

The game saves in IndexedDB after each objective, every 30 seconds, when you pause and when you quit, but never during a fight. Checkpoints are kept separately.

## Documents

- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is organised and why
- [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md): test results, known limits, temporary assets, licences
- [docs/STAGE5_REPORT.md](docs/STAGE5_REPORT.md): the campaign, its tests, performance and limits in one place (spoilers)
- [docs/STAGE5_VALIDATION.md](docs/STAGE5_VALIDATION.md): the final validation of Stage 5, with open defects (spoilers)
- [docs/STAGE6_READINESS.md](docs/STAGE6_READINESS.md): what Stage 6 can build on, and what it needs from outside
- [docs/ASSETS.md](docs/ASSETS.md): every third-party asset and its licence
- [docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md): how characters, trees and props are made
- [docs/VOICE_PIPELINE.md](docs/VOICE_PIPELINE.md): adding recorded voices and lip sync
- [docs/FPS_MIGRATION.md](docs/FPS_MIGRATION.md): why and how the game became first person only
- [docs/STAGE4_PLAN.md](docs/STAGE4_PLAN.md): the Stage 4 audit, plan and risks
- [docs/visual-direction/README.md](docs/visual-direction/README.md): what the reference pictures ask for
- [docs/STAGE3_PLAN.md](docs/STAGE3_PLAN.md): the Stage 3 audit and plan
- [docs/STAGE2_PLAN.md](docs/STAGE2_PLAN.md): the Stage 2 audit and plan
- [ROADMAP.md](ROADMAP.md): Stages 1 to 9
