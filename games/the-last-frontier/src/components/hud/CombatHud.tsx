import { useEffect, useReducer } from 'react';
import { ORDERS } from '../../data/combat/squad';
import { DEFAULT_BINDINGS, keyName, type Control } from '../../data/controls';
import { useCombat, type Contact } from '../../store/combatStore';
import { useGame } from '../../store/gameStore';
import { usePlayer } from '../../store/playerStore';
import { useSettings } from '../../store/settingsStore';
import { Key } from '../ui/controls';

const HOLD = { none: '', zone: 'Weapons stay safe inside the wire. The range is open.', friend: 'Friend in the line of fire', wall: 'Muzzle blocked' };
const ORDER_KEY: Record<string, Control> = { follow: 'follow', hold: 'hold', regroup: 'regroup', move: 'move', cover: 'cover', interact: 'handle' };
const arc = (r: number, half: number) => { const x = Math.sin(half) * r, y = -Math.cos(half) * r; return `M${-x} ${y}A${r} ${r} 0 0 1 ${x} ${y}`; };

/** Re-renders on its own while something on it is fading, so the stores need no timers. */
function useFade(active: boolean) { const [, tick] = useReducer((n: number) => n + 1, 0); useEffect(() => { if (!active) return; const id = setInterval(tick, 60); return () => clearInterval(id); }, [active]); }

