import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEVGARH } from '../../src/data/levels/devgarh';
import { FLOORS, on, RIVER, WATER, YARD } from '../../src/data/world/devgarhPlan';
import { NavGrid } from '../../src/game/ai/NavGrid';
import { between } from '../../src/game/world/atmosphere';
import { forgetLevel, levelOf } from '../../src/game/world/Level';

const L = levelOf(DEVGARH), T = L.terrain, nav = new NavGrid(T, L.layout.colliders);
const long = (p: { x: number; z: number }[], x: number, z: number) => p.reduce((s, q) => { const d = s + Math.hypot(q.x - x, q.z - z); x = q.x; z = q.z; return d; }, 0);
const walk = (ax: number, az: number, bx: number, bz: number) => { const p = nav.path(ax, az, bx, bz), e = p?.[p.length - 1]; return p && e && Math.hypot(e.x - bx, e.z - bz) < 4.5 ? long(p, ax, az) : Infinity; };
const enter = (id: Parameters<typeof on>[0], door: number, x: number, z: number, D: number) => { const a = on(id, door, D / 2 + 1.8), b = on(id, x, z); return walk(a.x, a.z, b.x, b.z); };

describe('Devgarh', () => {
  it('is the same every time it is built', () => { forgetLevel(DEVGARH); const again = levelOf(DEVGARH); expect(again.terrain.heights).toEqual(T.heights); expect(again.layout.colliders).toEqual(L.layout.colliders); });
  it('can be walked from the bus stand to every place on the map', () => { const { x, z } = DEVGARH.spawn; for (const l of DEVGARH.locations) expect(walk(x, z, l.x, l.z), l.name).toBeLessThan(420); });
  it('has rooms one can go into', () => {
    expect(enter('school', -5.6, -5.6, -1, 6.8), 'kitchen').toBeLessThan(9); expect(enter('school', 2.6, 1, 0, 6.8), 'hall').toBeLessThan(9); expect(enter('shop', 1.7, 1.2, 0.6, 5.8), 'shop').toBeLessThan(9); expect(enter('clinic', -1.2, -1.4, 0.4, 6.2), 'clinic').toBeLessThan(9);
    expect(enter('block', 0.4, -0.4, 0.6, 6.6), 'block office').toBeLessThan(9); expect(enter('office', 1.2, 0, 0, 5.6), 'works office').toBeLessThan(9); expect(enter('cold', 0.6, 0, 0.4, 4.8), 'cold store').toBeLessThan(9);
  });
  it('keeps everybody out of the river', () => { for (let z = -180; z <= 180; z += 12) { expect(T.heightAt(RIVER(z), z), `bed at ${z}`).toBeLessThan(WATER(z)); expect(walk(RIVER(z) - 20, z, RIVER(z), z), `into the water at ${z}`).toBe(Infinity); } });
  it('has two ways into the yard, and one of them is behind the coal', () => { const c = [30, 128] as const; expect(walk(29.5, 98, ...c)).toBeLessThan(45); expect(walk(11, YARD.gap, ...c)).toBeLessThan(40); });
  it('has a way round the lorry in the cut, and it is a long one', () => { expect(walk(9, -132, -44, -78), 'by the terraces').toBeLessThan(190); expect(walk(9, -132, 22, -88), 'by the road').toBeLessThan(75); });
  it('puts things on floors, not through them', () => { for (const p of L.layout.props) { const f = FLOORS.find((r) => Math.abs(p.x - r.x) < r.hx && Math.abs(p.z - r.z) < r.hz); expect(p.gy, p.model).toBeGreaterThanOrEqual(T.heightAt(p.x, p.z) + (f?.up ?? 0) - 0.01); expect(existsSync(`public/assets/models/${p.model}.glb`), p.model).toBe(true); } });
  it('lies low by the river and high at the threshing floors', () => { expect(T.heightAt(-112, -62) - T.heightAt(0, -46)).toBeGreaterThan(14); expect(T.heightAt(8, -107) - T.heightAt(23, -107)).toBeGreaterThan(4); });
  it('goes from a grey day to a wet night', () => { const { from, to } = DEVGARH.light!, mid = between(from, to!, 0.5); expect(mid.sun.power).toBeLessThan(from.sun.power); expect(to!.sky.stars).toBe(0); expect(DEVGARH.light!.dusk).toBe(true); expect(DEVGARH.dressing.falling?.kind).toBe('rain'); });
});
