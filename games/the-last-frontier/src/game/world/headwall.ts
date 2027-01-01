import * as THREE from 'three';
import { BOX, CREST, DOOR, FL, FLOORS, GORGE, HOOD, LAKE, LAMPS, PROPS_06, ROOMS, TORRENT, TOWN, TUNNELS, WHEEL_FOUR } from '../../data/world/headwallPlan';
import { lerp, mulberry32, smoothstep } from '../../utils/math';
import { bulb, paper, rooms, stone } from './devgarh';
import type { Coil } from './details';
import { StructureBuilder, type MatName } from './StructureBuilder';
import { assemble, type Footprint, sagWire, scatter, type Wire, type WorldLayout } from './structures';
import type { TerrainData } from './terrainData';
import { cagedLamp, chamber, services } from './underground';

type V3 = [number, number, number];
const PI = Math.PI, loose = { solid: false } as const;
/** A hand wheel on its spindle, facing local -Z. */
function wheel(b: StructureBuilder, r: number, up: number, at: V3, turn = 0) { const [x, , z] = at; b.geo('steel', new THREE.TorusGeometry(r, r * 0.085, 8, 28), [x, up, z]); for (let i = 0; i < 3; i++) { const a = (i * PI) / 3 + turn; b.bar('steel', [x + Math.cos(a) * r, up + Math.sin(a) * r, z], [x - Math.cos(a) * r, up - Math.sin(a) * r, z], r * 0.048, 6); } }
/** A strip of water that lies in a bed: `line` gives its middle, `up` how high it stands over the ground there. */
function strip(b: StructureBuilder, t: TerrainData, z0: number, z1: number, w: (z: number) => number, up: (z: number) => number, mat: MatName, line = GORGE) {
  const nz = Math.round((z1 - z0) / 2.5), nx = 14, g = new THREE.PlaneGeometry(1, 1, nx, nz), p = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const k = j * (nx + 1) + i, z = z0 + ((z1 - z0) * j) / nz, u = i / nx - 0.5, x = line(z) + u * w(z), bed = Math.abs(z) < 180 ? Math.max(t.heightAt(line(z), z), t.heightAt(line(z) + w(z) * 0.2, z) - 0.6) : t.natural(line(z), z); p.setXYZ(k, x, bed + up(z) - Math.abs(u) * 0.8 + Math.sin(z * 0.9 + i * 1.7) * 0.09, z); uv.setXY(k, x * 0.35, z * 0.35); }
  g.computeVertexNormals(); b.geo(mat, g, [0, 0, 0], {}, false);
}

