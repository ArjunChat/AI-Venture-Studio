import { engine } from '../../app/engineRef';
import { PRIMARIES, WEAPONS, type WeaponDef } from '../../data/combat/weapons';
import { useCombat } from '../../store/combatStore';
import { MenuButton } from '../ui/controls';

const BARS: [string, (w: WeaponDef) => number][] = [['Stopping power', (w) => w.damage / 70], ['Rate of fire', (w) => (w.auto ? 1 : w.roundsPerMinute / 620)], ['Reach', (w) => w.falloff.to / 260], ['Handling', (w) => 1 - (w.aim - 0.1) / 0.45], ['Steadiness', (w) => 1 - w.recoil.up / 2.8]];
const Card = ({ w, on, pick }: { w: WeaponDef; on: boolean; pick?: () => void }) => {
  const body = <><div className="flex items-baseline justify-between"><b className="font-display text-3xl font-semibold">{w.name}</b><span className="text-ash">{w.category}</span></div><p className="mt-1 min-h-12 text-ash">{w.note}</p><dl className="mt-3 space-y-1.5">{BARS.map(([k, f]) => <div key={k} className="grid grid-cols-[8.5rem_1fr] items-center gap-3"><dt className="text-sm">{k}</dt><dd className="h-[5px] bg-bone/12"><div className="h-full bg-bone/80" style={{ width: `${Math.min(1, Math.max(0.06, f(w))) * 100}%` }} /></dd></div>)}</dl><p className="mt-3 font-display text-lg tabular-nums">{w.magazine} rounds, {w.reserve} carried</p></>;
  return pick ? <button aria-pressed={on} onClick={pick} className={`border-l-4 bg-slate/80 p-6 text-left transition-colors ${on ? 'border-brass' : 'border-bone/15 hover:border-bone/60'}`}>{body}<span className="mt-3 block font-display text-xl text-brass">{on ? 'Carry on with this one' : 'Take this one'}</span></button> : <div className="border-l-4 border-bone/15 p-6">{body}</div>;
};
/** The rack beside the range: choose which rifle to carry. The sidearm always comes along. */
export function LoadoutScreen() {
  const mine = useCombat((c) => c.slots?.primary.name);
  return <section role="dialog" aria-label="Weapon rack" className="scroller fade absolute inset-0 z-10 overflow-auto bg-ink/90 px-[clamp(1.5rem,6vw,6rem)] py-12"><div className="enter mx-auto max-w-5xl"><h2 className="font-display text-6xl font-semibold">Weapon rack</h2><p className="mt-2 text-lg text-ash">Choose a rifle. Magazines are filled either way, and you can come back and change your mind.</p>
    <div className="mt-8 grid gap-5 md:grid-cols-2">{PRIMARIES.map((w) => <Card key={w.id} w={w} on={w.name === mine} pick={() => engine().equip(w.id)} />)}</div><h3 className="mt-8 font-display text-2xl font-medium">Always with you</h3><div className="mt-3 grid gap-5 md:grid-cols-2"><Card w={WEAPONS.sidearm} on={false} /></div><div className="mt-6 max-w-xs"><MenuButton back onClick={() => engine().resume()}>Leave it</MenuButton></div></div></section>;
}
