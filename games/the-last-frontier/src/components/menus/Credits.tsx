import { GAME } from '../../app/gameConfig';
import { useGame } from '../../store/gameStore';
import { MenuButton } from '../ui/controls';

const ROWS: [string, string][] = [
  ['Story, characters, world and code', 'Original work for The Last Frontier. Every person, unit, place and event is fictional. The game depicts no real operation, border position or serving soldier.'],
  ['Character bodies and faces', 'Built for this game from the MakeHuman base mesh and targets, CC0. Uniforms, equipment and unit marks are original designs.'],
  ['Character motion', 'Motion capture from the Microsoft Rocketbox library, MIT licence, retargeted and blended by the game.'],
  ['Props, surfaces, plants and sky light', 'Poly Haven, released under CC0. Trees and bushes are baked from its scanned plants.'],
  ['Terrain, buildings, sky, particles and map', 'Generated in code for this project.'],
  ['Sound and music', 'Synthesised live by the game. No recordings are used.'],
  ['Typefaces', 'Barlow and Barlow Condensed by Jeremy Tribby, SIL Open Font Licence.'],
  ['Technology', 'Three.js, React, React Three Fiber, Rapier, Zustand, Vite and Tailwind CSS.'],
];
export function Credits() {
  return <section className="graticule scroller fade absolute inset-0 overflow-auto bg-ink/94 px-[clamp(1.5rem,6vw,6rem)] py-14"><div className="enter max-w-4xl"><h2 className="font-display text-6xl font-semibold">Credits</h2><dl className="mt-10">{ROWS.map(([k, v]) => <div key={k} className="grid gap-x-10 gap-y-1 border-t border-bone/12 py-4 md:grid-cols-[18rem_1fr]"><dt className="font-display text-xl font-medium">{k}</dt><dd className="text-ash">{v}</dd></div>)}</dl><p className="mt-6 text-sm text-ash">{GAME.title} {GAME.version}</p><div className="mt-6 max-w-xs"><MenuButton back autoFocus onClick={() => useGame.setState({ screen: 'main' })}>Return to menu</MenuButton></div></div></section>;
}
