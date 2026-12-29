import { afterEach, describe, expect, it } from 'vitest';
import { WORLD } from '../../src/data/world/layout';
import type { Simulation } from '../../src/game/core/Simulation';
import { mulberry32 } from '../../src/utils/math';
import { makeSim, run } from './helpers';

let s: Simulation;
afterEach(() => s?.dispose());

describe('player controller', () => {
  it('rests on the ground, accelerates, reaches walking speed and stops', async () => {
    s = await makeSim(); run(s, 0.5);
    expect(s.player.grounded).toBe(true);
    const z = s.player.pos.z; run(s, 0.05, { z: -1 }); expect(s.player.move.horizontalSpeed).toBeLessThan(2.5);
    run(s, 1.5, { z: -1 }); expect(s.player.move.horizontalSpeed).toBeGreaterThan(2.7); expect(z - s.player.pos.z).toBeGreaterThan(3);
    run(s, 1); expect(s.player.move.horizontalSpeed).toBeLessThan(0.05); expect(s.player.state).toBe('idle');
  });
  it('moves right with D and left with A relative to facing', async () => {
    s = await makeSim(); s.player.yaw = 0; const x = s.player.pos.x;
    run(s, 1, { x: 1 }); expect(s.player.pos.x).toBeGreaterThan(x + 1.5); run(s, 2, { x: -1 }); expect(s.player.pos.x).toBeLessThan(x);
  });
  it('sprints faster and spends stamina until exhausted', async () => {
    s = await makeSim(); run(s, 2, { z: -1, sprint: true });
    expect(s.player.move.horizontalSpeed).toBeGreaterThan(5); expect(s.player.move.stamina).toBeLessThan(85);
    s.player.move.stamina = 0.05; run(s, 0.6, { z: -1, sprint: true }); expect(s.player.move.sprinting).toBe(false);
  });
  it('jumps about a metre and lands', async () => {
    s = await makeSim(); run(s, 0.4); const y = s.player.pos.y; let peak = y, air = false;
    run(s, 1 / 60, { jump: true }); run(s, 1.2, {}, () => { peak = Math.max(peak, s.player.pos.y); air ||= !s.player.grounded; });
    expect(air).toBe(true); expect(peak - y).toBeGreaterThan(0.7); expect(peak - y).toBeLessThan(1.5); expect(s.player.grounded).toBe(true); expect(Math.abs(s.player.pos.y - y)).toBeLessThan(0.1);
  });
  it('crouches lower and slower, and stands up again', async () => {
    s = await makeSim(); run(s, 1, { z: -1, crouch: true }); expect(s.player.crouched).toBe(true); expect(s.player.move.horizontalSpeed).toBeLessThan(1.7); expect(s.player.eye).toBeLessThan(1.15);
    run(s, 0.8); expect(s.player.crouched).toBe(false); expect(s.player.eye).toBeGreaterThan(1.6);
  });
  it('is stopped by building walls', async () => {
    s = await makeSim(); s.player.teleport(-20, 72); s.player.yaw = 0; // south of the command block, walking north into it
    run(s, 5, { z: -1, sprint: true }); expect(s.player.pos.z).toBeGreaterThan(66.5);
  });
  it('is stopped by the perimeter and by the world boundary', async () => {
    s = await makeSim(); s.player.teleport(-20, 100); s.player.yaw = 0; run(s, 4, { z: -1, sprint: true }); expect(s.player.pos.z).toBeGreaterThan(94.5);
    s.player.teleport(8, 184); s.player.yaw = Math.PI; run(s, 4, { z: -1, sprint: true }); expect(s.player.pos.z).toBeLessThan(WORLD.limit);
  });
  it('never falls through the terrain on a long random run', async () => {
    s = await makeSim(); const r = mulberry32(7);
    for (let i = 0; i < 24; i++) {
      s.player.teleport((r() * 2 - 1) * 170, (r() * 2 - 1) * 170); s.player.yaw = r() * 6.28;
      run(s, 3, { z: -1, sprint: true, jump: i % 3 === 0 }, () => expect(s.player.pos.y).toBeGreaterThan(s.terrain.heightAt(s.player.pos.x, s.player.pos.z) - 0.35));
    }
  });
});