/** Who is noticing, from where, and how sure they are. Fills towards certainty; nothing is shown for people who have noticed nothing. */
function Awareness({ contacts }: { contacts: Contact[] }) {
  const { x, z, yaw } = usePlayer();
  return <g data-testid="awareness">{contacts.filter((c) => c.state !== 'calm').map((c) => { const bearing = Math.atan2(c.x - x, -(c.z - z)) + yaw, deg = (bearing * 180) / Math.PI, hostile = c.state === 'hostile', k = hostile ? 1 : c.awareness; return <g key={c.id} transform={`rotate(${deg})`}><path d={arc(132, 0.17)} fill="none" stroke="#0b0e0f" strokeOpacity=".5" strokeWidth="7" /><path d={arc(132, 0.17)} fill="none" stroke="#ece5d5" strokeOpacity=".35" strokeWidth="3.5" /><path d={arc(132, 0.17 * Math.max(0.08, k))} fill="none" stroke={hostile ? '#cf5a3a' : '#dca04c'} strokeWidth="3.5" /></g>; })}</g>;
}
function Reticle() {
  const c = useCombat(), { yaw, cameraMode } = usePlayer(), s = useSettings(), overlay = useGame((g) => g.overlay), now = performance.now(), hit = c.hit && now - c.hit.at < 260 ? c.hit : null, hurts = c.hurts.filter((h) => now - h.at < 1500);
  useFade(!!hit || hurts.length > 0); if (overlay || c.down) return null;
  const gap = Math.max(5, c.gap * innerHeight), bare = cameraMode === 'fps' && c.aim > 0.5, show = s.crosshair && c.weapon && !c.scoped && !bare && c.weapon.reload === 0, colour = c.hold === 'none' ? '#ece5d5' : '#cf5a3a';
  return (
    <svg className="absolute left-1/2 top-1/2 h-[320px] w-[320px] -translate-x-1/2 -translate-y-1/2 overflow-visible" viewBox="-160 -160 320 320" aria-hidden>
      {show && <g data-testid="crosshair" stroke={colour} strokeWidth="1.8" style={{ filter: 'drop-shadow(0 0 1.5px #000)' }}>{[0, 90, 180, 270].map((r) => <path key={r} d={`M0 ${-gap}v-8`} transform={`rotate(${r})`} />)}<circle r="1" fill={colour} stroke="none" /></g>}
      {bare && !c.scoped && c.weapon?.id === 'rifle' && c.weapon.reload === 0 && <circle r="2.4" fill="#e2492f" style={{ filter: 'drop-shadow(0 0 3px #e2492f)' }} />}
      {c.weapon && c.weapon.reload > 0 && <g fill="none" strokeWidth="3"><circle r="17" stroke="#0b0e0f" strokeOpacity=".5" /><circle r="17" stroke="#ece5d5" strokeDasharray={`${c.weapon.reload * 106.8} 200`} transform="rotate(-90)" /></g>}
      {hit && <g stroke={hit.kind === 'down' ? '#cf5a3a' : '#fff'} strokeWidth="2.2" opacity={1 - (now - hit.at) / 300}>{[45, 135, 225, 315].map((r) => <path key={r} d="M0 -9v-9" transform={`rotate(${r})`} />)}</g>}
      {hurts.map((h) => <path key={h.id} d={arc(108, 0.3)} fill="none" stroke="#cf5a3a" strokeWidth="8" opacity={0.85 * (1 - (now - h.at) / 1500)} transform={`rotate(${((yaw - h.bearing) * 180) / Math.PI})`} />)}
      {s.awarenessHints && <Awareness contacts={c.contacts} />}
    </svg>
  );
}
function Scope() {
  const down = usePlayer((p) => p.state === 'crouch');
  return <div data-testid="scope" className="absolute inset-0" aria-hidden><div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 50%, transparent 0, transparent min(40.5vh,40.5vw), rgb(4 5 5 / .55) min(41.5vh,41.5vw), #040505 min(43.5vh,43.5vw))' }} />
    <svg className="absolute left-1/2 top-1/2 h-[84vh] w-[84vh] -translate-x-1/2 -translate-y-1/2" viewBox="-100 -100 200 200" stroke="#0a0b0b" fill="none"><path d="M-98 0H-22M22 0H98M0 98V22" strokeWidth="1.5" /><path d="M-22 0H-1.6M1.6 0H22M0 -40V-1.6M0 1.6V22" strokeWidth=".35" />{[6, 12, 18].map((y) => <path key={y} d={`M${-3 + y / 9} ${y}H${3 - y / 9}`} strokeWidth=".35" />)}{[-16, -8, 8, 16].map((x) => <path key={x} d={`M${x} -1.6V1.6`} strokeWidth=".35" />)}<circle r=".55" fill="#c8402a" stroke="none" /></svg>{!down && <span className="text-lift absolute bottom-[9vh] left-1/2 -translate-x-1/2 text-sm text-bone/70">Crouch to steady the sight</span>}</div>;
}
function Squad() {
  const { squad, order } = useCombat(); if (!squad.length) return null;
  return <div data-testid="squad" className="text-lift mb-5 w-60"><div className="mb-1.5 flex items-baseline justify-between text-sm text-bone/80"><span>Squad</span><span data-testid="squad-order">{ORDERS.find((o) => o.id === order)?.label}</span></div>
    {squad.map((m) => <div key={m.id} className="mb-1.5"><div className="flex items-baseline justify-between"><span className={`font-display text-lg font-medium leading-tight ${m.down ? 'text-rust' : ''}`}>{m.name}</span><span className="text-sm tabular-nums text-bone/75">{m.down ? 'Needs help' : `${m.distance} m`}</span></div><div className="h-[4px] bg-ink/60 ring-1 ring-bone/20"><div className={`h-full origin-left ${m.health < 0.4 ? 'bg-rust' : 'bg-bone/85'}`} style={{ transform: `scaleX(${m.health})` }} /></div></div>)}</div>;
}
export { Squad as SquadPanel };

