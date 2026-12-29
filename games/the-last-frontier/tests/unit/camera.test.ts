import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CameraController } from '../../src/game/camera/CameraController';
import { makeSim, run } from './helpers';

describe('third-person camera', () => {
  // Places the player in open ground, then walks them hard against whatever is next to them.
  it.each([['perimeter wall', 7.5, 90, Math.PI], ['wall corner', 30, 90, Math.PI], ['command block', -23, 74, 0], ['bunker interior', 112.5, -106, 0.5], ['settlement', -44, -36, 1.2]] as const)('never ends up behind a wall: %s', async (_n, x, z, yaw) => {
    const s = await makeSim(), p = s.player, cams = new CameraController(new THREE.PerspectiveCamera(), s.physics), bad: string[] = [];
    p.teleport(x, z); p.yaw = yaw; run(s, 3, { z: -1 });
    for (let i = 0; i < 24; i++) {
      p.yaw = (i / 24) * Math.PI * 2; p.pitch = -0.05; for (let n = 0; n < 60; n++) cams.update(p, 1, 1 / 60, 70, 0);
      // The lens may look past a narrow thing (a person, a shelf edge) over the shoulder, but head or shoulder must see it.
      const head = new THREE.Vector3(p.pos.x, p.pos.y + 1.6, p.pos.z), right = new THREE.Vector3(Math.cos(p.yaw), 0, -Math.sin(p.yaw)), room = s.physics.reach(head, right, 0.5, p.collider);
      const seen = [0, 0.25, 0.5].some((o) => { if (o > room) return false; const from = head.clone().addScaledVector(right, o), d = cams.camera.position.clone().sub(from), len = d.length(); return s.physics.reach(from, d.normalize(), len, p.collider) >= len - 0.02; });
      if (!seen) bad.push(`at ${p.pos.x.toFixed(1)},${p.pos.z.toFixed(1)} yaw ${p.yaw.toFixed(2)}`);
    }
    s.dispose(); expect(bad).toEqual([]);
  });
});
