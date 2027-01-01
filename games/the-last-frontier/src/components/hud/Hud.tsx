import { useMission } from '../../app/mission';
import { getCharacter } from '../../game/characters/CharacterData';
import { useGame } from '../../store/gameStore';
import { usePlayer } from '../../store/playerStore';
import { useSettings } from '../../store/settingsStore';
import { keyName } from '../../data/controls';
import { useCombat } from '../../store/combatStore';
import { Key } from '../ui/controls';
import { CombatHud, SquadPanel, WeaponPanel } from './CombatHud';

const CARDINAL: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
const wrap = (d: number) => ((d + 540) % 360) - 180;

function Compass() {
  const { yaw, x, z } = usePlayer(), { marker, finished } = useGame(), contacts = useCombat((c) => c.contacts), optional = useCombat((c) => c.optional), heading = ((-yaw * 180) / Math.PI + 360) % 360, W = 380, PX = W / 110;
  const m = finished ? undefined : marker ?? undefined, dist = m && Math.hypot(m.x - x, m.z - z), off = m && wrap((Math.atan2(m.x - x, -(m.z - z)) * 180) / Math.PI - heading);
  return (
    <div className="absolute left-1/2 top-5 -translate-x-1/2 text-center" aria-label={`Heading ${Math.round(heading)} degrees`}>
      <svg width={W} height={52} viewBox={`${-W / 2} 0 ${W} 52`} className="max-w-[46vw]" style={{ maskImage: 'linear-gradient(90deg,transparent,#000 22%,#000 78%,transparent)' }}>
        {Array.from({ length: 24 }, (_, i) => i * 15).map((d) => { const o = wrap(d - heading) * PX; return Math.abs(o) < W / 2 && <g key={d} transform={`translate(${o} 0)`}>{CARDINAL[d] ? <text y={16} textAnchor="middle" className="fill-bone font-display text-[17px] font-semibold" style={{ paintOrder: 'stroke', stroke: 'rgb(0 0 0/.55)', strokeWidth: 3 }}>{CARDINAL[d]}</text> : <path d="M0 5v9" stroke="#ece5d5" strokeOpacity=".7" strokeWidth="1.5" />}</g>; })}
        <path d="M0 22l-4 6h8z" fill="#ece5d5" />
        {optional.map((q) => { const M = q.marker; if (!M || Math.hypot(M.x - x, M.z - z) > 150) return null; const o = wrap((Math.atan2(M.x - x, -(M.z - z)) * 180) / Math.PI - heading) * PX; return Math.abs(o) < W / 2 && <path key={q.id} d="M0 1l4.5 5.5L0 12l-4.5-5.5z" transform={`translate(${o} 32)`} fill="rgb(11 14 15/.5)" stroke="#dca04c" strokeWidth="1.6" />; })}
        {contacts.map((c) => { const o = wrap((Math.atan2(c.x - x, -(c.z - z)) * 180) / Math.PI - heading) * PX; return Math.abs(o) < W / 2 && <circle key={c.id} cx={o} cy={48} r="3" fill={c.state === 'hostile' ? '#cf5a3a' : c.state === 'curious' ? '#dca04c' : '#ece5d5'} fillOpacity={c.seen ? 1 : 0.5} stroke="rgb(0 0 0/.7)" />; })}
        {off !== undefined && <path d="M0 0l5.5 6.5L0 13l-5.5-6.5z" transform={`translate(${Math.max(-W / 2 + 60, Math.min(W / 2 - 60, off * PX))} 32)`} fill="#dca04c" stroke="rgb(0 0 0/.6)" />}
      </svg>
      {dist !== undefined && <div className="text-lift -mt-1 font-display text-lg tabular-nums text-brass">{Math.round(dist)} m</div>}
    </div>
  );
}
const Bar = ({ value, label, low }: { value: number; label: string; low: boolean }) => <div role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="grid grid-cols-[4.2rem_13rem] items-center gap-3"><span className="text-lift text-sm">{label}</span><div className="h-[7px] bg-ink/60 ring-1 ring-bone/25"><div className={`h-full origin-left ${low ? 'bg-rust' : label === 'Health' ? 'bg-bone' : 'bg-brass'}`} style={{ transform: `scaleX(${value / 100})`, transition: 'transform .15s linear' }} /></div></div>;

/** Other work that is open, nearest first. It never replaces the objective and can be ignored; the map lists all of it. */
function Optional() { const list = useCombat((c) => c.optional), x = usePlayer((p) => Math.round(p.x / 10) * 10), z = usePlayer((p) => Math.round(p.z / 10) * 10); const near = [...list].sort((a, b) => (a.marker ? Math.hypot(a.marker.x - x, a.marker.z - z) : 60) - (b.marker ? Math.hypot(b.marker.x - x, b.marker.z - z) : 60)).slice(0, 2); return <div data-testid="optional">{near.map((o, i) => <div key={o.id} className={`mt-3 border-l-2 border-bone/40 pl-3 ${i ? '[@media(max-height:680px)]:hidden' : ''}`}><div className="text-sm text-bone/75">Optional</div><div className="font-display text-xl leading-tight">{o.title}{o.count && <span className="text-brass"> {o.count[0]}/{o.count[1]}</span>}</div>{(!o.marker || Math.hypot(o.marker.x - x, o.marker.z - z) < 80) && <div className="text-[.9rem] leading-snug text-bone/90">{o.hint}</div>}</div>)}</div>; }