export function WeaponPanel() {
  const { weapon: w, slots, squad, menu } = useCombat(), b = useSettings((s) => s.bindings) ?? DEFAULT_BINDINGS, low = w && w.rounds <= w.magazine * 0.25;
  if (menu) return null; // the order menu takes this corner
  if (!w) return slots && <div className="text-lift mb-4 space-y-1.5 text-right" data-testid="weapon">{(['primary', 'secondary'] as const).map((k) => <div key={k} className="flex items-center justify-end gap-2.5"><Key>{keyName(b[k])}</Key><span>{slots[k].name}</span></div>)}{squad.length > 0 && <div className="flex items-center justify-end gap-2.5"><Key>{keyName(b.command)}</Key><span>Orders</span></div>}</div>;
  return <div className="text-lift mb-4 text-right" data-testid="weapon"><div className="font-display text-xl font-medium leading-none text-bone/90">{w.name}</div><div className="mt-1 flex items-baseline justify-end gap-2 font-display tabular-nums leading-none"><b data-testid="rounds" className={`text-6xl font-semibold ${low ? 'text-rust' : ''}`}>{w.rounds}</b><span data-testid="reserve" className="text-2xl text-bone/75">{w.reserve}</span></div>
    <div className="ml-auto mt-2 h-[4px] w-44 bg-ink/60 ring-1 ring-bone/20"><div className={`h-full origin-right ${w.reload ? 'bg-brass' : low ? 'bg-rust' : 'bg-bone/85'}`} style={{ transform: `scaleX(${w.reload || w.rounds / w.magazine})` }} /></div><div data-testid="weapon-status" className="mt-1 h-5 text-sm text-bone/85">{w.reload ? 'Reloading' : !w.rounds && !w.reserve ? 'No ammunition' : low && w.reserve ? <span>Reload <Key>{keyName(b.reload)}</Key></span> : ''}</div></div>;
}
function OrderMenu() {
  const { menu, order } = useCombat(), b = useSettings((s) => s.bindings); if (!menu) return null;
  return <div role="menu" aria-label="Orders" data-testid="orders" className="enter absolute right-7 top-[13%] w-72 border-r-2 border-brass bg-gradient-to-l from-ink/92 to-ink/55 py-4 pl-6 pr-5"><div className="mb-2 font-display text-2xl font-medium">Orders</div>{ORDERS.map((o, i) => <div role="menuitem" key={o.id} className="grid grid-cols-[2rem_1fr_auto] items-center gap-3 py-1.5"><Key>{i + 1}</Key><div className="leading-tight"><div className={`font-display text-xl ${o.id === order ? 'text-brass' : ''}`}>{o.label}</div><div className="text-sm text-ash">{o.hint}</div></div><span className="font-display text-ash">{keyName(b[ORDER_KEY[o.id]])}</span></div>)}</div>;
}
/** Everything the HUD adds for combat, drawn around the middle of the screen. */
export function CombatHud() {
  const c = useCombat(), overlay = useGame((g) => g.overlay), health = usePlayer((p) => p.health), large = useSettings((s) => s.subtitlesLarge), recent = c.hurts.some((h) => performance.now() - h.at < 500), danger = c.down ? 1 : Math.max(0, (45 - health) / 45) * 0.8 + (recent ? 0.25 : 0);
  return <>{c.scoped && !overlay && <Scope />}
    <div className="absolute inset-0 transition-opacity duration-300" style={{ opacity: danger, background: c.down ? 'radial-gradient(circle, rgb(8 9 9 / .55), rgb(5 5 5 / .96))' : 'radial-gradient(ellipse at center, transparent 52%, rgb(94 26 16 / .62))' }} />
    <Reticle />{!overlay && c.hold !== 'none' && c.weapon && <div data-testid="hold" className="text-lift absolute left-1/2 top-[57%] -translate-x-1/2 whitespace-nowrap text-bone/90">{HOLD[c.hold]}</div>}
    {!overlay && <OrderMenu />}
    <div className={`absolute left-1/2 top-[71%] flex w-[min(46rem,60vw)] -translate-x-1/2 flex-col items-center gap-1.5 text-center ${overlay ? 'invisible' : ''}`} aria-live="polite" data-testid="barks">{c.barks.map((b) => <p key={b.id} className={`enter bg-ink/55 px-3 py-0.5 ${large ? 'text-2xl' : 'text-lg'} leading-snug`}><span className="text-brass">{b.speaker}</span>&ensp;{b.text}</p>)}</div></>;
}
