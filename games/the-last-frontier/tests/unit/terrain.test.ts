import { describe, expect, it } from 'vitest';
import { getTerrain } from '../../src/game/world/terrainData';
import { LOCATIONS, PADS } from '../../src/data/world/layout';

describe('terrain', () => {
  const t = getTerrain();
  it('contains only finite heights with real relief', () => {
    let min = Infinity, max = -Infinity;
    for (const h of t.heights) { expect(Number.isFinite(h)).toBe(true); min = Math.min(min, h); max = Math.max(max, h); }
    expect(max - min).toBeGreaterThan(60);
  });
  it('levels building pads', () => {
    for (const p of PADS.filter((q) => q.blend === 1)) {
      const y = t.heightAt(p.x, p.z);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) expect(Math.abs(t.heightAt(p.x + sx * p.hx * 0.9, p.z + sz * p.hz * 0.9) - y)).toBeLessThan(0.25);
    }
  });
  it('keeps every road walkable', () => {
    for (const r of t.roads) for (let i = 1; i < r.pts.length; i++) {
      const d = Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]);
      const grade = Math.abs(t.heightAt(...r.pts[i]) - t.heightAt(...r.pts[i - 1])) / d;
      expect(grade, `${r.id} @ ${r.pts[i]}`).toBeLessThan(0.62);
    }
  });
  it('connects every discoverable location to a road', () => {
    for (const l of LOCATIONS.filter((q) => q.discoverable)) expect(t.roadDistance(l.x, l.z), l.id).toBeLessThan(l.radius + 4);
  });
});
