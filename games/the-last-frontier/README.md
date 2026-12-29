# The Last Frontier

*Some borders are drawn on maps. Others are tested by people.*

A browser-based 3D military thriller set in 2026 on a fictional Himalayan frontier. An Indian task force enters the Silent Valley to find out why a settlement was evacuated, why a relay station went quiet and where a four-person reconnaissance team has gone.

This is **Stage 2**: one complete mission with rebuilt characters, animation, faces and scenery. There is no combat yet. See [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) for what is finished, approximate or missing.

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
| `npm test` | Unit and simulation tests, including four full mission playthroughs |
| `npm run test:e2e` | Real-browser tests against the production build |
| `npm run typecheck` | TypeScript only |
| `npm run lint` | ESLint |
| `npm run assets:fetch` | Re-downloads the Poly Haven source assets (already included) |

`test:e2e` uses a Chromium at `/opt/pw-browsers/chromium` if there is one. Otherwise run `npx playwright install chromium` once.

## Controls

| Key | Action |
| --- | --- |
| W A S D or arrows | Move |
| Mouse | Look (click the game once to capture the mouse) |
| Shift | Sprint, uses stamina |
| Space | Jump |
| C | Crouch (hold, or toggle in Settings) |
| E | Interact, continue dialogue |
| 1 to 3 | Choose a dialogue reply |
| V | First-person or third-person camera |
| M | Map: drag to pan, scroll to zoom |
| Esc | Pause |

## Characters

**Character Selection** in the main menu shows each person in 3D. Drag or use the left and right arrow keys to turn them. Switch between full, kit and face views, see them stand, walk, run or crouch, and try eight expressions. **Uniform and kit** changes clothing, equipment and appearance. Outfits are remembered, appear in the mission and never touch your saved progress.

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

The game saves in IndexedDB after each objective, every 30 seconds, when you pause and when you quit.

## Documents

- [ARCHITECTURE.md](ARCHITECTURE.md): how the code is organised and why
- [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md): test results, known limits, temporary assets, licences
- [docs/ASSETS.md](docs/ASSETS.md): every third-party asset and its licence
- [docs/ASSET_PIPELINE.md](docs/ASSET_PIPELINE.md): how characters, trees and props are made
- [docs/VOICE_PIPELINE.md](docs/VOICE_PIPELINE.md): adding recorded voices and lip sync
- [docs/STAGE2_PLAN.md](docs/STAGE2_PLAN.md): the Stage 2 audit and plan
- [ROADMAP.md](ROADMAP.md): Stages 1 to 9
