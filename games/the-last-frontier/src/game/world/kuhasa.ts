import * as THREE from 'three';
import { FLOORS, PROPS_02, STREAM } from '../../data/world/kuhasaPlan';
import { mulberry32 } from '../../utils/math';
import type { Coil } from './details';
import { houseDetails } from './details';
import { assemble, bunting, type Footprint, house, latticeMast, sagWire, scatter, terraceWall, truck, type Wire, woodStack, type WorldLayout } from './structures';
import { type MatName, StructureBuilder } from './StructureBuilder';
import type { TerrainData } from './terrainData';

type V3 = [number, number, number];
const PI = Math.PI, loose = { solid: false } as const;
const STONE = (() => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position'), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.84 + 0.2 * Math.sin(v.x * 3.3 + v.y * 2.1) * Math.cos(v.z * 2.7 - v.x); p.setXYZ(i, v.x * k, v.y * k, v.z * k); } g.computeVertexNormals(); return g; })();
const stone = (b: StructureBuilder, at: V3, s: V3, turn: number) => b.geo('stone', STONE, at, { s, r: [turn * 0.7, turn, 0] });

/** A pile of flat stones with a pole and faded cloth. */
function cairn(b: StructureBuilder, h: number, cloth = true) {
  const r = mulberry32(Math.round(h * 100)); let y = 0; for (let k = 0; y < h; k++) { const w = 0.95 * (1 - (y / h) * 0.72), n = Math.max(1, Math.round(w * 6)); for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + k; stone(b, [Math.cos(a) * w * 0.55, y + 0.1, Math.sin(a) * w * 0.55], [0.3 * w + 0.08 + r() * 0.06, 0.12 + r() * 0.04, 0.24 * w + 0.08], a + r()); } y += 0.17; }
  b.solid([1.3, h * 0.9, 1.3], [0, 0, 0]); if (!cloth) return; b.cyl('bark', 0.025, 0.04, h + 1.5, [0.05, 0, 0], 6); (['cloth_white', 'cloth_red', 'cloth_blue'] as MatName[]).forEach((m, i) => b.geo(m, new THREE.PlaneGeometry(0.42, 0.3, 3, 2).translate(0.21, -0.15, 0), [0.05, h + 1.45 - i * 0.34, 0], { r: [0, 0.4 + i * 0.5, 0] }));
}
/** A low tent of olive canvas. `fallen` from 0, standing, to 1, on the ground. */
function patrolTent(b: StructureBuilder, w: number, len: number, h: number, fallen: number) {
  const H = h * (1 - fallen * 0.72);
  b.sheet('canvas', w, len, (u, v) => { const e = Math.abs(u - 0.5) * 2, k = 1 - e ** (1 + fallen * 0.6); return H * k * (1 - fallen * 0.35 * Math.sin(v * 7)) + fallen * 0.1 * Math.sin(u * 19 + v * 13) + 0.02; }, 14, 10);
  if (fallen < 0.5) for (const z of [-1, 1]) { const sh = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(z > 0 ? -0.12 : w / 2, 0), new THREE.Vector2(0, H)]); b.geo('canvas', new THREE.ShapeGeometry(sh), [0, 0, (z * len) / 2 - z * 0.03]); b.cyl('steel', 0.018, 0.018, H, [0, 0, (z * len) / 2 - z * 0.05], 6); b.bar('rope', [0, H, (z * len) / 2], [0, 0, (z * len) / 2 + z * 1.2], 0.008, 3); }
  for (const x of [-1, 1]) for (const z of [-0.8, 0, 0.8]) { b.bar('rope', [(x * w) / 2, 0.06, (z * len) / 2], [x * (w / 2 + 0.45), 0, (z * len) / 2], 0.007, 3); b.box('steel', [0.02, 0.12, 0.02], [x * (w / 2 + 0.45), -0.03, (z * len) / 2], loose); }
  b.solid([w * 0.8, Math.max(0.35, H * 0.8), len * 0.94], [0, 0, 0]);
}
/** A tarpaulin on poles, open in front, with room to walk in. */
function awning(b: StructureBuilder, w: number, d: number, front: number, back: number) {
  b.sheet('canvas', w, d, (u, v) => back + (front - back) * v - Math.sin(u * PI * 3) ** 2 * 0.05 - Math.sin(v * PI) * 0.12, 14, 8); for (const x of [-w / 2 + 0.08, 0, w / 2 - 0.08]) { b.cyl('bark', 0.03, 0.035, front, [x, 0, d / 2 - 0.05], 6, { solid: true }); b.cyl('bark', 0.03, 0.035, back, [x, 0, -d / 2 + 0.05], 6); b.bar('rope', [x, front, d / 2], [x * 1.12, 0, d / 2 + 1.3], 0.008, 3); } b.solid([w, back, 0.12], [0, 0, -d / 2]);
}
function bedroll(b: StructureBuilder, x: number, z: number, yaw: number, open: boolean, tone: MatName) { b.at(x, 0, z, yaw, () => { b.box('rubber', [0.62, 0.02, 1.85], [0, 0, 0], loose); if (open) { b.sheet(tone, 0.66, 1.7, (u, v) => 0.07 + 0.06 * Math.sin(u * PI) + 0.03 * Math.sin(v * 17 + u * 5), 6, 10); b.box('canvas', [0.42, 0.1, 0.26], [0, 0.02, -0.78], loose); } else b.cyl(tone, 0.15, 0.15, 0.6, [-0.3, 0.17, 0.5], 12, { r: [0, 0, -PI / 2] }); }); }