/** Two soft circles that overlap, the way a pair of binoculars is really seen. */
const Glasses = () => <svg data-testid="glasses" aria-hidden className="fade absolute inset-0 h-full w-full" viewBox="-160 -90 320 180" preserveAspectRatio="xMidYMid slice"><defs><radialGradient id="barrel"><stop offset=".9" stopColor="#fff" /><stop offset="1" stopColor="#000" /></radialGradient><mask id="barrels"><rect x="-400" y="-400" width="800" height="800" fill="#000" /><circle cx="-38" r="76" fill="url(#barrel)" style={{ mixBlendMode: 'lighten' }} /><circle cx="38" r="76" fill="url(#barrel)" style={{ mixBlendMode: 'lighten' }} /></mask><mask id="outside"><rect x="-400" y="-400" width="800" height="800" fill="#fff" /><g style={{ mixBlendMode: 'multiply' }}><rect x="-400" y="-400" width="800" height="800" fill="#fff" /></g><circle cx="-38" r="74" fill="#000" /><circle cx="38" r="74" fill="#000" /></mask></defs><rect x="-400" y="-400" width="800" height="800" fill="#040505" mask="url(#outside)" /><g stroke="#0b0d0c" strokeWidth=".35" opacity=".7"><path d="M-6 0H6M0 -4V4" />{[-24, -16, -8, 8, 16, 24].map((x) => <path key={x} d={`M${x} -1.5V1.5`} />)}</g></svg>;

export function Hud() {
  const def = useMission(), s = useSettings(), armed = useCombat((c) => c.weapon !== null), scoped = useCombat((c) => c.scoped), side = { opacity: s.hudOpacity, transform: `scale(${s.hudScale})` }, p = usePlayer(), g = useGame(), showFps = s.showFps, c = getCharacter(g.characterId), o = def.objectives[g.objectiveIndex], talking = g.overlay === 'dialogue', quiet = g.overlay !== null && !talking;
  return (
    <div className={`pointer-events-none absolute inset-0 overflow-clip transition-opacity duration-300 ${quiet ? 'opacity-0' : ''}`} data-testid="hud">
      {p.glasses && <Glasses />}
      <CombatHud />
      {/* a scene that leads the view has the picture to itself */}
      <div className={`transition-opacity duration-500 ${g.scene?.guided ? 'opacity-0' : ''}`}>
      <Compass />
      <div className={`hud-shade text-lift absolute left-7 top-6 max-w-[21rem] origin-top-left ${scoped ? 'invisible' : ''}`} style={side}><div className="text-sm text-bone/80">{def.title}</div>{g.replaying && <div data-testid="replaying" className="text-sm text-brass">Replay, not part of your campaign</div>}
        <div data-testid="objective" className="mt-1 border-l-2 border-brass pl-3"><div className="font-display text-[1.55rem] font-medium leading-tight">{g.finished ? 'Mission complete' : o.title}{!g.finished && g.objectiveCount && <span className="text-brass"> {g.objectiveCount[0]}/{g.objectiveCount[1]}</span>}</div><div className="mt-1 text-[.95rem] leading-snug text-bone/85">{g.finished ? 'The valley is open. Explore freely.' : g.hint || o.hint}</div></div>{!talking && <Optional />}</div>
      <div className="hud-shade text-lift absolute right-7 top-6 text-right"><div data-testid="location" className="font-display text-2xl font-medium leading-tight">{p.location}</div><div className="text-sm tabular-nums text-bone/80">Elevation {Math.round(3180 + p.y)} m</div>{showFps && <div className="text-sm tabular-nums text-bone/80">{p.fps} fps</div>}</div>
      <div className="absolute right-7 top-28 flex w-80 flex-col gap-2.5" aria-live="polite">{g.toasts.map((t) => <div key={t.id} className={`enter border-r-2 bg-gradient-to-l from-ink/85 to-ink/0 py-2 pr-4 text-right ${t.kind === 'info' ? 'border-bone/50' : 'border-brass'}`}><div className="text-sm text-ash">{t.title}</div><div className={t.text.length > 90 ? 'text-[.9rem] leading-snug' : 'font-display text-xl font-medium leading-tight'}>{t.text}</div></div>)}</div>
      <div className={`hud-shade absolute bottom-7 left-7 origin-bottom-left ${talking ? 'invisible' : ''}`} style={side}>{s.squadPanel && <SquadPanel />}<div className="text-lift mb-2 font-display text-2xl font-medium leading-none">{c.shortRank} {c.name}</div><Bar label="Health" value={p.health} low={p.health < 35} /><div className="h-1.5" /><Bar label="Stamina" value={p.stamina} low={p.stamina < 18} /></div>
      <div className={`hud-shade text-lift absolute bottom-7 right-7 origin-bottom-right text-right ${talking ? 'invisible' : ''}`} style={side}><WeaponPanel />{p.torch && <div data-testid="torch" className="mb-2 flex items-center justify-end gap-2.5 text-brass"><Key>{keyName(s.bindings.torch)}</Key><span>Torch on</span></div>}<div className="flex items-center justify-end gap-2.5"><Key>{keyName(s.bindings.map)}</Key><span>Map</span></div>{p.state === 'crouch' && <div className="mt-2 text-brass">Crouched</div>}</div>
      </div>
      {!g.overlay && !armed && !g.scene?.guided && <i className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-bone/80 shadow-[0_0_3px_#000]" />}
      {p.prompt && !g.overlay && <div data-testid="prompt" className="text-lift enter absolute left-1/2 top-[64%] flex -translate-x-1/2 items-center gap-3 whitespace-nowrap font-display text-2xl"><Key>{keyName(s.bindings.interact)}</Key><span>{p.prompt.verb} <b className="font-semibold">{p.prompt.label}</b></span></div>}
      {p.mouseFree && !g.overlay && <div className="text-lift absolute bottom-24 left-1/2 -translate-x-1/2 text-bone/90">Click the game to look around with the mouse</div>}
    </div>
  );
}
