import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { HEAD } from '../../src/game/camera/HeadMotion';
import { PlayerCamera } from '../../src/game/camera/PlayerCamera';
import { DT, makeSim, run } from './helpers';

const lens = () => new THREE.PerspectiveCamera(70, 1.6);
describe('the first-person camera', () => {
  // Places the player in open ground, then walks them hard against whatever is next to them.
  it.each([['perimeter wall', 7.5, 90, Math.PI], ['wall corner', 30, 90, Math.PI], ['command block', -23, 74, 0], ['bunker interior', 112.5, -106, 0.5], ['settlement', -44, -36, 1.2]] as const)('never ends up in or behind a wall: %s', async (_n, x, z, yaw) => {
    const s = await makeSim(), p = s.player, view = new PlayerCamera(lens(), s.physics), bad: string[] = [];
    p.teleport(x, z); p.yaw = yaw; run(s, 3, { z: -1 });
    for (const crouch of [false, true]) { run(s, 0.6, { crouch }); for (let i = 0; i < 24; i++) {
      p.yaw = (i / 24) * Math.PI * 2; p.pitch = i % 3 ? -0.05 : 1.2; for (let n = 0; n < 10; n++) view.update(p, 1, 1 / 60, 70, 1);
      const from = new THREE.Vector3(p.pos.x, p.pos.y + p.height / 2, p.pos.z), d = view.camera.position.clone().sub(from), len = d.length(); d.normalize();
      // the lens and everything as near to it as the near plane must be on the player's side
      if (s.physics.reach(from, d, len + 0.06, p.collider) < len + 0.059) bad.push(`at ${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)} yaw ${p.yaw.toFixed(2)}`);
    } }
    s.dispose(); expect(bad).toEqual([]);
  });
  it('looks exactly where the player looks, from the eyes, whatever the legs do', async () => {
    const s = await makeSim(), p = s.player, view = new PlayerCamera(lens(), s.physics), dir = new THREE.Vector3(); p.teleport(4, 130); run(s, 0.3); let off = 0, away = 0;
    for (const intent of [{ z: -1 }, { z: -1, sprint: true }, { x: 1, z: 0 }, { z: -1, crouch: true }]) run(s, 1.5, intent, () => {
      p.yaw += 0.01; p.pitch = Math.sin(p.yaw * 3) * 0.6; view.update(p, 1, DT, 75, 1); view.camera.getWorldDirection(dir);
      off = Math.max(off, dir.angleTo(new THREE.Vector3(-Math.sin(p.viewYaw) * Math.cos(p.viewPitch), Math.sin(p.viewPitch), -Math.cos(p.viewYaw) * Math.cos(p.viewPitch))));
      away = Math.max(away, Math.hypot(view.camera.position.x - p.pos.x, view.camera.position.z - p.pos.z));
    });
    expect(off).toBeLessThan(1e-4); expect(away).toBeLessThan(0.3); s.dispose();
  });
  it('keeps the head steady: small steps, a short dip on landing, nothing at all with sway off', async () => {
    const s = await makeSim(), p = s.player, view = new PlayerCamera(lens(), s.physics); p.teleport(4, 130); run(s, 0.3);
    const range = (sway: number) => { let lo = 9, hi = -9; run(s, 3, { z: -1, sprint: true }, () => { view.update(p, 1, DT, 75, sway); const h = view.head.y; lo = Math.min(lo, h); hi = Math.max(hi, h); }); return hi - lo; };
    range(1); const run1 = range(1); expect(run1).toBeGreaterThan(0.02); expect(run1).toBeLessThan(HEAD.up * 2 + 0.012); range(0); expect(range(0)).toBe(0);
    view.landed = 6; let dip = 0; for (let i = 0; i < 90; i++) { view.update(p, 1, DT, 75, 1); dip = Math.min(dip, view.head.dipped); } expect(dip).toBeLessThan(-0.02); expect(dip).toBeGreaterThanOrEqual(-HEAD.dip); expect(Math.abs(view.head.dipped)).toBeLessThan(0.004); s.dispose();
  });
  it('leans towards a face without passing it, and comes back', async () => {
    const s = await makeSim(), p = s.player, view = new PlayerCamera(lens(), s.physics); p.teleport(4, 130); run(s, 0.3); const at = new THREE.Vector3(p.pos.x, p.pos.y + 1.65, p.pos.z - 2);
    const tick = (n: number) => { for (let i = 0; i < n; i++) view.update(p, 1, DT, 75, 1); }; tick(60); const before = view.camera.position.distanceTo(at);
    view.framing = { at, fov: 42, lean: 0.35, near: 0.85 }; tick(200); expect(before - view.camera.position.distanceTo(at)).toBeCloseTo(0.35, 1); expect(view.camera.fov).toBeCloseTo(42, 0); expect(Math.hypot(view.camera.position.x - p.pos.x, view.camera.position.z - p.pos.z)).toBeLessThan(0.5);
    view.framing = null; tick(300); expect(view.camera.position.distanceTo(at)).toBeCloseTo(before, 1); expect(view.camera.fov).toBeCloseTo(75, 0); s.dispose();
  });
});
