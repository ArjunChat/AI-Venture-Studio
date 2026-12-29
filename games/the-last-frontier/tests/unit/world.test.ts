import { readFileSync, existsSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { describe, expect, it } from 'vitest';
import { WORLD } from '../../src/data/world/layout';
import { INTERACTABLES } from '../../src/data/world/interactables';
import { NPCS } from '../../src/data/world/npcs';
import { QUALITY } from '../../src/game/world/quality';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/store/settingsStore';
import { makeSim } from './helpers';

describe('quality presets', () => {
  const tiers = [QUALITY.low, QUALITY.medium, QUALITY.high, QUALITY.ultra];
  it('never get cheaper as the preset rises', () => {
    for (const k of ['pixelRatio', 'renderScale', 'msaa', 'ao', 'anisotropy', 'shadowMap', 'shadowExtent', 'terrainTexture', 'treeNear', 'outerTrees', 'bushes', 'grass', 'grassRange', 'objectRange', 'particles'] as const)
      for (let i = 1; i < tiers.length; i++) expect(tiers[i][k], `${k} tier ${i}`).toBeGreaterThanOrEqual(tiers[i - 1][k]);
  });
  it('accepts Ultra, keeps Stage 1 settings and repairs nonsense', () => {
    expect(sanitizeSettings({ quality: 'ultra' }).quality).toBe('ultra'); expect(sanitizeSettings({ quality: 'epic' }).quality).toBe(DEFAULT_SETTINGS.quality);
    const old = { quality: 'low', shadows: false, resolution: 0.5, fov: 90 }; expect(sanitizeSettings(old)).toEqual({ ...DEFAULT_SETTINGS, ...old }); expect(sanitizeSettings({ adaptive: 'yes' }).adaptive).toBe(true);
  });
});

describe('set dressing', () => {
  it('uses only props that ship with the game', async () => { const s = await makeSim(); for (const p of s.layout.props) expect(existsSync(`public/assets/models/${p.model}.glb`), p.model).toBe(true); s.dispose(); });
  it('leaves the roads and every place a person must stand clear', async () => {
    const s = await makeSim(), shape = new RAPIER.Capsule(0.45, 0.34), world = s.physics.world, T = s.terrain;
    const hit = (x: number, z: number, up: number) => world.intersectionWithShape({ x, y: T.heightAt(x, z) + up, z }, { x: 0, y: 0, z: 0, w: 1 }, shape);
    // Gate barriers and debris may narrow a road, so ask that some part of its width stays open at every step.
    for (const r of T.roads) for (const [x, z] of r.pts.filter((q) => Math.max(Math.abs(q[0]), Math.abs(q[1])) < WORLD.limit - 2)) { const open = [-1.8, -0.9, 0, 0.9, 1.8].some((o) => !hit(x + o, z, 1.15) || !hit(x, z + o, 1.15)); expect(open, `${r.id} at ${x.toFixed(0)},${z.toFixed(0)}`).toBe(true); }
    for (const p of [...INTERACTABLES, ...NPCS]) { let free = 0; for (let a = 0; a < 16; a++) for (const d of [1.1, 1.6, 2.1]) { const x = p.x + Math.cos((a * Math.PI) / 8) * d, z = p.z + Math.sin((a * Math.PI) / 8) * d; if (!hit(x, z, 1.35)) free++; } expect(free, `${p.id} can be approached`).toBeGreaterThan(5); }
    s.dispose();
  });
  it('keeps world coordinates finite and trees rooted', async () => { const s = await makeSim(); for (const c of s.layout.colliders) for (const v of [...c.half, ...c.pos, ...c.quat]) expect(Number.isFinite(v)).toBe(true); for (const t of s.layout.trees) { expect(Math.abs(t.y - s.terrain.heightAt(t.x, t.z))).toBeLessThan(1.5); expect(t.kind).toBeLessThan(4); } s.dispose(); });
});

describe('vegetation data', () => {
  it('describes every tree kind the world places', () => {
    const d = JSON.parse(readFileSync('public/assets/vegetation/trees.json', 'utf8')); expect(d.kinds).toHaveLength(4); expect(d.plants).toHaveLength(16);
    for (const k of d.kinds) { expect(k.trunk.length).toBeGreaterThan(4); expect(k.branches.length).toBeGreaterThan(20); }
    for (const f of ['branches', 'impostors', 'plants']) for (const e of ['', '_n']) expect(existsSync(`public/assets/vegetation/${f}${e}.webp`), f + e).toBe(true);
  });
});
