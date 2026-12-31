import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SEEDHI } from '../../src/data/levels/seedhi';
import { FL, FLOORS, LAKE, on, TUNNELS } from '../../src/data/world/seedhiPlan';
import { NavGrid } from '../../src/game/ai/NavGrid';
import { forgetLevel, levelOf } from '../../src/game/world/Level';

const L = levelOf(SEEDHI), T = L.terrain, nav = new NavGrid(T, L.layout.colliders);
const long = (p: { x: number; z: number }[], x: number, z: number) => p.reduce((s, q) => { const d = s + Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; return d; }, 0);
const walk = (ax: number, az: number, bx: number, bz: number) => { const p = nav.path(ax, az, bx, bz), e = p?.[p.length - 1]; return p && e && Math.hypot(e.x - bx, e.z - bz) < 4.5 ? long(p, ax, az) : Infinity; };
const enter = (id: Parameters<typeof on>[0], door: number, x: number, z: number, D: number) => { const a = on(id, door, D / 2 + 1.8), b = on(id, x, z); return walk(a.x, a.z, b.x, b.z); };

describe('Thandi Seedhi', () => {
  it('is the same every time it is built', () => { forgetLevel(SEEDHI); const again = levelOf(SEEDHI); expect(again.terrain.heights).toEqual(T.heights); expect(again.layout.colliders).toEqual(L.layout.colliders); });
  it('has three ways up, and each of them arrives', () => {
    const { x, z } = SEEDHI.spawn; expect(walk(x, z, 36, -44), 'the road').toBeLessThan(330); expect(walk(x, z, -73, 62), 'to the foot of the stair').toBeLessThan(200); expect(walk(-75, 50, -14, -92), 'up the stair').toBeLessThan(260); expect(walk(-27, -121, -6, -108), 'out of the gauge gallery').toBeLessThan(45);
    expect(walk(-73, 62, -75, 50), 'the wall of ice is climbed, not walked').toBeGreaterThan(40);
  });
  it('has a way round the chain and a hole in the fence', () => { expect(walk(62, 92, 34, -12), 'by the shelf').toBeLessThan(170); expect(walk(56.5, -34, 56.5, -44), 'through the gap').toBeLessThan(16); });
  it('has rooms one can go into', () => {
    expect(enter('shed', 0.6, 0.6, 0.6, 8), 'shed').toBeLessThan(9); expect(enter('core', -0.6, 0, 0, 6.2), 'core shed').toBeLessThan(9); expect(enter('bunk', 1.8, 1.8, 0, 6), 'bunk hut').toBeLessThan(9); expect(enter('mess', -1.6, -1.6, 0.6, 6), 'mess').toBeLessThan(9); expect(enter('office', -1, -1, 0, 5.8), 'office').toBeLessThan(9); expect(enter('relay', 0.4, 0.2, 0.2, 5.2), 'relay hut').toBeLessThan(9);
  });
  it('goes into the hill at the mouth', () => { expect(walk(26, -109, 26, -143), 'to the plug').toBeLessThan(45); expect(walk(26, -120, 33, -131), 'to the load').toBeLessThan(26); for (const c of TUNNELS) expect(T.heightAt((c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2), c.id).toBeCloseTo(FL, 0); expect(T.surface(30, -132) - FL, 'rock above it').toBeGreaterThan(8); });
  it('stands lower than the lake behind it', () => { expect(LAKE.y - FL).toBeGreaterThan(5); const crest = T.heightAt(-66, -95); expect(crest).toBeGreaterThan(LAKE.y + 1); expect(walk(-66, -88, LAKE.x + 20, LAKE.z), 'nobody walks into it').toBe(Infinity); for (let z = -100; z >= -170; z -= 10) expect(T.heightAt(LAKE.x, z), `bed at ${z}`).toBeLessThan(LAKE.y); });
  it('puts things on floors, not through them', () => { for (const p of L.layout.props) { const f = FLOORS.find((r) => Math.abs(p.x - r.x) < r.hx && Math.abs(p.z - r.z) < r.hz); expect(p.gy, p.model).toBeGreaterThanOrEqual(T.heightAt(p.x, p.z) + (f?.up ?? 0) - 0.01); expect(existsSync(`public/assets/models/${p.model}.glb`), p.model).toBe(true); } });
  it('is dark, and it snows', () => { expect(SEEDHI.light!.to!.sun.power).toBeLessThan(SEEDHI.light!.from.sun.power); expect(SEEDHI.dressing.falling?.kind).toBe('snow'); });
});