function yard(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const y = t.heightAt(-62, 22), door = { x: 0.4, w: 1.1, h: 2.1, kind: 'door' as const, leaf: { id: 'keeper', label: 'Keeper\'s Hut', open: true, mat: 'planks' as const } };
  rooms(b, t, fp, 'm6_keeper', ROOMS.keeper, { walls: 'stone', roof: 'corrugated', step: [0.4], s: [door, { x: -2.2, w: 1, y: 1, h: 0.9, kind: 'window' }], w: [{ x: 0, w: 0.9, y: 1.05, h: 0.8, kind: 'window' }] }, () => {
    bulb(b, 0.2, -0.6); b.box('canvas', [0.8, 0.13, 1.85], [2.9, 0.42, -0.8], loose); b.sheetAt('cloth_blue', [2.9, 0.56, -0.5], 0.95, 1.3, (u, v) => 0.05 + 0.05 * Math.sin(v * 9 + u * 4)); paper(b, ['VALVES 1 2 3', 'OPEN SLOWLY', 'THEN WAIT', 'THEN WAIT AGAIN'], 0.7, 0.6, [-0.6, 1.7, -2.43], 0, 'register'); paper(b, ['LAKE, 0600', 'JUL  1 1 1 2 1', 'AUG  2 3 2 4 4', 'SEP  6'], 0.8, 0.6, [1.0, 1.7, -2.43], 0, 'register');
  });
  // a parapet along the edge, because somebody once stepped back to admire the wall
  for (let i = 0; i < 17; i++) { const x = -87 + i * 2.6; if (x > -47) break; const g = t.heightAt(x, 37.4); b.group(`m6_parapet${Math.floor(i / 6)}`, x, g, 37.4, Math.sin(i * 4.1) * 0.03, () => { b.box('stone', [2.62, 1.25, 0.55], [0, -0.35, 0]); b.box('snow', [2.5, 0.09, 0.5], [0, 0.89, 0], loose); if (i % 2) b.cyl('steel', 0.03, 0.03, 0.7, [0, 0.85, 0], 6); }); }
  // the way into the hill
  b.group('m6_portal', -62, y, 6.4, 0, () => {
    b.at(0, -0.3, 0, 0, () => b.wall('stone', 9.4, 5, 0.8, [{ x: 0, w: 2.6, y: 0.3, h: 2.7, kind: 'open' }])); b.box('concrete', [3.6, 0.4, 0.95], [0, 2.72, 0], loose); for (const s of [-1, 1]) { b.box('stone', [0.8, 4, 2.6], [s * 4.7, -0.3, 1.2]); for (let i = 0; i < 4; i++) stone(b, [s * (2.4 + i * 0.75), 4.5 + (i % 2) * 0.3, -0.2], [0.8, 0.6, 0.7], i * 1.9 + s); }
    b.sign(['CHHAYA TAL HEADWORKS', '1979'], 2.2, 0.62, [0, 3.6, 0.42], 0, 'stone'); b.sign(['SARAL HEADWORKS PVT LTD', 'NO ENTRY  2011'], 0.9, 0.42, [2.4, 1.6, 0.42], 0, 'board'); b.box('lamp', [0.16, 0.2, 0.12], [2.6, 2.86, 0.5], loose); b.box('steel', [0.05, 0.05, 0.4], [2.6, 3.06, 0.4], loose);
  });
  for (const [x, w] of [[-66.2, 2], [-57.8, 2]]) b.group('m6_shoulder', x, y, 4.6, 0, () => { b.box('stone', [w, 4.4, 1.2], [0, -0.3, 0]); });
  b.group('m6_boardsign', -52, t.heightAt(-52, 24), 24, -0.7, () => { for (const x of [-0.8, 0.8]) b.box('planks', [0.1, 2, 0.1], [x, -0.1, 0]); b.box('planks', [2, 0.9, 0.05], [0, 1.0, 0], loose); b.sign(['CHHAYA TAL', 'LAKE OF THE SHADOW', '3270 M'], 1.9, 0.8, [0, 1.45, 0.035], 0, 'board'); });
  // the old line: four poles over the moraine, and into the hill
  const poles: [number, number][] = [[-56, 10], [-41, 16], [-24, CREST(-24) + 4], [16, CREST(16) + 3.4], [58, CREST(58) + 3.4]]; poles.forEach(([x, z], i) => { const g = t.heightAt(x, z); b.group('m6_poles', x, g, z, i * 0.4, () => { b.cyl('bark', 0.08, 0.12, 5.2, [0, -0.3, 0], 8, { solid: true }); b.bar('bark', [-0.5, 4.6, 0], [0.5, 4.6, 0], 0.045, 6); }); if (i) { const [px, pz] = poles[i - 1]; sagWire(wires, [px, t.heightAt(px, pz) + 4.7, pz], [x, g + 4.7, z], 0.9); } else sagWire(wires, [x, g + 4.7, z], [-60.2, y + 3.4, 6.9], 0.2); });
}
/** The moraine, the staff and the line on the stones that the lake has come down from. */
function moraine(b: StructureBuilder, t: TerrainData) {
  const r = mulberry32(41);
  for (let i = 0; i < 9; i++) { const x = -14 + i * 11.4, z = CREST(x) + 2.1; b.group(`m6_cairns${Math.floor(i / 5)}`, x, t.heightAt(x, z), z, i, () => { for (let k = 0; k < 6; k++) { const q = 1 - k / 8; stone(b, [Math.sin(k * 2.4) * 0.12 * q, 0.08 + k * 0.13, Math.cos(k * 2.4) * 0.12 * q], [0.3 * q + 0.05, 0.12, 0.26 * q + 0.05], i + k); } }); }
  // slabs of ice, left hanging where the surface used to be
  for (let i = 0; i < 84; i++) { const x = -26 + i * 1.42 + (r() - 0.5) * 0.8; let z = CREST(x) - 3; while (z > -62 && t.heightAt(x, z) > LAKE.mark) z -= 0.25; if (z <= -62 || Math.abs(x - 101) < 13 || Math.abs(x - 21) < 2.2) continue; const g = t.heightAt(x, z), s = 0.5 + r() * 0.9; b.group(`m6_rim${Math.floor(i / 21)}`, x, g, z, r() * 0.8 - 0.4, () => b.box('ice', [s * 1.5, 0.09 + r() * 0.08, s], [0, 0.12, -0.2], { solid: false, r: [-0.14 - r() * 0.22, 0, (r() - 0.5) * 0.24] })); }
  for (let i = 0; i < 30; i++) { const x = -22 + i * 3.9 + (r() - 0.5) * 2; let z = CREST(x) - 3; while (z > -64 && t.heightAt(x, z) > LAKE.y + 0.5) z -= 0.25; if (z <= -64 || Math.abs(x - 101) < 13 || Math.abs(x - 22) < 5) continue; b.group('m6_wash', x, t.heightAt(x, z), z, r() * 3, () => { if (i % 3) stone(b, [0, 0.14, 0], [0.5 + r() * 0.4, 0.3, 0.4], i); else b.cyl('bark', 0.05, 0.08, 1.6 + r(), [0, 0.1, 0], 6, { r: [PI / 2 + 0.05, 0, 0] }); }); }
  b.group('m6_staff', 22, t.heightAt(22, -37.2), -37.2, 0, () => { b.box('planks', [0.14, 5.4, 0.06], [0, -1, 0]); b.sign(['SEP', '', '', 'OCT', '', '', 'NOW'], 0.34, 3.4, [0, 2.3, 0.04], 0, 'gauge'); for (const s of [-1, 1]) b.bar('steel', [0, 2.9, 0], [s * 1.2, -0.4, 0.9], 0.02, 5); });
  b.group('m6_stafflamp', 24.4, t.heightAt(24.4, -33.4), -33.4, 0, () => { b.cyl('bark', 0.04, 0.05, 1.5, [0, -0.1, 0], 6); b.box('lamp', [0.12, 0.18, 0.12], [0, 1.3, 0], loose); });
  // the bench: somebody has carried a school bench up here, and set it facing south
  b.group('m6_bench', 6, t.heightAt(6, CREST(6) + 2.2), CREST(6) + 2.2, PI, () => { b.box('planks', [1.9, 0.06, 0.34], [0, 0.42, 0]); for (const x of [-0.8, 0.8]) b.box('planks', [0.08, 0.42, 0.3], [x, 0, 0], loose); });
  b.group('m6_hood', HOOD.x, t.heightAt(HOOD.x, HOOD.z), HOOD.z, 0.3, () => { b.cyl('concrete', 0.95, 1.05, 0.7, [0, -0.2, 0], 18, { solid: true }); b.cyl('dark', 0.66, 0.66, 0.05, [0, 0.49, 0], 18); b.at(0.7, 0.55, 0, 0, () => b.box('steel', [0.07, 1.25, 1.3], [0.05, 0, 0], loose)); for (let i = 0; i < 9; i++) { const a = i * 0.7; b.box('ice', [0.4, 0.1, 0.3], [Math.cos(a) * 1.35, 0.02, Math.sin(a) * 1.35], { solid: false, r: [0, -a, 0] }); } b.sign(['V 1'], 0.34, 0.16, [0, 0.28, 1.05], 0, 'enamel'); });
}
/** Where the moraine is lowest: a dam of rubble, a line of stakes, and what comes when the dam is no longer there. */
function cut(b: StructureBuilder, t: TerrainData) {
  const gx = GORGE(-20), y = t.heightAt(gx, -20), r = mulberry32(7);
  b.group('m6_dam+@dam', gx, y, -19, 0.1, () => { b.box('rock', [17, 5.2, 9], [0, -1.4, 0], loose); b.solid([19, 7, 11], [0, -1.4, 0]); for (let i = 0; i < 120; i++) { const u = r() - 0.5, v = r() - 0.5, s = 0.7 + r() * r() * 1.9; stone(b, [u * 20, 3.8 - Math.abs(v) ** 1.4 * 7.4 - Math.abs(u) ** 2 * 4 - s * 0.35, v * 13], [s, s * 0.72, s * 0.9], i); } for (let i = 0; i < 9; i++) b.box('snow', [1.6 + r() * 2, 0.16, 1.2 + r()], [(r() - 0.5) * 13, 4.0, (r() - 0.5) * 3.4], { solid: false, r: [(r() - 0.5) * 0.2, r() * 3, 0] }); });
  for (let i = 0; i < 8; i++) { const x = 80 + i * 2.1, z = CREST(x) + (i % 2 ? 1.9 : -2.1); b.group('m6_stakes', x, t.heightAt(x, z), z, i, () => { b.cyl('bark', 0.025, 0.03, 1.2, [0, -0.1, 0], 6); b.sheetUp('cloth_red', [0.16, 1.05, 0], 0.32, 0.22, 0.2); }); }
  for (const [x, z] of [[92.4, CREST(92) - 2.6], [92.4, CREST(92) + 0.2], [92.4, CREST(92) + 3]]) b.group('m6_barrier', x, t.heightAt(x, z), z, 0, () => { b.cyl('bark', 0.05, 0.06, 1.2, [0, -0.1, 0], 7); b.bar('rope', [0, 0.95, 0], [0, 0.9, 2.8], 0.014, 4); }); b.group('m6_barrierwall', 92.6, t.heightAt(92.6, CREST(92)), CREST(92), 0, () => b.solid([0.2, 2, 12], [0, 0, 0]));
  b.group('m6_box', BOX.x, t.heightAt(BOX.x, BOX.z), BOX.z, 0.2, () => { b.box('planks', [0.6, 0.6, 0.42], [0, 0, 0]); b.box('fieldgreen', [0.3, 0.16, 0.22], [-0.1, 0.6, 0], loose); b.cyl('steel', 0.02, 0.02, 0.12, [-0.1, 0.76, 0], 8); b.bar('cloth_red', [0.05, 0.62, 0.1], [0.9, 0.02, 0.2], 0.012, 4); }); b.group('m6_boxglow@pant_lamp', BOX.x + 0.18, t.heightAt(BOX.x, BOX.z) + 0.6, BOX.z + 0.1, 0, () => b.box('lamp', [0.06, 0.08, 0.06], [0, 0, 0], loose));
  // the lake, once it has been let out: as much as the gorge can carry, or a good deal more
  b.group('m6_run@water_runs', 0, 0, 0, 0, () => strip(b, t, -52, 420, () => 8.5, (z) => (z < -30 ? 0.35 : 1.1), 'spill'));
  const over = (z: number) => smoothstep(150, 270, z), line = (z: number) => lerp(GORGE(z), 4, over(z)), wide = (z: number) => 15 + Math.max(0, z) * 0.08 + over(z) * 150, high = (z: number) => (z < -30 ? 1 : 3.4 + over(z) * 2), ground = (z: number) => (Math.abs(z) < 180 ? t.heightAt(line(z), z) : t.natural(line(z), z));
  TORRENT.forEach(({ z0, z1 }, k) => b.group(`m6_torrent${k}@torrent_${k}`, 0, 0, 0, 0, () => { strip(b, t, z0, z1, wide, high, 'torrent', line); for (let i = 0; i < 26 + k * 12; i++) { const z = z0 + (k ? 0 : 24) + r() * (z1 - z0 - (k ? 0 : 24)), u = r() - 0.5, s = (0.6 + r() * 1.8) * (1 + over(z) * 1.6), x = line(z) + u * wide(z) * 0.94, h = ground(z) + high(z) - Math.abs(u) * 0.8; if (i % 3 && k < 3) b.box('ice', [s * 1.1, s * 0.34, s * 0.7], [x, h - s * 0.2, z], { solid: false, r: [r() * 0.7 - 0.35, r() * 3, r() * 0.7 - 0.35] }); else b.cyl('bark', 0.1, 0.18, 4 + r() * 5, [x, h, z], 6, { r: [PI / 2 + r() * 0.3 - 0.15, 0, r() * 3] }); } })); // brown with what it has carried off, whole trees among it
}
/** Devgarh, as one sees it from up here: only its lamps. */
function town(b: StructureBuilder, t: TerrainData) {
  const r = mulberry32(12); for (const q of TOWN) b.group(`m6_${q.id}@${q.id}`, q.x, t.natural(q.x, q.z), q.z, 0, () => { for (let i = 0; i < q.n; i++) { const a = r() * 6.28, k = Math.sqrt(r()) * q.r, x = Math.cos(a) * k * 1.3, z = Math.sin(a) * k * 0.6, up = t.natural(q.x + x, q.z + z) - t.natural(q.x, q.z), s = 0.5 + r() * 0.7; b.box('dark', [5 + r() * 4, 3, 4], [x, up - 0.6, z + 2.6], loose); b.box('lamp', [s, s * 0.8, 0.2], [x, up + 0.8 + r() * 1.4, z + 0.3], loose); b.box('lamp', [0.2, s * 0.6, s], [x + 1.4, up + 0.9, z], loose); } });
}
function hill(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  for (const c of TUNNELS) chamber(b, t, c); const up = (n: string, fn: () => void) => b.group(n, 0, FL, 0, 0, fn);
  up('m6_adit', () => { for (let k = 0; k < 5; k++) { const z = -6 - k * 3; for (const x of [-63.2, -60.8]) b.box('bark', [0.2, 2.6, 0.2], [x, 0, z], loose); b.box('bark', [2.6, 0.2, 0.22], [-62, 2.5, z], loose); } b.sign(['KEY: SITE OFFICE', 'S. SURI, CHAIRMAN'], 0.5, 0.2, [-60.8, 1.75, -3.56], 0, 'tag'); });
  services(b, t, -60.86, -20, -4.4, 2.3, 'm6_services');
  up('m6_valves', () => { // three pipes as thick as a man is tall, and three wheels
    [-68.4, -64.4, -60.4].forEach((x, i) => { b.cyl('steel', 0.62, 0.62, 5.2, [x, 0.95, -34.2], 22, { r: [PI / 2, 0, 0] }); b.solid([1.3, 1.7, 5], [x, 0, -31.7]); for (const z of [-33.8, -31.9, -29.6]) b.cyl('dark', 0.74, 0.74, 0.16, [x, 0.95, z], 22, { r: [PI / 2, 0, 0] }); b.cyl('clay', 0.16, 0.2, 0.9, [x, 1.5, -31.4], 12); b.at(x, 0, 0, 0, () => wheel(b, 0.42, 1.55, [0, 0, -28.9], i * 0.7)); b.bar('steel', [x, 1.55, -29.4], [x, 1.55, -28.9], 0.045, 8); b.cyl('steel', 0.62, 0.62, 0.1, [x, 0.95, -29.1], 22, { r: [PI / 2, 0, 0] }); b.sign([`${i + 1}`], 0.24, 0.24, [x, 0.98, -28.98], 0, 'enamel'); });
    b.box('steel', [9.6, 0.16, 0.3], [-64.4, 3.2, -30.4], loose); for (const x of [-68.8, -60]) b.bar('steel', [x, 3.3, -30.4], [x, 4.4, -30.4], 0.02, 5); // rail of a hoist
    b.sign(['HEADWORKS 1979', 'VALVES 1  2  3', 'HALF A TURN. THEN LISTEN.'], 1.6, 0.8, [-64.4, 2.6, -34.33], 0, 'enamel'); b.box('steel', [0.5, 0.62, 0.24], [-54.4, 1.0, -34.2], loose); b.cyl('white', 0.19, 0.19, 0.02, [-54.4, 1.32, -34.06], 20, { r: [PI / 2, 0, 0] }); b.bar('dark', [-54.4, 1.33, -34.03], [-54.3, 1.45, -34.03], 0.008, 4); b.sign(['LAKE'], 0.22, 0.1, [-54.4, 1.72, -34.06], 0, 'tag');
    b.box('dark', [0.14, 0.36, 0.26], [-51.12, 1.25, -30.6], loose); b.box('dark', [0.1, 0.09, 0.3], [-51.24, 1.56, -30.6], loose); b.bar('dark', [-51.14, 1.3, -30.5], [-51.14, 0.6, -30.3], 0.012, 5); b.bar('dark', [-51.14, 1.6, -30.6], [-51.14, 4.3, -30.6], 0.014, 5); b.sign(['TELEPHONE', 'RING TWICE'], 0.4, 0.2, [-51.08, 1.9, -30.6], -PI / 2, 'enamel');
    b.box('dark', [21.6, 0.012, 2], [-62, 0.01, -25.2], loose); for (const z of [-24, -31]) for (const x of [-71.6, -57, -52.6]) b.box('concrete', [0.5, 4.4, 0.5], [x, 0, z]); b.sign(['GALLERY ONE', 'DOOR 4   1.1 KM', 'BEND DOWN'], 0.8, 0.4, [-51.08, 2.05, -25.1], -PI / 2, 'enamel');
  });
  up('m6_crew', () => { b.box('planks', [3.4, 0.08, 0.1], [-77.4, 1.72, -30.92], loose); for (let i = 0; i < 7; i++) { const x = -78.9 + i * 0.5; b.bar('steel', [x, 1.74, -30.86], [x, 1.7, -30.72], 0.012, 5); if (i !== 2) b.box((['olive', 'cloth_blue', 'fieldgreen', 'canvas', 'dark', 'cloth_red', 'olive'] as const)[i], [0.36, 0.86, 0.12], [x, 0.84, -30.8], loose); b.sign([['M NEGI'], ['TASHI'], ['IQBAL'], ['KOLI'], ['BAHADUR'], ['JOGINDER'], ['ANTHONY']][i], 0.34, 0.1, [x, 1.92, -30.985], 0, 'tag'); } b.box('planks', [1.8, 0.04, 0.24], [-77, 1.42, -23.12], loose); for (let i = 0; i < 7; i++) b.cyl('steel', 0.042, 0.038, 0.09, [-77.7 + i * 0.23, 1.46, -23.14], 9); b.sign(['OCTOBER 2006', ' 9 10 11 12 13', '14 15 16 17 18', 'RATION LORRY 16'], 0.6, 0.62, [-80.185, 1.6, -26.6], PI / 2, 'register'); });
  up('m6_down', () => { for (const [x, s] of [[-44.4, 0.9], [-43.9, 1.3]]) stone(b, [x, 0.2, -28.2], [s, 0.5, 0.4], x); b.box('dark', [0.06, 1.5, 1.4], [-43.72, 0, -27], loose); b.sign(['1.1 KM', 'COUNT THE LAMPS'], 0.5, 0.24, [-43.68, 1.8, -27], -PI / 2, 'enamel'); });
  const D = (n: string, fn: () => void) => b.group(n, DOOR.x, FL, 64, 0, fn); // the same measures as in the station under Dhruva
  D('m6_room', () => {
    const { x, z } = WHEEL_FOUR; b.at(x - DOOR.x, 0, z - 64 + 0.3, 0, () => { b.box('steel', [0.5, 1.3, 0.34], [0, 0, 0]); wheel(b, 0.34, 1.35, [0, 0, -0.28]); b.bar('steel', [0, 1.35, 0], [0, 1.35, -0.28], 0.03, 8); b.bar('steel', [-0.1, 1.2, 0.1], [-1.4, 2.2, 0.25], 0.03, 7); });
    b.sign(['DOOR 4', 'SHUTS FROM THIS SIDE ONLY', 'REPAIRED 2007'], 1, 0.42, [2.6, 2.1, -86.32], PI, 'stencil'); b.sign(['14 OCT 2006', 'WATER 0410', 'WE KNOCKED'], 0.7, 0.4, [-2.6, 1.45, -86.32], PI, 'tag'); // scratched, not printed
    for (let i = 0; i < 6; i++) b.bar('steel', [-0.95 + i * 0.1, 0, -94.35], [-0.95 + i * 0.1, 2.2, -94.9 + i * 0.05], 0.022, 6); // the bars, folded back
    for (let i = 0; i < 20; i++) b.bar('steel', [7.72, 0.3 + i * 0.32, -90.24], [7.72, 0.3 + i * 0.32, -89.76], 0.015, 5); for (const q of [-90.26, -89.74]) b.bar('steel', [7.74, 0, q], [7.74, 6.5, q], 0.02, 5); b.sign(['V 1'], 0.3, 0.14, [7.9, 1.9, -90.9], -PI / 2, 'enamel');
  });
  D('m6_jam@shaft_blocked', () => { const r = mulberry32(3); for (let i = 0; i < 46; i++) { const s = 0.2 + r() * 0.5; stone(b, [4.75 + r() * 2.8, 0.1 + r() * r() * 1.7, -91.3 + r() * 2.6], [s, s * 0.7, s * 0.85], i); } for (let i = 0; i < 5; i++) b.cyl('bark', 0.09, 0.1, 2.6, [4.7 + i * 0.4, 0, -91.1 + i * 0.5], 8, { r: [0.5 - i * 0.2, 0, 0.7 - i * 0.24] }); });
  D('m6_jamwall+@shaft_blocked', () => b.solid([1.2, 2.2, 2.8], [5, 0, -90]));
  b.group('m6_two', 0, FL, 0, 0, () => { b.box('planks', [5, 0.09, 0.2], [-107.3, 1.32, -27.24], loose); LAMPS.forEach(({ x }, i) => { b.bar('steel', [x, 1.32, -27.38], [x, 1.32, -27.16], 0.014, 5); b.sign([['MOHAN NEGI'], ['TASHI NAMGYAL'], ['IQBAL HUSSAIN'], ['SURESH KOLI'], ['BIR BAHADUR'], ['JOGINDER PAL'], ['ANTHONY DAS']][[1, 2, 0, 3, 4, 5, 6][i]], 0.56, 0.1, [x, 1.2, -27.385], 0, 'tag'); }); const r = mulberry32(19); for (let i = 0; i < 44; i++) { const s = 0.24 + r() * 0.5; stone(b, [-110.5 + r() * r() * 2, 0.1 + r() * 2.2, -27.2 + r() * 2.4], [s, s * 0.72, s * 0.86], i); } b.solid([1, 2.6, 2.8], [-110, 0, -26]); b.sign(['GALLERY TWO', '2006'], 0.6, 0.26, [-104.95, 2.36, -27.36], 0, 'stencil'); });
  b.group('m6_jets@door_sprung', DOOR.x, FL, DOOR.z, 0, () => { for (const [x, y, l] of [[-0.98, 0.5, 1.3], [-0.98, 1.4, 1], [0.98, 0.2, 1.5], [0.3, 0.05, 1.7], [-0.4, 0.05, 1.5]]) for (let k = 0; k < 4; k++) b.bar('ice', [x + k * 0.012, y * (1 - k * k * 0.07), 0.05 + (k * l) / 4], [x + (k + 1) * 0.012, Math.max(0.02, y * (1 - (k + 1) ** 2 * 0.07)), 0.05 + ((k + 1) * l) / 4], 0.018 + k * 0.009, 5); });
  for (const [x, y, z] of [[-62, 2.5, -12], [-62, 4.1, -27.5], [-77.2, 2.4, -27], [-48, 2.15, -27], [-100, 3, -26.6], [-100, 2.2, -35.4]]) cagedLamp(b, x, FL + y, z, 'm6_caged');
  fp.push({ x: -62, z: -17, w: 40, d: 42, yaw: 0, kind: 'military' }, { x: -101, z: -27, w: 22, d: 24, yaw: 0, kind: 'military' });
}

