import * as THREE from 'three';
import { JUNCTION_CREW, RANGE } from '../../data/missions/mission01Encounter';
import type { StructureBuilder } from './StructureBuilder';
import type { Wire } from './structures';
import type { TerrainData } from './terrainData';

const PI = Math.PI, loose = { solid: false } as const;
/** Trees and rocks stay out of the working area and off the guards' walking routes. */
export const JUNCTION_CLEAR = [{ x: 58, z: -42.5, r: 7.5 }, { x: 47.6, z: -34.8, r: 2.4 }, { x: 64.6, z: -48, r: 2.6 }, ...JUNCTION_CREW.flatMap((c) => [c.post, ...(c.route ?? [])].map((s) => ({ x: s.x, z: s.z, r: 1 })))];

/** Practice lane inside the outpost: a rest to shoot from, three steel plates and a thick backstop. */
export function buildRange(b: StructureBuilder, y: number) {
  b.group('range', 0, y, 0, 0, () => {
    b.sandbags(3.4, 5, [17, 0, 69], PI / 2); b.sandbags(9, 10, [36.4, 0, 69], PI / 2); b.sandbags(8, 6, [36, 0, 69], PI / 2);
    for (const p of RANGE.plates) { b.box('planks', [0.09, RANGE.height + 0.3, 0.09], [p.x + 0.12, 0, p.z - 0.34]); b.box('planks', [0.09, RANGE.height + 0.3, 0.09], [p.x + 0.12, 0, p.z + 0.34]); b.box('planks', [0.07, 0.08, 0.86], [p.x + 0.12, RANGE.height + 0.3, p.z], loose); for (const s of [-0.1, 0.1]) b.bar('steel', [p.x + 0.1, RANGE.height + 0.32, p.z + s], [p.x + 0.02, RANGE.height + 0.18, p.z + s], 0.008, 4); }
    b.sign(['PRACTICE RANGE', 'WEAPONS SAFE OUTSIDE THE LINE'], 1.5, 0.42, [12.4, 1.5, 71.9], PI, 'board'); for (const x of [11.75, 13.05]) b.box('planks', [0.07, 1.75, 0.07], [x, 0, 71.95]);
    b.at(11.6, 0, 65.4, 0, () => { for (const x of [-0.75, 0.75]) b.box('planks', [0.09, 1.25, 0.4], [x, 0, 0]); b.box('planks', [1.6, 0.08, 0.44], [0, 0.1, 0]); b.box('planks', [1.6, 0.1, 0.06], [0, 0.98, -0.05], loose); b.box('olive', [1.7, 0.05, 0.55], [0, 1.25, 0], loose); }); // weapon rack; the weapons on it are separate models
  });
}

