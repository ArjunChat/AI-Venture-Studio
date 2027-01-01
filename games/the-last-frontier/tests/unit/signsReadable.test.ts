import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CAMPAIGN } from '../../src/data/campaign/missions';
import { Level } from '../../src/game/world/Level';

const EYE = 1.62;
/** How much of a sign somebody standing in front of it can not see, asked from eye height a little way off. */
it.each(CAMPAIGN.map((m) => [m.def.title, m] as const))('%s: nothing stands in front of what is there to be read', (_, m) => {
  const level = new Level(m.level), b = level.layout.builder, side = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), ray = new THREE.Raycaster(), hidden: string[] = [];
  const parts = b.geometries().filter((p) => p.mat !== 'glass' && p.mat !== 'net' && !p.cluster.includes('@')).map((p) => { const o = new THREE.Mesh(p.geometry, side); o.name = `${p.cluster}:${p.mat}`; return o; });
  for (const s of b.signs) {
    const n = new THREE.Vector3(0, 0, 1).transformDirection(s.matrix), c = new THREE.Vector3().setFromMatrixPosition(s.matrix); if (Math.abs(n.y) > 0.5) continue; // lies on a table
    const ground = level.terrain.heightAt(c.x + n.x, c.z + n.z), near = parts.filter((p) => p.geometry.boundingSphere!.distanceToPoint(c) < 14); let worst = 1; const by = new Set<string>();
    for (const back of [0.8, 1.4, 2.2, 4.5, 8, 14]) { const eye = new THREE.Vector3(c.x + n.x * back, Math.abs(c.y - ground) < 4 ? Math.max(ground, c.y - 2.6) + EYE : c.y, c.z + n.z * back); let hit = 0, all = 0;
      for (let i = 0; i < 9; i++) for (let j = 0; j < 7; j++) { const at = new THREE.Vector3(((i + 0.5) / 9 - 0.5) * s.w * 0.86, ((j + 0.5) / 7 - 0.5) * s.h * 0.8, 0).applyMatrix4(s.matrix), d = at.clone().sub(eye), far = d.length(); ray.set(eye, d.normalize()); ray.far = far - 0.012; all++; const h = ray.intersectObjects(near, false)[0]; if (h) { hit++; by.add(h.object.name); } }
      worst = Math.min(worst, hit / all); }
    if (worst > 0.2) hidden.push(`${s.text.join(' | ')} (${Math.round(worst * 100)} %) behind ${[...by].join(', ')}`);
  }
  expect(hidden).toEqual([]);
});