/** The old headworks, the moraine they were built to relieve, and the lights below it. */
export function buildHeadwall(t: TerrainData): WorldLayout {
  const b = new StructureBuilder(), wires: Wire[] = [], coils: Coil[] = [], footprints: Footprint[] = []; yard(b, t, wires, footprints); moraine(b, t); cut(b, t); town(b, t); hill(b, t, footprints);
  const all = scatter(t, { seed: 4210, trees: 260, stray: 0.003, treeline: 48, rocks: 560, tries: [7000, 7600], models: ['rock_07', 'rock_09', 'namaqualand_boulder_05', 'namaqualand_boulder_04', 'namaqualand_boulder_02'], open: [{ x: 22, z: -34, r: 7 }, { x: HOOD.x, z: HOOD.z, r: 5 }] });
  for (const [x, z, yaw, s] of [[-73, 3.6, 0.1, 1.8], [-51.6, 3.4, -0.1, 1.7], [-90, 4, 0.1, 2.1], [-106, 4, -0.2, 1.9]]) all.rocks.push({ x, y: t.heightAt(x, z) - 0.8, z, model: 'rock_face_01', yaw, tilt: 0, s });
  const wet = (o: { x: number; z: number }) => o.x > LAKE.area.x0 && o.z < LAKE.area.z1 && t.heightAt(o.x, o.z) < LAKE.y + 0.3, clear = (o: { x: number; z: number }) => !wet(o) && !(o.x > -118 && o.x < -40 && o.z < 5 && o.z > -44) && !(o.x > -91 && o.x < -33 && o.z > 4 && o.z < 39) && Math.abs(o.z - CREST(o.x)) > (o.x > -40 ? 2.6 : 0) && Math.abs(o.x - GORGE(o.z)) > 7 && !footprints.some((f) => Math.hypot(o.x - f.x, o.z - f.z) < Math.max(f.w, f.d) / 2 + 1.4 && f.w < 12);
  return assemble(t, { builder: b, trees: all.trees.filter(clear), rocks: all.rocks.filter((r) => r.model === 'rock_face_01' || clear(r)), wires, coils, footprints }, PROPS_06, FLOORS);
}