/** A second, unrecorded junction on the trunk line: tarpaulin, table, splice box, lamp mast, breastworks and an exposed cable run. */
export function buildJunction(b: StructureBuilder, t: TerrainData, wires: Wire[]) {
  const g = (x: number, z: number) => t.heightAt(x, z), at = (x: number, z: number, yaw: number, fn: () => void, dy = 0) => b.group('junction', x, g(x, z) + dy, z, yaw, fn);
  at(60.6, -42.4, 0.08, () => { // field table under a tarpaulin
    b.sheet('net', 5.4, 4.4, (u, v) => 2.55 - Math.abs(u - 0.5) * 0.9 - Math.pow(Math.abs(v - 0.5) * 2, 2) * 0.35 + Math.sin(u * 17 + v * 13) * 0.03, 14, 12);
    for (const x of [-2.4, 2.4]) for (const z of [-1.9, 1.9]) { b.cyl('bark', 0.04, 0.05, 2.1, [x, -0.05, z], 7, { solid: true }); b.bar('rope', [x, 2.0, z], [x * 1.5, 0, z * 1.5], 0.009, 3); }
    b.box('planks', [1.5, 0.05, 0.75], [0, 0.72, 0]); for (const x of [-0.65, 0.65]) for (const z of [-0.3, 0.3]) b.box('planks', [0.06, 0.72, 0.06], [x, 0, z], loose); b.solid([1.5, 0.76, 0.75], [0, 0, 0], undefined, undefined, 'planks');
    b.box('planks', [0.24, 0.012, 0.33], [0.05, 0.775, 0.08], { solid: false, r: [0, 0.3, 0] }); b.box('white', [0.21, 0.006, 0.28], [0.05, 0.787, 0.09], { solid: false, r: [0, 0.3, 0] }); b.box('steel', [0.09, 0.012, 0.03], [0.02, 0.793, -0.03], { solid: false, r: [0, 0.3, 0] });
    b.box('olive', [0.36, 0.24, 0.26], [-0.5, 0.77, -0.1], loose); b.bar('dark', [-0.38, 1, -0.16], [-0.34, 1.75, -0.18], 0.007, 4); b.cyl('clay', 0.04, 0.035, 0.09, [0.5, 0.77, 0.2], 10);
  });
  at(55.8, -42.2, 0.25, () => { // the splice box: fresh concrete, steel cabinet, door open
    b.box('concrete', [1.3, 0.3, 0.9], [0, -0.12, 0]); b.box('fieldgreen', [0.9, 1.15, 0.42], [0, 0.18, 0]); b.box('dark', [0.78, 1.0, 0.02], [0, 0.26, 0.215], loose); b.box('fieldgreen', [0.03, 1.08, 0.82], [0.46, 0.21, 0.6], loose);
    for (let i = 0; i < 5; i++) { b.box('steel', [0.64, 0.05, 0.04], [0, 0.4 + i * 0.17, 0.24], loose); b.bar(i % 2 ? 'cloth_yellow' : 'dark', [-0.28 + i * 0.13, 0.4 + i * 0.16, 0.25], [-0.2 + i * 0.1, 0.12, 0.34], 0.012, 5); }
  });
  const run = (pts: [number, number][], r: number) => b.group('junction', 0, 0, 0, 0, () => { for (let i = 0; i < pts.length - 1; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1]; b.bar('dark', [x0, g(x0, z0) + 0.04, z0], [x1, g(x1, z1) + 0.04, z1], r, 6); } });
  run([[55.4, -41.8], [53.4, -40.9], [51.6, -39.2], [49.4, -36.4], [47.9, -35]], 0.02); run([[55.2, -42.4], [52.6, -43.4], [49.4, -43], [45.6, -44.6], [42.4, -44.2]], 0.045); run([[56.4, -42.4], [58.2, -47], [61.8, -50.8], [66.4, -55.6]], 0.045);
  for (const [x, z, yaw, len, rows] of [[52.2, -45.4, 1.2, 2.6, 6], [55.6, -51.4, 0.1, 2.8, 6], [65.8, -44.6, 1.5, 2.6, 6], [61.6, -35.6, -0.2, 2.6, 6], [47.4, -40.2, 1.9, 2.2, 6], [69.4, -50.8, 0.6, 2.4, 6]] as const) at(x, z, yaw, () => b.sandbags(len, rows, [0, 0, 0], 0), -0.06);
  at(51.2, -48.6, 0.7, () => { for (const x of [-0.42, 0.42]) b.cyl('planks', 0.72, 0.72, 0.07, [x + 0.035, 0.72, 0], 20, { r: [0, 0, PI / 2] }); b.cyl('dark', 0.45, 0.45, 0.8, [0.4, 0.72, 0], 16, { r: [0, 0, PI / 2] }); b.solid([0.95, 1.4, 1.3], [0, 0, 0], undefined, undefined, 'planks'); });
  at(57.4, -38.8, 0, () => { b.cyl('steel', 0.03, 0.045, 3.6, [0, 0, 0], 7, { solid: true }); b.box('dark', [0.36, 0.2, 0.12], [0, 3.5, 0.08], loose); b.geo('lamp', new THREE.PlaneGeometry(0.3, 0.14), [0, 3.6, 0.15]); });
  wires.push({ a: new THREE.Vector3(57.4, g(57.4, -38.8) + 3.5, -38.8), b: new THREE.Vector3(59, g(59, -40.4) + 2, -40.4), sag: 0.3 });
}
