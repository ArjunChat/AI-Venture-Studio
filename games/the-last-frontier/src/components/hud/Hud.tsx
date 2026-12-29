import { MISSION_01 } from '../../data/missions/mission01';
import { getCharacter } from '../../game/characters/CharacterData';
import { useGame } from '../../store/gameStore';
import { usePlayer } from '../../store/playerStore';
import { useSettings } from '../../store/settingsStore';
import { Key } from '../ui/controls';

const CARDINAL: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
const wrap = (d: number) => ((d + 540) % 360) - 180;

function Compass() {
  const { yaw, x, z } = usePlayer(), { objectiveIndex, finished } = useGame(), heading = ((-yaw * 180) / Math.PI + 360) % 360, W = 380, PX = W / 110;
  const m = finished ? undefined : MISSION_01.objectives[objectiveIndex].marker, dist = m && Math.hypot(m.x - x, m.z - z), off = m && wrap((Math.atan2(m.x - x, -(m.z - z)) * 180) / Math.PI - heading);
  return (
    <div className="absolute left-1/2 top-5 -translate-x-1/2 text-center" aria-label={`Heading ${Math.round(heading)} degrees`}>
      <svg width={W} height={52} viewBox={`${-W / 2} 0 ${W} 52`} className="max-w-[46vw]" style={{ maskImage: 'linear-gradient(90deg,transparent,#000 22%,#000 78%,transparent)' }}>
        {Array.from({ length: 24 }, (_, i) => i * 15).map((d) => { const o = wrap(d - heading) * PX; return Math.abs(o) < W / 2 && <g key={d} transform={`translate(${o} 0)`}>{CARDINAL[d] ? <text y={16} textAnchor="middle" className="fill-bone font-display text-[17px] font-semibold" style={{ paintOrder: 'stroke', stroke: 'rgb(0 0 0/.55)', strokeWidth: 3 }}>{CARDINAL[d]}</text> : <path d="M0 5v9" stroke="#ece5d5" strokeOpacity=".7" strokeWidth="1.5" />}</g>; })}
        <path d="M0 22l-4 6h8z" fill="#ece5d5" />
        {off !== undefined && <path d="M0 0l5.5 6.5L0 13l-5.5-6.5z" transform={`translate(${Math.max(-W / 2 + 60, Math.min(W / 2 - 60, off * PX))} 32)`} fill="#dca04c" stroke="rgb(0 0 0/.6)" />}
      </svg>
      {dist !== undefined && <div className="text-lift -mt-1 font-display text-lg tabular-nums text-brass">{Math.round(dist)} m</div>}
    </div>
  );
}
const Bar = ({ value, label, low }: { value: number; label: string; low: boolean }) => <div role="meter" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100} className="grid grid-cols-[4.2rem_13rem] items-center gap-3"><span className="text-lift text-sm">{label}</span><div className="h-[7px] bg-ink/60 ring-1 ring-bone/25"><div className={`h-full origin-left ${low ? 'bg-rust' : label === 'Health' ? 'bg-bone' : 'bg-brass'}`} style={{ transform: `scaleX(${value / 100})`, transition: 'transform .15s linear' }} /></div></div>;

export function Hud() {
  const p = usePlayer(), g = useGame(), showFps = useSettings((s) => s.showFps), c = getCharacter(g.characterId), o = MISSION_01.objectives[g.objectiveIndex], talking = g.overlay === 'dialogue', quiet = g.overlay !== null && !talking;
  return (
    <div className={`pointer-events-none absolute inset-0 transition-opacity duration-300 ${quiet ? 'opacity-0' : ''}`} data-testid="hud">
      <Compass />
      <div className="text-lift absolute left-7 top-6 max-w-[21rem]"><div className="text-sm text-bone/80">{MISSION_01.title}</div>
        <div data-testid="objective" className="mt-1 border-l-2 border-brass pl-3"><div className="font-display text-[1.55rem] font-medium leading-tight">{g.finished ? 'Mission complete' : o.title}{!g.finished && g.objectiveCount && <span className="text-brass"> {g.objectiveCount[0]}/{g.objectiveCount[1]}</span>}</div><div className="mt-1 text-[.95rem] leading-snug text-bone/85">{g.finished ? 'The valley is open. Explore freely.' : o.hint}</div></div></div>
      <div className="text-lift absolute right-7 top-6 text-right"><div data-testid="location" className="font-display text-2xl font-medium leading-tight">{p.location}</div><div className="text-sm tabular-nums text-bone/80">Elevation {Math.round(3180 + p.y)} m</div>{showFps && <div className="text-sm tabular-nums text-bone/80">{p.fps} fps</div>}</div>
      <div className="absolute right-7 top-28 flex w-80 flex-col gap-2.5" aria-live="polite">{g.toasts.map((t) => <div key={t.id} className={`enter border-r-2 bg-gradient-to-l from-ink/85 to-ink/0 py-2 pr-4 text-right ${t.kind === 'info' ? 'border-bone/50' : 'border-brass'}`}><div className="text-sm text-ash">{t.title}</div><div className="font-display text-xl font-medium leading-tight">{t.text}</div></div>)}</div>
      <div className={`absolute bottom-7 left-7 ${talking ? 'invisible' : ''}`}><div className="text-lift mb-2 font-display text-2xl font-medium leading-none">{c.shortRank} {c.name}</div><Bar label="Health" value={p.health} low={p.health < 35} /><div className="h-1.5" /><Bar label="Stamina" value={p.stamina} low={p.stamina < 18} /></div>
      <div className={`text-lift absolute bottom-7 right-7 text-right ${talking ? 'invisible' : ''}`}><div data-testid="camera-mode" className="flex items-center justify-end gap-2.5"><Key>V</Key><span>{p.cameraMode === 'fps' ? 'First person' : 'Third person'}</span></div><div className="mt-2 flex items-center justify-end gap-2.5"><Key>M</Key><span>Map</span></div>{p.state === 'crouch' && <div className="mt-2 text-brass">Crouched</div>}</div>
      {p.cameraMode === 'fps' && !g.overlay && <i className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-bone/80 shadow-[0_0_3px_#000]" />}
      {p.prompt && !g.overlay && <div data-testid="prompt" className="text-lift enter absolute left-1/2 top-[64%] flex -translate-x-1/2 items-center gap-3 whitespace-nowrap font-display text-2xl"><Key>E</Key><span>{p.prompt.verb} <b className="font-semibold">{p.prompt.label}</b></span></div>}
      {p.mouseFree && !g.overlay && <div className="text-lift absolute bottom-24 left-1/2 -translate-x-1/2 text-bone/90">Click the game to look around with the mouse</div>}
    </div>
  );
}
