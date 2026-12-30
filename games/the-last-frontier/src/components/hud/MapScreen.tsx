import { useEffect, useRef, useState } from 'react';
import { engine } from '../../app/engineRef';
import { useMission } from '../../app/mission';
import { renderMapCanvas, toMap } from '../../game/map/MapManager';
import type { Level } from '../../game/world/Level';
import { clamp } from '../../utils/math';
import { useCombat } from '../../store/combatStore';
import { useGame } from '../../store/gameStore';
import { usePlayer } from '../../store/playerStore';
import { MenuButton } from '../ui/controls';

let drawn: { of: Level; chart: HTMLCanvasElement } | null = null; // a level never changes, so its chart is drawn once
const chartOf = (of: Level) => (drawn?.of === of ? drawn : (drawn = { of, chart: renderMapCanvas(of) })).chart;
export function MapScreen() {
  const def = useMission(), level = engine().session!.sim.level, span = level.def.world.size, p = usePlayer(), g = useGame(), combat = useCombat(), host = useRef<HTMLDivElement>(null), holder = useRef<HTMLDivElement>(null), drag = useRef(false);
  const [box, setBox] = useState({ w: 1, h: 1 }), [view, setView] = useState(() => ({ x: p.x, z: p.z, zoom: 1.5 }));
  useEffect(() => { const chart = chartOf(level); chart.className = 'h-full w-full'; holder.current!.append(chart); const el = host.current!, ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el);
    const wheel = (e: WheelEvent) => { e.preventDefault(); setView((v) => ({ ...v, zoom: clamp(v.zoom * Math.exp(-e.deltaY * 0.0012), 1, 6) })); }; el.addEventListener('wheel', wheel, { passive: false }); return () => { ro.disconnect(); el.removeEventListener('wheel', wheel); }; }, [level]);
  const size = Math.max(box.w, box.h) * view.zoom, half = span / 2, mx = half - (box.w / size) * half, mz = half - (box.h / size) * half, cx = clamp(view.x, -mx, mx), cz = clamp(view.z, -mz, mz);
  const [u, v] = toMap(cx, cz, span), left = box.w / 2 - u * size, top = box.h / 2 - v * size, at = (x: number, z: number) => { const [a, b] = toMap(x, z, span); return { left: a * size, top: b * size }; };
  const pan = (dx: number, dy: number) => setView((s) => ({ ...s, x: clamp(cx - (dx / size) * span, -half, half), z: clamp(cz - (dy / size) * span, -half, half) }));
  const o = def.objectives[g.objectiveIndex], goal = o.goal, open = !g.finished, survey = open && goal.type === 'discover' ? goal.anyOf.filter((l) => !g.discovered.includes(l)) : [];
  const zoom = (k: number) => setView((s) => ({ ...s, zoom: clamp(s.zoom * k, 1, 6) }));
  const bar = [25, 50, 100].find((m) => (m / span) * size > 80) ?? 100;
  return (
    <section role="dialog" aria-label="Map" className="fade absolute inset-0 z-10 grid grid-rows-[minmax(0,1fr)_minmax(0,42%)] bg-ink md:grid-cols-[minmax(0,1fr)_19rem] md:grid-rows-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_21rem]">
      <div ref={host} data-testid="map" className="relative cursor-grab min-h-0 overflow-hidden active:cursor-grabbing" onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); }} onPointerUp={() => { drag.current = false; }} onPointerMove={(e) => drag.current && pan(e.movementX, e.movementY)}>
        <div className="absolute" style={{ width: size, height: size, left, top }}><div ref={holder} className="absolute inset-0" />
          {level.sites.map((l) => { const known = g.discovered.includes(l.id), wanted = survey.includes(l.id); return <div key={l.id} className="text-lift absolute -translate-x-1/2 -translate-y-1/2 text-center" style={at(l.x, l.z)}><i className={`mx-auto block h-3 w-3 rotate-45 border-2 ${wanted ? 'border-brass bg-brass' : known ? 'border-bone bg-ink' : 'border-bone/60'}`} /><span className={`mt-1.5 block whitespace-nowrap font-display text-lg font-semibold leading-none ${known || wanted ? 'text-bone' : 'text-bone/65'}`}>{known || wanted || l.id === 'fob' ? l.name : 'Unsurveyed'}</span></div>; })}
          {open && o.marker && <div data-testid="map-objective" className="absolute -translate-x-1/2 -translate-y-1/2" style={at(o.marker.x, o.marker.z)}><i className="block h-9 w-9 animate-pulse rounded-full border-[3px] border-brass" /></div>}
          {combat.optional.map((q) => q.marker && <div key={q.id} data-testid={`map-${q.id}`} className="text-lift absolute -translate-x-1/2 -translate-y-1/2 text-center" style={at(q.marker.x, q.marker.z)}><i className="mx-auto block h-6 w-6 rounded-full border-2 border-dashed border-bone" /></div>)}
          {combat.contacts.map((c) => <i key={c.id} className={`absolute block h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-ink ${c.state === 'hostile' ? 'bg-rust' : 'bg-brass'}`} style={at(c.x, c.z)} />)}
          <svg data-testid="map-player" viewBox="-12 -12 24 24" className="absolute h-8 w-8 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_4px_#000]" style={at(p.x, p.z)}><path d="M0-9 7 8 0 4-7 8z" transform={`rotate(${(-p.yaw * 180) / Math.PI})`} fill="#fff" stroke="#0b0e0f" strokeWidth="1.5" /></svg>
        </div>
        <div className="absolute bottom-6 right-6 flex border border-bone/40 bg-ink/85 font-display text-xl" onPointerDown={(e) => e.stopPropagation()}>{([['Zoom out', '\u2212', () => zoom(1 / 1.4)], ['Zoom in', '+', () => zoom(1.4)], ['Find me', 'Find me', () => setView({ x: p.x, z: p.z, zoom: 2.6 })]] as const).map(([name, face, f]) => <button key={name} aria-label={name} onClick={f} className="min-w-11 px-3.5 py-2 hover:bg-bone/15">{face}</button>)}</div>
        <div className="text-lift pointer-events-none absolute bottom-6 left-6"><div className="mb-1 font-display">{bar} m</div><div className="h-1.5 border border-t-0 border-bone" style={{ width: (bar / span) * size }} /></div><div className="text-lift pointer-events-none absolute left-6 top-5 font-display text-2xl font-semibold">N<svg width="14" height="20" viewBox="0 0 14 20" className="ml-1 inline"><path d="M7 0l6 19-6-4-6 4z" fill="#ece5d5" /></svg></div>
      </div>
      <aside className="scroller min-h-0 overflow-auto border-l border-bone/12 p-7"><h2 className="font-display text-5xl font-semibold leading-none">{level.def.name}</h2><p className="mt-2 text-ash">Drag to pan, scroll to zoom.</p>
        <h3 className="mt-7 font-display text-2xl font-medium">{open ? o.title : 'Mission complete'}</h3>{open && <p className="mt-1 text-ash">{g.hint || o.hint}</p>}
        {combat.optional.map((q) => <div key={q.id} className="mt-5"><h3 className="font-display text-xl font-medium">Optional: {q.title}</h3><p className="mt-1 text-ash">{q.hint}</p></div>)}
        <h3 className="mt-7 font-display text-2xl font-medium">Locations</h3><ul className="mt-2 space-y-2.5">{level.sites.map((l) => { const k = g.discovered.includes(l.id); return <li key={l.id}><button className="w-full text-left hover:text-brass" onClick={() => setView({ x: l.x, z: l.z, zoom: 2.6 })}><span className={k ? '' : 'text-ash'}>{l.name}</span><span className="block text-sm text-ash">{k ? l.description : 'Not yet visited'}</span></button></li>; })}</ul>
        <div className="mt-6"><MenuButton back onClick={() => engine().resume()} note="or press M">Close map</MenuButton></div></aside>
    </section>
  );
}