function roadHead(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  b.group('m2_truck', -70.6, t.heightAt(-70.6, 167), 167, 0.5, () => truck(b)); fp.push({ x: -70.6, z: 167, w: 2.5, d: 7, yaw: 0.5, kind: 'military' });
  b.group('m2_board', -67.2, t.heightAt(-67.2, 150.5), 150.5, 0.5, () => { for (const x of [-0.85, 0.85]) b.box('planks', [0.1, 2.1, 0.1], [x, -0.1, 0]); b.box('planks', [2, 0.95, 0.05], [0, 1.0, 0], loose); b.sign(['KUHASA MEADOW', 'GRAZING CLOSED UNTIL FURTHER NOTICE', 'KEEP TO THE TRAIL'], 1.9, 0.85, [0, 1.47, 0.035], 0); });
  for (let i = 0; i < 9; i++) b.group('m2_kerb', -75 + i * 3, t.heightAt(-75 + i * 3, 176 + Math.sin(i) * 0.6), 176 + Math.sin(i) * 0.6, i, () => stone(b, [0, 0.12, 0], [0.4 + (i % 3) * 0.1, 0.28, 0.34], i));
}
function trail(b: StructureBuilder, t: TerrainData) {
  b.group('m2_cairn', -91.4, t.heightAt(-91.4, 103.2), 103.2, 0.3, () => cairn(b, 1.7));
  // an old survey stone, set by somebody who measured this valley long before
  b.group('m2_survey', -87.4, t.heightAt(-87.4, 101.4), 101.4, 0.35, () => { b.box('concrete', [0.34, 0.72, 0.34], [0, -0.1, 0]); b.box('concrete', [0.26, 0.05, 0.26], [0, 0.62, 0], loose); b.sign(['HW 3', '1979'], 0.27, 0.27, [0, 0.4, 0.176], 0, 'stone'); });
  for (const [i, x, z, h] of [[0, -76, 122, 0.7], [1, -70.4, 78, 0.8], [2, -4, 41, 0.7], [3, 60, 26, 0.8], [4, -78.5, 25, 0.7], [5, -74, -50, 0.8], [6, 34, -58, 0.7], [7, -126, 30, 0.7], [8, 30, -112, 0.7]] as const) b.group('m2_marks', x, t.heightAt(x, z), z, i, () => cairn(b, h, false));
}
function camp(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  const y = (x: number, z: number) => t.heightAt(x, z);
  b.group('m2_tentA', -48, y(-48, 49.5), 49.5, 0.9, () => patrolTent(b, 2.3, 2.9, 1.35, 0)); b.group('m2_tentB', -42.6, y(-42.6, 54), 54, 0.15, () => patrolTent(b, 2.3, 2.9, 1.35, 0.95)); b.group('m2_tentC', -35.8, y(-35.8, 53), 53, -0.35, () => patrolTent(b, 2.3, 2.9, 1.35, 0.2)); for (const [x, z] of [[-48, 49.5], [-42.6, 54], [-35.8, 53]]) fp.push({ x, z, w: 2.3, d: 2.9, yaw: 0, kind: 'military' });
  b.group('m2_awning', -46.6, y(-46.6, 41), 41, 0.35, () => awning(b, 4, 2.8, 2.15, 1.35));
  // five bedrolls were laid out for the night, under a second sheet
  b.group('m2_beds', -37.8, y(-37.8, 37.6), 37.6, -0.1, () => { awning(b, 5.6, 2.9, 2.2, 1.3); const T: MatName[] = ['fieldgreen', 'olive', 'canvas', 'fieldgreen', 'cloth_blue']; for (let i = 0; i < 5; i++) bedroll(b, -2.1 + i * 1.02, 0.02 + (i % 2) * 0.08, (i - 2) * 0.03, i !== 1, T[i]); });
  b.group('m2_line', -34, y(-34, 48), 48, 0.6, () => { for (const x of [-1.6, 1.6]) b.cyl('bark', 0.03, 0.04, 1.8, [x, 0, 0], 6); b.bar('rope', [-1.6, 1.7, 0], [1.6, 1.62, 0], 0.008, 3); (['cloth_green', 'cloth_white'] as MatName[]).forEach((m, i) => b.geo(m, new THREE.PlaneGeometry(0.55, 0.75, 3, 3).translate(0, -0.38, 0), [-0.6 + i * 1.1, 1.66, 0], {}, false)); });
  // the aerial: its mast was pulled over and the wire coiled by somebody who took their time
  b.group('m2_aerial', -50.4, y(-50.4, 43.4), 43.4, 1.1, () => { b.bar('steel', [0, 0.04, 0], [0.3, 0.12, -5.6], 0.03, 7); for (const s of [-0.5, 0.5]) b.bar('steel', [0.27 + s, 0.12, -5.0], [0.27 - s * 0.2, 0.12, -5.0], 0.014, 5); for (let i = 0; i < 4; i++) b.geo('dark', new THREE.TorusGeometry(0.24 + i * 0.012, 0.012, 5, 22).rotateX(PI / 2), [1.0, 0.03 + i * 0.02, -0.6]); });
  b.group('m2_batteries', -44.5, y(-44.5, 39.2), 39.2, 0.2, () => { for (let i = 0; i < 5; i++) { b.box('dark', [0.11, 0.17, 0.22], [i * 0.16, 0, 0], loose); b.box('redlamp', [0.02, 0.012, 0.02], [i * 0.16 - 0.03, 0.17, -0.07], loose); } b.box('planks', [0.95, 0.03, 0.34], [0.32, -0.02, 0], loose); });
}
function gauge(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const y = t.heightAt(106, 8); fp.push({ x: 105, z: 6, w: 5.6, d: 4.8, yaw: 0, kind: 'military' }, { x: 112, z: 12, w: 2, d: 2, yaw: 0, kind: 'military' });
  b.group('m2_hut', 105, y, 6, 0, () => {
    b.box('stone', [6.2, 1.1, 5.4], [0, -1.02, 0]); b.box('floor', [5.4, 0.16, 4.6], [0, 0.08, 0]);
    b.at(0, 0.24, 0, 0, () => {
      b.room('stone', 5.6, 4.8, 2.35, 0.36, { w: [{ x: -0.9, w: 1.15, h: 2.05, kind: 'door', leaf: { id: 'gauge', label: 'Relay Hut', open: false, mat: 'planks' } }], s: [{ x: 0.7, w: 0.9, y: 1, h: 0.75, kind: 'window' }], n: [{ x: 0, w: 0.8, y: 1.1, h: 0.6, kind: 'window' }] });
      b.gable('corrugated', 5.6, 4.8, 1.0, 2.35, 0.45, 0.05); b.box('planks', [5.3, 0.06, 4.5], [0, 2.3, 0], loose);
      // the rack: older steel below, a new box above, and a paper drum that still turns
      b.box('steel', [0.9, 1.55, 0.5], [2.05, 0, -1.5]); for (let k = 0; k < 4; k++) b.box('dark', [0.8, 0.28, 0.02], [2.05, 0.12 + k * 0.35, -1.24], loose); b.box('screen', [0.05, 0.03, 0.02], [1.8, 1.32, -1.225], loose); b.box('redlamp', [0.03, 0.03, 0.02], [1.9, 1.32, -1.225], loose);
      b.sign(['LEVEL', '1  2  3  4  5  6'], 0.56, 0.17, [2.05, 0.95, -1.226], 0, 'tag'); b.cyl('white', 0.11, 0.11, 0.42, [1.85, 1.67, -1.5], 18, { r: [0, 0, -PI / 2] });
      b.box('planks', [1.5, 0.04, 0.28], [-1.4, 1.35, -1.9], loose); for (let i = 0; i < 5; i++) b.box(i % 2 ? 'clay' : 'fieldgreen', [0.07, 0.3, 0.22], [-2 + i * 0.1, 1.39, -1.9], loose);
      b.bar('dark', [1.65, 0.05, -1.3], [0.2, 0.03, -1.9], 0.02); b.bar('dark', [2.4, 1.5, -1.6], [2.62, 2.2, -1.7], 0.018); b.box('lamp', [0.1, 0.1, 0.1], [-0.4, 1.86, 0.6], loose);
    });
    b.sign(['GAUGE 2', 'DO NOT DISCONNECT'], 0.9, 0.34, [-2.82, 2.0, 1.9], -PI / 2, 'stencil');
  });
  b.group('m2_mast', 112, y, 12, 0.2, () => { latticeMast(b, 14); for (const [h, yaw] of [[9.5, 0.6], [11.5, 3.4]]) b.at(0, h, 0, yaw, () => { b.bar('steel', [0, 0, 0], [0, 0, 1.5], 0.025, 5); for (let i = 0; i < 6; i++) b.bar('steel', [-0.5 + i * 0.05, 0, 0.35 + i * 0.22], [0.5 - i * 0.05, 0, 0.35 + i * 0.22], 0.012, 4); }); });
  for (const [x, z] of [[-9, 8], [8, 8], [2, -11]]) sagWire(wires, [112, y + 11, 12], [112 + x, t.heightAt(112 + x, 12 + z), 12 + z], 0.25);
  sagWire(wires, [112, y + 7, 12], [107.4, y + 3.2, 7.6], 0.5);
  b.group('m2_solar', 100.6, y, 12.4, 0.5, () => { for (const x of [-0.8, 0.8]) b.box('steel', [0.05, 1.1, 0.05], [x, 0, 0]); b.box('solar', [2.0, 0.04, 1.1], [0, 1.1, 0], { solid: false, r: [0.6, 0, 0] }); b.box('steel', [2.06, 0.03, 1.16], [0, 1.07, 0], { solid: false, r: [0.6, 0, 0] }); });
  // the line that comes up from below: armoured, old, and mended with new clamps
  const line: [number, number][] = [[102.4, 3.6], [99.4, 0.4], [97, -5], [97.6, -12], [99, -20], [98, -28]]; b.group('m2_cable', 0, 0, 0, 0, () => { for (let i = 1; i < line.length; i++) { const [ax, az] = line[i - 1], [bx, bz] = line[i]; b.bar('dark', [ax, t.heightAt(ax, az) + 0.05, az], [bx, t.heightAt(bx, bz) + 0.05, bz], 0.045, 7); b.box('steel', [0.16, 0.12, 0.16], [bx, t.heightAt(bx, bz), bz], loose); } });
}
function bridge(b: StructureBuilder, t: TerrainData, wires: Wire[]) {
  const x = -12, s = STREAM(x), S = s + 15.5, N = s - 15.5, ys = t.heightAt(x, S), yn = t.heightAt(x, N), W = 0.75;
  for (const [z, y] of [[S, ys], [N, yn]] as const) b.group('m2_bridge', x, y, z, 0, () => { for (const k of [-W - 0.12, W + 0.12]) { b.box('stone', [0.7, 1.2, 0.9], [k, -0.5, 0]); b.box('bark', [0.24, 2.7, 0.24], [k, 0.4, 0]); } b.box('bark', [2.2, 0.2, 0.2], [0, 2.9, 0], loose); });
  // the deck still hangs from the southern towers and lies down the bank; the northern ends were cut
  const deck = Array.from({ length: 19 }, (_, i) => { const f = i / 18, z = S - 0.4 - f * 9.5; return [z, Math.max(t.heightAt(x, z) + 0.12, ys + 0.15 - f * f * 9.5)] as const; });
  b.group('m2_deck', 0, 0, 0, 0, () => { deck.forEach(([z, y], i) => { if (i % 7 === 5) return; const n = deck[Math.min(i + 1, deck.length - 1)], tilt = Math.atan2(y - n[1], z - n[0] || 1); b.box('planks', [1.45, 0.05, 0.34], [x + Math.sin(i * 7) * 0.05, y, z], { solid: false, r: [tilt, Math.sin(i * 3) * 0.05, i > 12 ? 0.12 : 0] }); }); });
  for (const k of [-W, W]) { for (let i = 1; i < deck.length; i++) sagWire(wires, [x + k, deck[i - 1][1] + 0.06, deck[i - 1][0]], [x + k, deck[i][1] + 0.06, deck[i][0]], 0.01); sagWire(wires, [x + k, ys + 3.1, S], [x + k * 1.6, t.heightAt(x, S + 6), S + 6], 0.1); sagWire(wires, [x + k, ys + 3.1, S], [x + k, deck[9][1] + 0.9, deck[9][0]], 0.4); sagWire(wires, [x + k, yn + 3.1, N], [x + k * 1.6, t.heightAt(x, N - 6), N - 6], 0.1); sagWire(wires, [x + k, yn + 3.1, N], [x + k * 1.3, yn + 0.2, N + 1.2], 0.05); }
  // herders ring this before they bring animals across
  b.group('m2_bell', x + 1.9, ys, S + 0.4, 0, () => { b.box('bark', [0.12, 1.75, 0.12], [0, 0, 0]); b.box('bark', [0.5, 0.09, 0.09], [-0.2, 1.68, 0], loose); b.cyl('clay', 0.05, 0.13, 0.2, [-0.36, 1.38, 0], 14); b.cyl('steel', 0.02, 0.02, 0.1, [-0.36, 1.32, 0], 6); b.bar('rope', [-0.36, 1.34, 0], [-0.36, 0.95, 0], 0.008, 4); });
}
/** The stream, much too small for its bed, and the boards that measure it. */
function stream(b: StructureBuilder, t: TerrainData) {
  const g = new THREE.BufferGeometry(), P: number[] = [], U: number[] = [], I: number[] = []; let len = 0, n = 0;
  for (let x = -198; x <= 198; x += 2) {
    const z = STREAM(x), dx = 1, dz = STREAM(x + 1) - z, l = Math.hypot(dx, dz), w = 1.15 + 0.45 * Math.sin(x * 0.21) + 0.25 * Math.sin(x * 0.57), low = Math.min(t.heightAt(x, z), t.heightAt(x + (dz / l) * w * 0.6, z - (dx / l) * w * 0.6), t.heightAt(x - (dz / l) * w * 0.6, z + (dx / l) * w * 0.6)) + 0.13; len += 2 * l;
    for (const s of [-1, 1]) { P.push(x - (dz / l) * w * s, low, z + (dx / l) * w * s); U.push((s + 1) / 2, len / 3); } if (n++) { const k = n * 2 - 4; I.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); b.group('m2_stream', 0, 0, 0, 0, () => b.geo('water', g, [0, 0, 0], {}, false));
  const r = mulberry32(61); for (let i = 0; i < 620; i++) { const x = -190 + r() * 380, side = (r() - 0.5) * 11, z = STREAM(x) + side, k = 0.13 + r() ** 3 * 0.5; if (Math.abs(side) < 1.2 && r() > 0.25) continue; b.group(`m2_bed${Math.floor((x + 200) / 50)}`, x, t.heightAt(x, z), z, r() * 6, () => stone(b, [0, k * 0.25, 0], [k * (1 + r() * 0.5), k * 0.62, k], i)); }
  const board = (x: number, dz: number, mark: string) => { const z = STREAM(x) + dz; b.group('m2_board_w', x, t.heightAt(x, z), z, 0, () => { b.box('planks', [0.18, 2.5, 0.06], [0, -0.2, 0]); b.sign([mark, '9', '8', '7', '6', '5', '4', '3', '2', '1'], 0.17, 2.1, [0, 1.2, 0.035], 0, 'gauge'); b.sign([mark, '9', '8', '7', '6', '5', '4', '3', '2', '1'], 0.17, 2.1, [0, 1.2, -0.035], PI, 'gauge'); }); };
  board(-82.6, 0.7, 'W'); board(-7.8, 0.8, 'B'); board(59.8, 0.8, 'E');
}
function settlement(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const y = t.heightAt(-22, -104); fp.push({ x: -22, z: -104, w: 9.4, d: 7, yaw: 0, kind: 'civil' });
  b.group('m2_clinic', -22, y, -104, 0, () => {
    b.box('stone', [10, 1.2, 7.6], [0, -1.02, 0]); b.box('floor', [9.2, 0.14, 6.8], [0, 0.16, 0]);
    b.at(0, 0.3, 0, 0, () => {
      b.room('stone', 9.4, 7, 2.55, 0.4, { s: [{ x: -1.5, w: 1.2, h: 2.1, kind: 'door', leaf: { id: 'clinic_front', label: 'Health Post', open: false, mat: 'planks' } }, { x: -3.4, w: 0.95, y: 0.95, h: 0.95, kind: 'window' }, { x: 2.7, w: 0.95, y: 0.95, h: 0.95, kind: 'window' }], n: [{ x: 1.6, w: 1.1, h: 2.05, kind: 'door', leaf: { id: 'clinic_back', label: 'Back Door', open: false, mat: 'planks' } }, { x: -2.6, w: 0.8, y: 1.15, h: 0.7, kind: 'window' }], e: [{ x: 0.4, w: 0.85, y: 1.05, h: 0.8, kind: 'window' }] });
      b.at(0.7, 0, 0, PI / 2, () => b.wall('planks', 6.2, 2.5, 0.08, [{ x: -1.2, w: 1.15, h: 2.05, kind: 'door' }]));
      b.gable('slate', 9.4, 7, 1.7, 2.55, 0.6, 0.14); b.box('planks', [9.2, 0.07, 6.8], [0, 2.5, 0], loose); for (let i = 0; i < 6; i++) b.box('bark', [0.14, 0.16, 6.7], [-4 + i * 1.6, 2.36, 0], loose);
      // ward: mattress, blanket, drip stand, curtain, chart
      b.box('canvas', [0.84, 0.13, 1.85], [3.1, 0.42, -1.2], loose); b.sheetAt('fieldgreen', [3.1, 0.59, -0.95], 0.98, 1.35, (u, v) => 0.02 * Math.sin(v * 9 + u * 4) + (0.17 + 0.1 * Math.exp(-(((v - 0.86) / 0.13) ** 2))) * Math.max(0, Math.sin(u * PI)) ** 0.7); b.box('cloth_white', [0.5, 0.1, 0.32], [3.1, 0.56, -1.95], loose);
      b.cyl('steel', 0.012, 0.012, 1.75, [2.35, 0, -2.0], 6); b.bar('steel', [2.22, 1.75, -2.0], [2.48, 1.75, -2.0], 0.01, 4); b.box('white', [0.09, 0.17, 0.03], [2.46, 1.55, -2.0], loose);
      b.sheetUp('cloth_white', [3.35, 1.95, 0.15], 1.3, 1.45, 0); b.bar('steel', [2.5, 1.97, 0.15], [4.25, 1.97, 0.15], 0.012, 5);
      b.sign(['HEALTH POST KUHASA', 'OPEN MAY TO OCTOBER', 'BOIL THE WATER', 'BRING THE CHILD, NOT ONLY THE CARD'], 1.15, 0.62, [-3.0, 1.55, -3.075], 0, 'board'); b.box('lamp', [0.1, 0.1, 0.1], [-2.6, 2.05, -0.4], loose); b.bar('rope', [-2.6, 2.15, -0.4], [-2.6, 2.4, -0.4], 0.008, 3);
      b.cyl('steel', 0.07, 0.07, 2.4, [-2.8, 0.85, 2.75], 9);
    });
    b.box('stone', [2, 0.2, 1.1], [-1.5, 0, 4.0]); b.box('stone', [1.7, 0.2, 1.0], [-1.6, 0, -3.95]); b.box('stone', [0.55, 1.5, 0.55], [-2.8, 3.4, -2], loose); b.box('painted_wood', [1.5, 0.15, 0.18], [-1.5, 2.5, 3.55], loose);
    b.box('planks', [1.7, 0.5, 0.05], [-3.4, 2.36, 3.6], loose); b.sign(['HEALTH POST', 'KUHASA'], 1.6, 0.44, [-3.4, 2.61, 3.63], 0, 'board');
    b.at(5.05, 0, 0.6, PI / 2, () => { for (let r = 0; r < 6; r++) for (let i = 0; i < 12; i++) b.cyl('bark', 0.065, 0.075, 0.5, [-1.1 + i * 0.19 + (r % 2) * 0.09, 0.08 + r * 0.135, -0.05], 6, { r: [PI / 2, 0, 0] }); b.solid([2.4, 0.9, 0.5], [0, 0, 0.15]); });
  });
  b.group('m2_power', -12.4, t.heightAt(-12.4, -108.6), -108.6, 0, () => { b.cyl('bark', 0.07, 0.1, 5.4, [0, -0.2, 0], 8, { solid: true }); b.bar('steel', [0, 5.1, 0], [0, 7.4, 0], 0.02, 5); b.bar('steel', [-0.5, 6.4, 0], [0.5, 6.4, 0], 0.012, 4); b.box('lamp', [0.16, 0.1, 0.16], [0, 4.9, 0.15], loose); }); sagWire(wires, [-12.4, t.heightAt(-12.4, -108.6) + 4.7, -108.6], [-17.2, y + 2.9, -105.5], 0.25);
  const H = [[-41, -108, 7, 5.6, 1, 0.12, 2], [-52, -103, 6.4, 5.2, 1, 0.7, 4], [-8, -98, 6.6, 5.4, 1, -0.5, 3], [-46, -92, 5.6, 4.8, 1, 1.9, 6]] as const;
  H.forEach(([x, z, w, d, f, yaw, seed], i) => { const gy = Math.min(...[[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([p, q]) => t.heightAt(x + (p * w) / 2.4, z + (q * d) / 2.4))); b.group(`m2_h${i}`, x, gy + 0.15, z, yaw, () => { house(b, w, d, f, seed); houseDetails(b, w, d, f, seed); }); fp.push({ x, z, w, d, yaw, kind: 'civil' }); });
  // pens and terraces: the low walls that make a way in
  const pen = (pts: [number, number][], n: string) => { for (let i = 1; i < pts.length; i++) terraceWall(b, t, ...pts[i - 1], ...pts[i], n); }; pen([[-40, -84], [-26, -83], [-25.5, -76]], 'm2_penA'); pen([[-41, -78], [-41, -70], [-26, -69.5]], 'm2_penA'); pen([[-18, -114], [-32, -115.5], [-46, -115]], 'm2_penB'); pen([[-61, -108], [-61.5, -96], [-58, -88]], 'm2_penC'); pen([[-3, -106], [2, -98], [1, -88]], 'm2_penD');
  for (const [x, z, yaw] of [[-36.4, -103.4, 1.5], [-14.6, -95.4, 0.2], [-55.4, -97.8, 0.8]]) b.group('m2_wood', x, t.heightAt(x, z), z, yaw, () => woodStack(b));
  for (const [x, z, s] of [[-31.6, -78.6, 1], [-33.4, -76.4, 0.8], [-57, -99.8, 0.8]]) b.group('m2_hay', x, t.heightAt(x, z), z, x, () => { b.cyl('hay', 0.95 * s, 1.15 * s, 1.1 * s, [0, 0, 0], 14); b.cyl('hay', 0.05, 1.2 * s, 1.15 * s, [0, 1.1 * s, 0], 14); b.solid([1.9 * s, 1.9 * s, 1.9 * s], [0, 0, 0]); });
  const top = (x: number, z: number, h: number): V3 => [x, t.heightAt(x, z) + h, z]; b.group('m2_pole', -34.6, t.heightAt(-34.6, -95), -95, 0, () => { cairn(b, 0.9, false); b.cyl('bark', 0.05, 0.08, 6, [0, 0, 0], 7); }); bunting(b, wires, top(-34.6, -95, 5.9), top(-25, -100.6, 3.4), 'm2_flags');
}
function lookout(b: StructureBuilder, t: TerrainData) {
  const y = t.heightAt(-120, -58);
  b.group('m2_lookout', -120, y, -58, 0, () => {
    const ring = (n: number, a0: number, a1: number, h: number) => { for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / (n - 1); for (let k = 0; k < h; k++) stone(b, [Math.cos(a) * 3.1 + Math.sin(i * 3 + k) * 0.05, 0.13 + k * 0.21, Math.sin(a) * 2.7], [0.34 + ((i + k) % 3) * 0.05, 0.15, 0.27], a + k); b.at(Math.cos(a) * 3.1, 0, Math.sin(a) * 2.7, -a + PI / 2, () => b.solid([0.7, h * 0.21, 0.4], [0, 0, 0])); } };
    ring(26, -1.5, 1.0, 4); ring(16, 1.9, 3.5, 5);
    b.at(-1.6, 0, -0.6, 0.5, () => { b.sheet('net', 3.8, 3.2, (u, v) => 2.2 - (v < 0.5 ? (0.5 - v) * 0.9 : 0) - Math.sin(u * PI) * -0.1 - (u - 0.5) ** 2 * 1.4, 12, 8); for (const [px, pz] of [[-1.4, -1.1], [1.4, -1.1], [-1.4, 1.2], [1.4, 1.2]]) b.cyl('bark', 0.025, 0.03, 1.95, [px, 0, pz], 6); }); bedroll(b, -1.7, -0.7, 0.5, true, 'olive');
  });
}
function oldWorks(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  const y = t.heightAt(62, -118); fp.push({ x: 62, z: -120, w: 9, d: 5, yaw: 0, kind: 'military' });
  b.group('m2_works', 62, y, -120, 0, () => {
    b.box('concrete', [9.4, 0.7, 5.4], [0, -0.62, 0]); b.at(0, 0, -2.4, 0, () => b.wall('stone', 9, 2.5, 0.35)); b.at(-4.4, 0, 0, PI / 2, () => b.wall('stone', 4.6, 2.5, 0.35)); b.at(4.4, 0, -1.3, PI / 2, () => b.wall('stone', 2.2, 1.3, 0.35));
    for (const x of [-4.2, -1.4, 1.4]) b.box('steel', [0.12, 2.6, 0.12], [x, 0, 2.3]); b.box('corrugated', [6.2, 0.05, 5.6], [-1.6, 2.58, 0], { r: [0.06, 0, 0.02] }); b.box('corrugated', [3.4, 0.05, 4.8], [3.4, 0.9, 0.5], { solid: false, r: [0.1, 0.15, -0.5] });
    b.sign(['HW STORES', 'KEY OUT BEFORE'], 1.5, 0.5, [-2.6, 1.85, -2.215], 0, 'stencil'); for (let i = 0; i < 4; i++) stone(b, [3.6 + i * 0.5, 0.15, 1.4 + (i % 2) * 0.5], [0.36, 0.22, 0.28], i);
  });
}
function halt(b: StructureBuilder, t: TerrainData) { b.group('m2_halt', 33.4, t.heightAt(33.4, -34.6), -34.6, 0.7, () => awning(b, 3.4, 2.4, 2.0, 1.2)); for (const [x, z, s] of [[40.5, -31.4, 1], [44.6, -36.2, 0.8]]) b.group('m2_halt', x, t.heightAt(x, z), z, s, () => { for (let i = 0; i < 5; i++) stone(b, [(i - 2) * 0.55 * s, 0.25, Math.sin(i) * 0.15], [0.45 * s, 0.42 + (i % 2) * 0.12, 0.4], i); b.solid([2.8 * s, 0.95, 0.7], [0, 0, 0]); }); }

/** Everything that was built, dropped or grown in Kuhasa Meadow. */
export function buildKuhasa(t: TerrainData): WorldLayout {
  const b = new StructureBuilder(), wires: Wire[] = [], coils: Coil[] = [], footprints: Footprint[] = [];
  roadHead(b, t, footprints); trail(b, t); camp(b, t, footprints); gauge(b, t, wires, footprints); bridge(b, t, wires); stream(b, t); settlement(b, t, wires, footprints); lookout(b, t); oldWorks(b, t, footprints); halt(b, t);
  const keep = [{ x: 34, z: -35, r: 9 }, { x: -12, z: STREAM(-12), r: 18 }, { x: -40, z: 46, r: 17 }, { x: 98, z: -12, r: 5 }], all = scatter(t, { seed: 20261, trees: 420, stray: 0.006, treeline: 96, rocks: 420, tries: [9000, 5200], models: ['rock_07', 'namaqualand_boulder_02', 'rock_09', 'namaqualand_boulder_05', 'namaqualand_boulder_04'], open: [{ x: -30, z: -98, r: 44 }] });
  for (const [x, z, yaw, s] of [[-124, -66, 1.2, 1.5], [-20, 116, -1.4, 2.1], [-112, 118, 1.1, 1.9], [136, -40, -1.4, 2], [90, -86, -0.8, 1.6], [-112, 20, 1.3, 1.5]]) all.rocks.push({ x, y: t.heightAt(x, z) - 1, z, model: 'rock_face_01', yaw, tilt: 0, s });
  const clear = (o: { x: number; z: number }) => !keep.some((k) => Math.hypot(o.x - k.x, o.z - k.z) < k.r); return assemble(t, { builder: b, trees: all.trees.filter(clear), rocks: all.rocks.filter(clear), wires, coils, footprints }, PROPS_02, FLOORS);
}
