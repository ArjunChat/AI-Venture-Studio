import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KUHASA } from '../../src/data/levels/kuhasa';
import { FLOORS, STREAM } from '../../src/data/world/kuhasaPlan';
import { NavGrid } from '../../src/game/ai/NavGrid';
import { between, DAYLIGHT } from '../../src/game/world/atmosphere';
import { forgetLevel, levelOf } from '../../src/game/world/Level';

const L = levelOf(KUHASA), T = L.terrain, nav = new NavGrid(T, L.layout.colliders);
const long = (p: { x: number; z: number }[], x: number, z: number) => p.reduce((s, q) => { const d = s + Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; return d; }, 0);
const walk = (ax: number, az: number, bx: number, bz: number) => { const p = nav.path(ax, az, bx, bz), e = p?.[p.length - 1]; return p && e && Math.hypot(e.x - bx, e.z - bz) < 4.5 ? long(p, ax, az) : Infinity; };

describe('Kuhasa Meadow', () => {
  it('is the same every time it is built', () => {
    forgetLevel(KUHASA); const again = levelOf(KUHASA); expect(again.terrain.heights).toEqual(T.heights); expect(again.layout.colliders).toEqual(L.layout.colliders); expect(again.layout.rocks).toEqual(L.layout.rocks);
  });
  it('can be walked from the road head to every place on the map', () => { const { x, z } = KUHASA.spawn; for (const l of KUHASA.locations) if (l.id !== 'bridge') expect(walk(x, z, l.x, l.z), l.name).toBeLessThan(560); });
  it('is cut in two by the ravine: three fords, and no way over the bridge', () => {
    for (const x of [-128, -86, 56]) expect(walk(x, STREAM(x) + 26, x, STREAM(x) - 26), `ford at ${x}`).toBeLessThan(110); expect(walk(-12, STREAM(-12) + 17, -12, STREAM(-12) - 17)).toBeGreaterThan(120);
    for (const x of [-60, -30, 0, 25]) expect(T.heightAt(x, STREAM(x) + 18) - T.heightAt(x, STREAM(x)), `depth at ${x}`).toBeGreaterThan(6);
  });
  it('has rooms with a way in at the front and at the back', () => {
    expect(walk(-23.5, -98, -23.5, -103)).toBeLessThan(9); expect(walk(-23.6, -110.5, -23.5, -105)).toBeLessThan(10); expect(walk(-23.5, -103.5, -20.4, -103.4)).toBeLessThan(9); expect(walk(99.5, 7, 104.4, 6.4)).toBeLessThan(9);
  });
  it('puts things on floors, not through them', () => { for (const p of L.layout.props) { const f = FLOORS.find((r) => Math.abs(p.x - r.x) < r.hx && Math.abs(p.z - r.z) < r.hz); expect(p.gy).toBeGreaterThanOrEqual(T.heightAt(p.x, p.z) + (f?.up ?? 0) - 0.01); expect(existsSync(`public/assets/models/${p.model}.glb`), p.model).toBe(true); } });
  it('climbs from the road to the houses', () => { expect(T.heightAt(-30, -100) - T.heightAt(KUHASA.spawn.x, KUHASA.spawn.z)).toBeGreaterThan(18); expect(T.heightAt(-120, -58)).toBeGreaterThan(T.heightAt(-30, -100)); });
  it('has light that moves from one hour to the other', () => {
    const { from, to } = KUHASA.light!, mid = between(from, to!, 0.5); expect(between(from, to!, 0)).toBe(from); expect(between(from, to!, 1)).toBe(to); expect(mid.sun.power).toBeCloseTo((from.sun.power + to!.sun.power) / 2); expect(mid.sky.stars).toBeLessThan(from.sky.stars); expect(DAYLIGHT.sun.dir).toEqual([-0.76, 0.44, 0.5]);
  });
});
