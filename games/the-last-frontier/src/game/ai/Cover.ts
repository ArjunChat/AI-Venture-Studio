import type { Ballistics } from '../combat/Ballistics';
import type { Vec3 } from '../combat/events';
import type { NavGrid, Point } from './NavGrid';

export interface CoverSpot extends Point { /** Standing up here gives a view of the threat. */ peek: boolean }
/** Looks around for a place where a crouching person is hidden from a threat. Uses only real scenery. */
export function findCover(nav: NavGrid, shots: Ballistics, ground: (x: number, z: number, near: number) => number, me: Vec3, threat: Vec3, o: { reach?: number; keepOff?: number; taken?: readonly Point[] } = {}): CoverSpot | null {
  const reach = o.reach ?? 15, keep = o.keepOff ?? 6; let best: CoverSpot | null = null, score = Infinity; const eye = { x: threat.x, y: threat.y + 1.5, z: threat.z };
  for (const r of [0, 2, 4, 6.5, 9.5, 13]) { if (r > reach) break; const n = r === 0 ? 1 : 14; for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r, x = me.x + Math.cos(a) * r, z = me.z + Math.sin(a) * r, d = Math.hypot(x - threat.x, z - threat.z); if (d < keep || !nav.walkable(x, z)) continue;
    if (o.taken?.some((t) => Math.hypot(t.x - x, t.z - z) < 1.6)) continue; const s = r + Math.max(0, d - Math.hypot(me.x - threat.x, me.z - threat.z)) * 0.25; if (s >= score) continue;
    const y = Math.abs(me.y - ground(x, z, me.y)) < 3 ? ground(x, z, me.y) : me.y;
    if (shots.clear(eye, { x, y: y + 0.55, z }) || shots.clear(eye, { x, y: y + 0.95, z })) continue;
    const peek = shots.clear(eye, { x, y: y + 1.6, z }), total = s + (peek ? 0 : 4); if (total < score) { score = total; best = { x, z, peek }; }
  } }
  return best;
}
