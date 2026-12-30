import { PROPS, type PropDef } from '../../data/world/props';
import { mulberry32 } from '../../utils/math';
import * as THREE from 'three';
import { StructureBuilder, type ColliderDef, type MatName } from './StructureBuilder';
import { buildJunction, buildRange, JUNCTION_CLEAR } from './junction';
import { commsDetails, fobDetails, houseDetails, observationDetails, roadDetails, villageDetails, type Coil } from './details';
import type { TerrainData } from './terrainData';

export interface TreeInst { x: number; y: number; z: number; s: number; yaw: number; kind: number }
export interface RockInst { x: number; y: number; z: number; s: number; yaw: number; tilt: number; model: RockModel }
export type RockModel = 'rock_07' | 'rock_09' | 'namaqualand_boulder_02' | 'namaqualand_boulder_04' | 'namaqualand_boulder_05' | 'rock_moss_set_01' | 'rock_face_01'
export interface PlacedProp extends PropDef { gy: number }
export interface Wire { a: THREE.Vector3; b: THREE.Vector3; sag: number }
export interface Footprint { x: number; z: number; w: number; d: number; yaw: number; kind: 'military' | 'civil' }

export interface WorldLayout {
  builder: StructureBuilder; colliders: ColliderDef[]; trees: TreeInst[]; rocks: RockInst[]; props: PlacedProp[]; wires: Wire[]; coils: Coil[]; footprints: Footprint[];
}

const PI = Math.PI;

export function truck(b: StructureBuilder) { // original 6x6 utility truck, nose towards -Z
  b.box('dark', [1.0, 0.24, 6.6], [0, 0.78, 0.1], { solid: false });
  for (const x of [-0.98, 0.98]) for (const z of [-2.25, 1.35, 2.6]) {
    b.cyl('rubber', 0.52, 0.52, 0.34, [x + 0.17, 0.52, z], 18, { r: [0, 0, PI / 2] });
    b.cyl('olive', 0.26, 0.26, 0.36, [x + 0.18, 0.52, z], 12, { r: [0, 0, PI / 2] });
  }
  b.box('olive', [2.2, 0.85, 1.35], [0, 0.95, -2.75], { solid: false }); b.box('olive', [2.36, 0.1, 1.5], [0, 1.78, -2.7], { solid: false });
  for (let i = -4; i <= 4; i++) b.box('dark', [0.07, 0.5, 0.05], [i * 0.17, 1.15, -3.44], { solid: false });
  b.box('dark', [2.4, 0.22, 0.2], [0, 0.72, -3.55], { solid: false });
  for (const x of [-0.88, 0.88]) { b.cyl('lamp', 0.13, 0.13, 0.06, [x, 1.38, -3.4], 12, { r: [-PI / 2, 0, 0] }); b.box('olive', [0.5, 0.08, 1.3], [x * 1.12, 1.12, -2.3], { solid: false }); }
  b.box('olive', [2.3, 0.75, 1.5], [0, 1.05, -1.35], { solid: false }); b.box('olive', [2.3, 0.1, 1.6], [0, 2.62, -1.3], { solid: false });
  for (const x of [-1.1, 1.1]) { b.box('olive', [0.09, 0.85, 0.12], [x, 1.8, -2.02], { solid: false }); b.box('olive', [0.09, 0.85, 0.12], [x, 1.8, -0.65], { solid: false }); b.box('glass', [0.03, 0.8, 1.25], [x, 1.82, -1.34], { solid: false }); b.box('dark', [0.1, 0.34, 0.2], [x * 1.24, 1.95, -2.05], { solid: false }); }
  b.box('glass', [2.1, 0.82, 0.03], [0, 1.82, -2.04], { solid: false }); b.box('olive', [2.3, 0.85, 0.08], [0, 1.8, -0.6], { solid: false });
  b.box('olive', [2.4, 0.12, 4], [0, 1.12, 1.6], { solid: false });
  for (const x of [-1.17, 1.17]) b.box('olive', [0.07, 0.55, 4], [x, 1.24, 1.6], { solid: false });
  b.box('olive', [2.4, 0.55, 0.07], [0, 1.24, 3.58], { solid: false });
  const c = new THREE.CylinderGeometry(1.2, 1.2, 4, 14, 1, false, -PI / 2, PI).rotateX(-PI / 2);
  b.geo('canvas', c, [0, 1.75, 1.6], { s: [1, 0.95, 1] });
  for (const x of [-1.18, 1.18]) b.box('canvas', [0.05, 0.35, 4], [x, 1.62, 1.6], { solid: false });
  b.solid([2.4, 2.7, 7.2], [0, 0, 0]);
}

function quonset(b: StructureBuilder, r: number, len: number) { // arched prefab hut along Z
  b.box('concrete', [r * 2 + 0.6, 0.18, len + 0.8], [0, 0, 0]);
  const g = new THREE.CylinderGeometry(r, r, len, 22, 1, true, -PI / 2, PI).rotateX(-PI / 2);
  b.geo('corrugated', g, [0, 0.16, 0]);
  for (let i = 0; i <= 4; i++) b.geo('steel', new THREE.TorusGeometry(r + 0.02, 0.045, 5, 22, PI), [0, 0.16, -len / 2 + (i * len) / 4]);
  for (const s of [-1, 1]) {
    b.geo('corrugated', new THREE.CircleGeometry(r - 0.02, 22, 0, PI), [0, 0.16, s * (len / 2 - 0.12)], { r: [0, s > 0 ? 0 : PI, 0] });
    b.box('olive', [1.05, 2.05, 0.1], [0, 0.18, s * (len / 2 - 0.06)], { solid: false }); b.box('dark', [0.06, 0.16, 0.16], [0.4, 1.15, s * len / 2], { solid: false });
    b.box('glass', [0.7, 0.5, 0.05], [-r * 0.55, 1.1, s * (len / 2 - 0.08)], { solid: false }); b.box('lamp', [0.3, 0.12, 0.14], [0, 2.4, s * (len / 2 - 0.02)], { solid: false });
  }
  b.solid([r * 1.94, r * 0.62, len], [0, 0, 0]); b.solid([r * 1.45, r * 0.95, len], [0, 0, 0]);
}

export function tent(b: StructureBuilder, w: number, len: number) {
  const wall = 1.3, h = 2.5;
  const roof = (s: number) => { const g = new THREE.BoxGeometry(Math.hypot(w / 2 + 0.2, h - wall), 0.05, len + 0.2); b.geo('canvas', g, [(s * (w / 2 + 0.2)) / 2, (wall + h) / 2 - 0.02, 0], { r: [0, 0, -s * Math.atan2(h - wall, w / 2 + 0.2)] }); };
  roof(1); roof(-1);
  for (const s of [-1, 1]) {
    b.box('canvas', [0.05, wall, len], [(s * w) / 2, 0, 0], { solid: false });
    const sh = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, wall], [0, h], [-w / 2, wall]].map(([x, y]) => new THREE.Vector2(x, y)));
    b.geo('canvas', new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }), [0, 0, (s * len) / 2 - 0.025]);
    b.box('dark', [0.9, 1.9, 0.07], [0, 0, (s * len) / 2], { solid: false });
    for (const k of [-1, 0, 1]) b.bar('rope', [(s * w) / 2, wall, (k * len) / 2.2], [s * (w / 2 + 1.1), 0, (k * len) / 2.2], 0.012, 4);
  }
  b.solid([w, 1.9, len], [0, 0, 0]);
}

export function watchtower(b: StructureBuilder, h: number) {
  for (const x of [-1.25, 1.25]) for (const z of [-1.25, 1.25]) { b.box('planks', [0.2, h, 0.2], [x, 0, z]); b.box('planks', [0.12, 2.1, 0.12], [x * 0.96, h, z * 0.96], { solid: false }); }
  for (const s of [-1.25, 1.25]) for (let y = 0.4; y + 2 < h; y += 2) { b.bar('planks', [-1.25, y, s], [1.25, y + 2, s], 0.05); b.bar('planks', [s, y + 2, -1.25], [s, y, 1.25], 0.05); }
  b.box('planks', [3.1, 0.14, 3.1], [0, h - 0.14, 0]);
  for (const [x, z, yaw] of [[0, 1.35, 0], [0, -1.35, 0], [1.35, 0, PI / 2], [-1.35, 0, PI / 2]]) b.sandbags(2.7, 5, [x, h, z], yaw);
  b.gable('corrugated', 3.1, 3.1, 0.7, h + 2.1, 0.35, 0.05, null);
  for (let y = 0.3; y < h + 0.8; y += 0.32) b.box('planks', [0.5, 0.04, 0.06], [0, y, 1.62], { solid: false });
  for (const x of [-0.27, 0.27]) b.box('planks', [0.06, h + 1, 0.07], [x, 0, 1.62], { solid: false });
  b.box('lamp', [0.34, 0.26, 0.2], [0, h + 1.75, 1.6], { solid: false });
}

export function house(b: StructureBuilder, w: number, d: number, floors: number, seed: number) {
  const h1 = 2.5, wallH = floors * 2.5;
  b.box('stone', [w + 0.5, 1.1, d + 0.5], [0, -0.85, 0]);
  b.box('stone', [w, h1, d], [0, 0.2, 0]);
  if (floors > 1) { b.box(seed % 2 ? 'limewash' : 'weatherboard', [w - 0.1, 2.5, d - 0.1], [0, h1 + 0.2, 0]); b.box('planks', [w + 0.1, 0.16, d + 0.1], [0, h1 + 0.12, 0], { solid: false });
    b.box('planks', [w, 0.1, 1.15], [0, h1 + 0.16, d / 2 + 0.55]); // balcony
    for (let i = 0; i <= 6; i++) b.box('planks', [0.07, 0.9, 0.07], [-w / 2 + (i * w) / 6, h1 + 0.26, d / 2 + 1.06], { solid: false });
    b.box('planks', [w, 0.08, 0.1], [0, h1 + 1.12, d / 2 + 1.06], { solid: false }); for (const s of [-1, 1]) b.box('planks', [0.16, h1 + 0.5, 0.16], [(s * w) / 2.05, -0.3, d / 2 + 1.03]); }
  const door = (x: number, y: number, z: number) => { b.box('planks', [1.15, 2.05, 0.12], [x, y, z], { solid: false }); b.box('dark', [0.95, 1.92, 0.14], [x, y, z], { solid: false }); b.box('planks', [0.86, 1.86, 0.17], [x, y, z], { solid: false }); b.box('steel', [0.05, 0.14, 0.24], [x + 0.32, y + 0.95, z], { solid: false }); };
  const win = (x: number, y: number, z: number, yaw = 0) => b.at(x, y, z, yaw, () => { b.box('painted_wood', [1.0, 1.05, 0.12], [0, 0, 0], { solid: false }); b.box('glass', [0.8, 0.85, 0.15], [0, 0.1, 0], { solid: false }); b.box('planks', [0.05, 0.85, 0.18], [0, 0.1, 0], { solid: false }); if (seed % 2) for (const s of [-1, 1]) b.box('painted_wood', [0.48, 0.95, 0.05], [s * 0.76, 0.05, 0.05], { solid: false, r: [0, s * -0.25, 0] }); });
  door(((seed % 3) - 1) * w * 0.22, 0.2, d / 2); win(w * 0.33 * (seed % 3 === 2 ? -1 : 1), 1.05, d / 2); win(0, 1.05, -d / 2);
  if (floors > 1) { win(-w / 4, h1 + 0.95, d / 2 - 0.03); win(w / 4, h1 + 0.95, d / 2 - 0.03); }
  win(w / 2, floors > 1 ? h1 + 0.95 : 1.05, 0, PI / 2); win(-w / 2, 1.05, 0, PI / 2);
  b.box('stone', [1.6, 0.2, 0.7], [((seed % 3) - 1) * w * 0.22, 0, d / 2 + 0.4]);
  b.gable('slate', w, d, d * 0.3, wallH + 0.2, 0.65, 0.14);
  b.box('stone', [0.55, 1.4, 0.55], [w * 0.28, wallH + d * 0.12, -d * 0.18], { solid: false });
}

export function sagWire(out: Wire[], a: [number, number, number], b: [number, number, number], sag: number) { out.push({ a: new THREE.Vector3(...a), b: new THREE.Vector3(...b), sag }); }

/** Dry-stone wall that follows the ground. */
export function terraceWall(b: StructureBuilder, t: TerrainData, x0: number, z0: number, x1: number, z1: number, n: string) { const steps = Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 2); for (let i = 0; i < steps; i++) { const f = (i + 0.5) / steps, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f; b.group(n, x, t.heightAt(x, z), z, Math.atan2(-(z1 - z0), x1 - x0), () => b.box('stone', [2.1, 1.25, 0.5], [0, -0.4, 0], { r: [0, Math.sin(i * 7) * 0.05, 0] })); } }
export function woodStack(b: StructureBuilder) { for (let r = 0; r < 5; r++) for (let i = 0; i < 9 - r; i++) b.cyl('bark', 0.1, 0.11, 1.1, [-0.9 + i * 0.22 + r * 0.11, 0.12 + r * 0.19, -0.55], 7, { r: [PI / 2, 0, 0] }); b.solid([2.1, 1, 1.1], [0, 0, 0]); }
/** A string of coloured cloths between two points. */
export function bunting(b: StructureBuilder, wires: Wire[], p: [number, number, number], q: [number, number, number], n: string) {
    const A = new THREE.Vector3(...p), B = new THREE.Vector3(...q), len = A.distanceTo(B); sagWire(wires, p, q, len * 0.07);
    b.group(n, 0, 0, 0, 0, () => { const mats: MatName[] = ['cloth_red', 'cloth_white', 'cloth_green', 'cloth_yellow', 'cloth_blue'], k = Math.floor(len / 0.55); for (let i = 1; i < k; i++) { const f = i / k, v = A.clone().lerp(B, f); v.y -= Math.sin(f * PI) * len * 0.07; b.geo(mats[i % 5], new THREE.PlaneGeometry(0.3, 0.36).translate(0, -0.18, 0), [v.x, v.y, v.z], { r: [0, Math.atan2(-(B.z - A.z), B.x - A.x), 0] }); } });
}
/** Four-legged steel mast with a lamp on top. */
export function latticeMast(b: StructureBuilder, H: number) {
    const r = (h: number) => 1.15 - (h / H) * 0.8; b.box('concrete', [3.2, 0.4, 3.2], [0, 0, 0]); b.solid([2, 6, 2], [0, 0, 0]);
    const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let h = 0; h < H; h += 2) for (let i = 0; i < 4; i++) { const [ax, az] = c[i], [cx, cz] = c[(i + 1) % 4], r0 = r(h), r1 = r(h + 2); b.bar('steel', [ax * r0, h + 0.3, az * r0], [ax * r1, h + 2.3, az * r1], 0.05, 4); b.bar('steel', [ax * r0, h + 0.3, az * r0], [cx * r1, h + 2.3, cz * r1], 0.025, 4); b.bar('steel', [ax * r1, h + 2.3, az * r1], [cx * r1, h + 2.3, cz * r1], 0.025, 4); }
    b.bar('steel', [0, H, 0], [0, H + 4, 0], 0.04, 5); b.box('redlamp', [0.22, 0.26, 0.22], [0, H + 0.4, 0], { solid: false });
}

function buildFob(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const y = t.heightAt(0, 61);
  // Perimeter of gabion bastions, gates on the main road
  const X = 38, Z0 = 27.5, Z1 = 94.5, GATE = 5;
  const hesco = (x0: number, z0: number, x1: number, z1: number, name: string) => b.group(name, 0, y, 0, 0, () => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 1.25), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    for (let i = 0; i < n; i++) {
      const f = (i + 0.5) / n, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, j = Math.sin(i * 91.7 + x0) * 0.04, gy = t.heightAt(x, z) - y;
      b.at(x, gy, z, yaw + j, () => {
        b.box('hesco', [1.2, 1.55, 1.15], [0, -0.1, 0], { solid: false }); b.box('steel', [1.24, 0.03, 1.19], [0, 0.72, 0], { solid: false }); b.box('steel', [1.24, 0.03, 1.19], [0, 1.42, 0], { solid: false });
        for (const s of [-0.61, 0.61]) b.box('steel', [0.03, 1.5, 0.03], [s, 0, 0.59], { solid: false });
        if (i % 3 === 0) b.box('steel', [0.05, 1.0, 0.05], [0, 1.4, 0], { solid: false });
      });
    }
    b.at((x0 + x1) / 2, 0, (z0 + z1) / 2, yaw, () => b.solid([len, 4.2, 1.15], [0, -1, 0]));
    for (const h of [1.75, 2.05, 2.35]) sagWire(wires, [x0, y + h, z0], [x1, y + h, z1], 0.02);
  });
  hesco(-X, Z1, -GATE, Z1, 'fob_wall_sw'); hesco(GATE, Z1, X, Z1, 'fob_wall_se'); hesco(-X, Z0, -GATE, Z0, 'fob_wall_nw'); hesco(GATE, Z0, X, Z0, 'fob_wall_ne');
  hesco(-X, Z0, -X, Z1, 'fob_wall_w'); hesco(X, Z0, X, Z1, 'fob_wall_e');

  // Gate house, boom barrier and sign
  b.group('fob_gate', 0, y, 0, 0, () => {
    b.at(7.6, 0, 97.4, 0, () => {
      b.box('concrete', [2.9, 0.15, 2.9], [0, 0, 0]);
      b.at(0, 0.15, 0, 0, () => b.room('planks', 2.6, 2.6, 2.4, 0.12, { w: [{ x: 0.55, w: 1.02, h: 2, kind: 'door', leaf: { id: 'gate', label: 'Gate House', open: false, mat: 'planks' } }, { x: -0.7, w: 0.8, y: 1, h: 0.9, kind: 'window' }], s: [{ x: 0, w: 1.6, y: 1, h: 0.9, kind: 'window' }], n: [{ x: 0, w: 1.4, y: 1, h: 0.9, kind: 'window' }] }));
      b.box('corrugated', [3.3, 0.08, 3.3], [0, 2.56, 0], { r: [0.05, 0, 0] });
    });
    b.box('concrete', [0.5, 1, 0.5], [4.6, 0, 97]); b.bar('white', [4.6, 1.05, 97], [2.6, 7.2, 97], 0.05, 8); b.bar('redlamp', [3.9, 3.2, 97], [3.4, 4.75, 97], 0.056, 8); b.box('dark', [0.3, 0.55, 0.3], [4.95, 0.6, 97], { solid: false });
    for (const s of [-1, 1]) { b.box('planks', [0.18, 3, 0.18], [s * 2.1 - 9.4, 0, 97.4]); b.sandbags(3.6, 6, [s * 6.6, 0, 101 - (s < 0 ? 0 : 0.8)], 0); }
    b.box('planks', [4.7, 1.7, 0.08], [-9.4, 1.25, 97.4], { solid: false }); b.sign(['FOB TRISHUL POINT', 'TASK FORCE VAJRADHAR', 'IDENTIFY YOURSELF AT THE BARRIER'], 4.5, 1.5, [-9.4, 2.1, 97.46], 0);
    b.sandbags(3, 5, [10.6, 0, 99.6], 0.5);
  });
  for (const [i, x, z, yaw] of [[0, -33, 89, 0], [1, 33, 89, 0], [2, 33, 33, PI], [3, -33, 33, PI]] as const) { b.group(`fob_tower${i}`, x, y, z, yaw, () => watchtower(b, 4.6)); fp.push({ x, z, w: 3, d: 3, yaw, kind: 'military' }); }

  // Command block (enterable) with the briefing room
  fp.push({ x: -20, z: 62, w: 12, d: 9, yaw: 0, kind: 'military' });
  b.group('fob_command', -20, y, 62, 0, () => {
    b.box('floor', [12.6, 0.16, 9.6], [0, 0, 0]);
    b.at(0, 0.16, 0, 0, () => {
      b.room('limewash', 12, 9, 3.1, 0.3, {
        e: [{ x: 0, w: 1.5, h: 2.25, kind: 'door', leaf: { id: 'command', label: 'Command Block', open: true, mat: 'steel' } }, { x: -2.8, w: 1.4, y: 1, h: 1.1, kind: 'window' }, { x: 2.8, w: 1.4, y: 1, h: 1.1, kind: 'window' }],
        s: [{ x: -3, w: 1.4, y: 1, h: 1.1, kind: 'window' }, { x: 2.5, w: 1.4, y: 1, h: 1.1, kind: 'window' }], n: [{ x: 3, w: 1.4, y: 1, h: 1.1, kind: 'window' }],
      }, 'olive');
      b.box('concrete', [12.7, 0.28, 9.7], [0, 3.1, 0]);
      for (const [w, d, x, z] of [[12.7, 0.2, 0, 4.75], [12.7, 0.2, 0, -4.75], [0.2, 9.3, 6.25, 0], [0.2, 9.3, -6.25, 0]]) b.box('concrete', [w, 0.45, d], [x, 3.38, z], { solid: false });
      b.box('concrete', [1.5, 0.14, 2.3], [6.9, 2.6, 0], { solid: false });
      // briefing table with terrain board
      b.box('planks', [2.9, 0.08, 1.5], [0, 0.82, 0], { solid: false }); b.solid([2.9, 0.9, 1.5], [0, 0, 0]);
      for (const x of [-1.3, 1.3]) for (const z of [-0.6, 0.6]) b.box('planks', [0.1, 0.82, 0.1], [x, 0, z], { solid: false });
      b.geo('mapboard', new THREE.PlaneGeometry(2.6, 1.25).rotateX(-PI / 2), [0, 0.91, 0], {}, false);
      for (const [x, z] of [[-0.7, 0.2], [0.55, -0.25], [0.9, 0.3]]) b.box('redlamp', [0.05, 0.1, 0.05], [x, 0.91, z], { solid: false });
      b.box('dark', [0.08, 1.7, 3.2], [-5.66, 0.95, 0], { solid: false }); b.sign(['SILENT VALLEY / COMMS LOSS TIMELINE', 'D-9  SONAPANI EVACUATED', 'D-6  RELAY HIMSHIKHAR SILENT', 'D-3  RECON TEAM KESTREL OVERDUE'], 3, 1.5, [-5.6, 1.8, 0], PI / 2, 'stencil');
      for (const x of [-3, 3]) { b.box('lamp', [1.3, 0.06, 0.2], [x, 2.98, 0], { solid: false }); }
    });
    b.sandbags(2.4, 6, [7.6, 0, -2.6], PI / 2); b.sandbags(2.4, 6, [7.6, 0, 2.6], PI / 2);
    b.bar('steel', [-4.5, 3.5, -3.6], [-4.5, 11, -3.6], 0.06, 6); for (const h of [8, 9.2, 10.4]) b.bar('steel', [-5.4, h, -3.6], [-3.6, h, -3.6], 0.02, 4);
    for (const [px, pz] of [[-6, -4.4], [-3, -4.4], [-4.5, -1]]) sagWire(wires, [-24.5, y + 10.6, 58.4], [-20 + px, y + 3.7, 62 + pz], 0.01);
    b.sign(['COMMAND BLOCK', 'BRIEFING ROOM'], 1.7, 0.5, [6.02, 2.82, 0], PI / 2, 'stencil');
  });

  for (const [i, z] of [[0, 45], [1, 61]] as const) { b.group(`fob_hut${i}`, 24, y, z, PI / 2, () => quonset(b, 3, 13)); fp.push({ x: 24, z, w: 13, d: 6, yaw: 0, kind: 'military' }); }
  for (const [i, x, z] of [[0, -17, 81], [1, -25, 81]] as const) { b.group(`fob_tent${i}`, x, y, z, 0, () => tent(b, 4.6, 7.5)); fp.push({ x, z, w: 4.6, d: 7.5, yaw: 0, kind: 'military' }); }
  b.group('fob_truck0', -15.5, y, 36, 0.06, () => truck(b)); b.group('fob_truck1', -20.5, y, 35.6, -0.04, () => truck(b));

  // Landing pad, flagpole, floodlights
  b.group('fob_pad', 0, y, 0, 0, () => {
    b.cyl('concrete', 7.6, 7.6, 0.07, [24, 0, 81], 40);
    b.geo('white', new THREE.RingGeometry(6.2, 6.6, 48).rotateX(-PI / 2), [24, 0.085, 81]);
    for (const x of [-1.4, 1.4]) b.box('white', [0.45, 0.02, 4], [24 + x, 0.07, 81], { solid: false }); b.box('white', [2.8, 0.02, 0.45], [24, 0.07, 81], { solid: false });
    for (let i = 0; i < 8; i++) b.cyl('lamp', 0.07, 0.1, 0.12, [24 + Math.cos((i * PI) / 4) * 7.3, 0.07, 81 + Math.sin((i * PI) / 4) * 7.3], 8);
    b.cyl('stone', 0.9, 1.1, 0.35, [-7.5, 0, 50], 16, { solid: true }); b.cyl('white', 0.05, 0.07, 9.5, [-7.5, 0.3, 50], 10);
    for (const [x, z] of [[8, 34], [9.5, 73], [-9.5, 89]]) { b.box('concrete', [0.5, 0.4, 0.5], [x, 0, z]); b.cyl('steel', 0.05, 0.07, 5.5, [x, 0.3, z], 8); b.box('steel', [1.4, 0.08, 0.08], [x, 5.7, z], { solid: false }); for (const s of [-0.45, 0.45]) b.box('lamp', [0.42, 0.3, 0.16], [x + s, 5.72, z], { solid: false, r: [0.5, 0, 0] }); }
    b.sandbags(5, 4, [11, 0, 52], PI / 2); b.sandbags(3, 3, [12.5, 0, 74], 0);
  });
}

function buildVillage(b: StructureBuilder, t: TerrainData, fp: Footprint[], wires: Wire[]) {
  const H = [[-46, -58, 7, 5.6, 2, 0.35], [-62, -60, 6.4, 5.4, 1, 0.1], [-76, -52, 7.4, 5.8, 2, 0.85], [-76, -36, 6, 5.2, 1, 1.5], [-56, -26, 6.6, 5.4, 2, 2.7]] as const;
  H.forEach(([x, z, w, d, f, yaw], i) => {
    const gy = Math.min(...[[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([a, c]) => t.heightAt(x + (a * w) / 2.4, z + (c * d) / 2.4)));
    b.group(`village_h${i}`, x, gy + 0.15, z, yaw, () => { house(b, w, d, f, i + 1); houseDetails(b, w, d, f, i + 1); }); fp.push({ x, z, w, d, yaw, kind: 'civil' });
  });
  // Open house: hearth room that can be entered
  const oy = t.heightAt(-45, -43); fp.push({ x: -45, z: -43, w: 6.4, d: 5.6, yaw: -1.2, kind: 'civil' });
  b.group('village_open', -45, oy + 0.1, -43, -1.2, () => {
    b.box('stone', [6.9, 1, 6.1], [0, -0.88, 0]);
    b.at(0, 0.12, 0, 0, () => {
      b.room('stone', 6.4, 5.6, 2.6, 0.38, { s: [{ x: 0, w: 1.3, h: 2.1, kind: 'door', leaf: { id: 'house', label: 'House', open: false, mat: 'planks' } }, { x: 2, w: 0.9, y: 1, h: 0.9, kind: 'window' }], e: [{ x: 0, w: 1, y: 1, h: 0.9, kind: 'window' }] });
      b.gable('slate', 6.4, 5.6, 1.7, 2.6, 0.6, 0.14); b.box('planks', [6.2, 0.08, 5.4], [0, 2.55, 0], { solid: false });
      b.box('planks', [1.5, 0.5, 0.7], [-2, 0, -1.8]); b.box('planks', [0.9, 0.42, 2], [2.2, 0, -0.9]); b.box('cloth_red', [0.92, 0.09, 1.9], [2.2, 0.42, -0.9], { solid: false });
      b.cyl('steel', 0.13, 0.16, 0.24, [-1.8, 0.5, -1.8], 12);
    });
  });
  b.group('village_yard', -60, t.heightAt(-60, -44), -44, 0, () => {
    b.cyl('stone', 1, 1.1, 0.85, [0, 0, 0], 16, { solid: true }); b.cyl('dark', 0.8, 0.8, 0.02, [0, 0.84, 0], 16);
    for (const s of [-0.95, 0.95]) b.box('planks', [0.12, 2.1, 0.12], [s, 0, 0], { solid: false }); b.bar('planks', [-1, 1.7, 0], [1, 1.7, 0], 0.06); b.gable('slate', 2.4, 1.6, 0.5, 2.1, 0.15, 0.05, null);
  });
  // Terrace walls and wood stacks
  const wall = (x0: number, z0: number, x1: number, z1: number, n: string) => terraceWall(b, t, x0, z0, x1, z1, n);
  wall(-88, -60, -88, -30, 'village_wallA'); wall(-84, -26, -66, -20, 'village_wallB'); wall(-74, -68, -52, -69, 'village_wallC');
  for (const [x, z, yaw] of [[-68, -41, 0.4], [-52, -21, 1.1]]) b.group('village_wood', x, t.heightAt(x, z), z, yaw, () => woodStack(b));
  // Festival bunting left behind by the villagers
  const flags = (p: [number, number, number], q: [number, number, number], n: string) => bunting(b, wires, p, q, n);
  const wy = t.heightAt(-60, -44); flags([-46, t.heightAt(-46, -58) + 6.6, -56], [-60, wy + 2.4, -44], 'village_flags'); flags([-60, wy + 2.4, -44], [-76, t.heightAt(-76, -52) + 6.6, -51], 'village_flags'); flags([-60, wy + 2.4, -44], [-57, t.heightAt(-56, -26) + 6, -28], 'village_flags');
}

function buildComms(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const y = t.heightAt(104, -104); fp.push({ x: 111, z: -106, w: 10, d: 8, yaw: 0, kind: 'military' }, { x: 112, z: -94, w: 3, d: 3, yaw: 0, kind: 'military' });
  b.group('comms_block', 111, y, -106, 0, () => {
    b.box('floor', [10.6, 0.16, 8.6], [0, 0, 0]);
    b.at(0, 0.16, 0, 0, () => {
      b.room('limewash', 10, 8, 3.2, 0.35, { w: [{ x: 1, w: 1.5, h: 2.25, kind: 'door', leaf: { id: 'relay', label: 'Relay Bunker', open: false, mat: 'steel' } }, { x: -2.2, w: 1.1, y: 1.4, h: 0.7, kind: 'window' }], s: [{ x: -2.4, w: 1.4, y: 1.3, h: 0.8, kind: 'window' }, { x: 2.2, w: 1.4, y: 1.3, h: 0.8, kind: 'window' }] }, 'steel');
      b.box('concrete', [10.8, 0.32, 8.8], [0, 3.2, 0]); b.box('concrete', [1.3, 0.14, 2.4], [-5.7, 2.62, 1], { solid: false });
      for (let i = 0; i < 4; i++) { b.box('dark', [0.75, 2.05, 0.7], [4.2, 0, -2.4 + i * 1.1]); for (let k = 0; k < 7; k++) { b.box('steel', [0.03, 0.16, 0.6], [3.81, 0.25 + k * 0.25, -2.4 + i * 1.1], { solid: false }); if ((k + i) % 3 === 0) b.box(k % 2 ? 'redlamp' : 'screen', [0.02, 0.03, 0.03], [3.79, 0.32 + k * 0.25, -2.2 + i * 1.1], { solid: false }); } }
      b.box('steel', [9, 0.12, 0.35], [0, 2.85, -3.2], { solid: false }); b.box('lamp', [1.2, 0.06, 0.2], [0, 3.1, 0.6], { solid: false });
      b.box('screen', [0.8, 0.5, 0.04], [1.2, 1.5, -3.6], { solid: false }); b.sign(['UPLINK: STANDBY', 'SHUTDOWN BY OPERATOR', 'CREDENTIALS: VALID', 'LAST PACKET > KESTREL'], 0.76, 0.46, [1.2, 1.75, -3.575], 0, 'terminal'); b.box('dark', [0.9, 0.6, 0.06], [1.2, 1.45, -3.63], { solid: false });
      for (const [x, z] of [[-1, 2], [0.2, 2.6], [-2.2, -0.6]]) b.box('white', [0.21, 0.004, 0.3], [x, 0, z], { solid: false, r: [0, x * 2, 0] });
    });
    b.sign(['HIMSHIKHAR RELAY', 'AUTHORISED PERSONNEL ONLY'], 2.1, 0.62, [-5.05, 2.96, 2.2], -PI / 2, 'stencil');
    const dish = new THREE.SphereGeometry(1.3, 20, 8, 0, PI * 2, 0, 0.95); for (const [x, z, yaw] of [[2.6, 2, 0.6], [-1.6, -2, 2.4]]) b.at(x, 3.5, z, yaw, () => { b.box('steel', [0.14, 1, 0.14], [0, 0, 0], { solid: false }); b.geo('white', dish, [0, 1.3, -0.2], { r: [-1.1, PI, 0], s: [1, -0.6, 1] }); b.geo('white', dish, [0, 1.3, -0.2], { r: [-1.1, PI, 0], s: [0.995, -0.595, 0.995] }); b.bar('steel', [0, 1.3, 0], [0, 1.9, 0.9], 0.03); });
    b.bar('dark', [-5.2, 0.4, 3.9], [-7.6, 0.03, 4.6], 0.035); b.bar('dark', [-7.9, 0.03, 4.9], [-9.4, 0.03, 6.4], 0.035); // severed trunk cable
    b.box('olive', [0.5, 0.9, 0.35], [-5.25, 0.5, 3.4], { solid: false });
  });
  b.group('comms_mast', 112, y, -94, 0, () => { // lattice mast
    latticeMast(b, 28);
    for (const [h, yaw] of [[19, 0.4], [22, 2.2], [24, 4]]) b.at(0, h, 0, yaw, () => { b.cyl('white', 0.75, 0.75, 0.4, [0, 0.3, 0.75], 18, { r: [PI / 2, 0, 0] }); b.box('white', [0.3, 1.6, 0.12], [1, -0.6, 0], { solid: false }); });
    for (const [x, z] of [[-13, -9], [9, 6], [-11, 8]]) sagWire(wires, [112, y + 23, -94], [112 + x, t.heightAt(112 + x, -94 + z), -94 + z], 0.3);
  });
  // Fence with the gate standing open
  b.group('comms_fence', 0, y, 0, 0, () => {
    const seg = (x0: number, z0: number, x1: number, z1: number) => { const len = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(len / 2.6), yaw = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n, z = z0 + ((z1 - z0) * i) / n; b.cyl('steel', 0.04, 0.04, 2.3, [x, 0, z], 6); } for (const h of [0.1, 1.15, 2.2]) b.bar('steel', [x0, h, z0], [x1, h, z1], 0.02, 4); for (let i = 1; i < 9; i++) b.bar('steel', [x0, 0.1 + i * 0.235, z0], [x1, 0.1 + i * 0.235, z1], 0.006, 3); for (let i = 0; i < len / 0.3; i++) { const f = (i * 0.3) / len; b.box('steel', [0.012, 2.1, 0.012], [x0 + (x1 - x0) * f, 0.1, z0 + (z1 - z0) * f], { solid: false }); } b.at((x0 + x1) / 2, 0, (z0 + z1) / 2, yaw, () => b.solid([len, 2.3, 0.12], [0, 0, 0])); };
    seg(90, -88, 122, -88); seg(122, -88, 122, -118); seg(122, -118, 90, -118); seg(90, -118, 90, -107.5); seg(90, -99, 90, -88); seg(90, -99, 87.4, -97.5);
  });
}

function buildObservation(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  const y = t.heightAt(130, 22); fp.push({ x: 130, z: 22, w: 6, d: 5, yaw: 0, kind: 'military' });
  b.group('observation', 130, y, 22, 0, () => {
    b.sandbags(5.4, 6, [-3, 0, 0], PI / 2); b.sandbags(5.6, 6, [0, 0, -2.8], 0); b.sandbags(2.2, 6, [-1.8, 0, 2.8], 0); b.sandbags(1.6, 6, [2.2, 0, 2.8], 0); b.sandbags(5.4, 7, [3.1, 0, 0], PI / 2);
    for (const x of [-3, 3]) for (const z of [-2.7, 2.7]) b.box('planks', [0.14, 2.5, 0.14], [x, 0, z]);
    b.box('corrugated', [7, 0.05, 6.4], [0, 2.5, 0], { r: [0, 0, 0.03] }); b.box('canvas', [7.6, 0.03, 7], [0, 2.58, 0], { solid: false, r: [0, 0.05, 0.03] }); b.sandbags(4, 1, [0, 2.6, 0], 0.1);
    b.bar('steel', [-2.65, 1.25, -0.5], [-3.0, 0, -0.9], 0.02); b.bar('steel', [-2.65, 1.25, -0.5], [-2.3, 0, -0.9], 0.02); b.bar('steel', [-2.65, 1.25, -0.5], [-2.6, 0, 0], 0.02);
    b.box('planks', [1.8, 0.42, 0.4], [1.2, 0, -1.9]);
  });
}

function buildClearing(b: StructureBuilder, t: TerrainData) {
  const g = (x: number, z: number) => t.heightAt(x, z);
  b.group('recon_cache', -121, g(-121, 60.5), 60.5, 0.5, () => { const s = new THREE.BoxGeometry(2.4, 0.05, 1.9); b.geo('canvas', s, [0, 0.45, -0.7], { r: [0.75, 0, 0.1] }); b.geo('canvas', s, [0.1, 0.3, 0.6], { r: [-0.35, 0, -0.06] }); b.bar('planks', [-1.2, 0, 0], [-1.1, 1.2, -0.1], 0.03); b.solid([2.2, 0.9, 2], [0, 0, 0]); });
  b.group('recon_cache', -120.3, g(-120.3, 55.6), 55.6, 0, () => { for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; b.geo('stone', new THREE.IcosahedronGeometry(0.15, 1), [Math.cos(a) * 0.5, 0.06, Math.sin(a) * 0.5], { s: [1.1, 0.7, 0.9], r: [a, a, 0] }); } for (let i = 0; i < 4; i++) b.cyl('bark', 0.045, 0.05, 0.75, [Math.cos(i * 1.6) * 0.3, 0.05, Math.sin(i * 1.6) * 0.3], 6, { r: [Math.sin(i * 1.6) * -1.15, 0, Math.cos(i * 1.6) * 1.15] }); });
  b.group('recon_cache', -125.4, g(-125.4, 57.4), 57.4, 0.6, () => { b.box('canvas', [0.42, 0.55, 0.26], [0, 0, 0], { r: [0.25, 0, 0] }); b.box('canvas', [0.3, 0.26, 0.12], [0, 0.08, 0.22], { solid: false }); b.box('dark', [0.44, 0.05, 0.28], [0, 0.4, 0.09], { solid: false, r: [0.25, 0, 0] }); });
}

function buildPowerLine(b: StructureBuilder, t: TerrainData, wires: Wire[]) {
  const P = [[12, 20], [3, -6], [-14, -28], [-22, -56], [-14, -82], [12, -92], [42, -101], [72, -98], [92, -94]] as const, tops: [number, number, number][][] = [];
  P.forEach(([x, z], i) => {
    const y = t.heightAt(x, z), nx = P[Math.min(i + 1, P.length - 1)], pv = P[Math.max(i - 1, 0)], yaw = Math.atan2(-(nx[1] - pv[1]), nx[0] - pv[0]) + PI / 2, fallen = i === 4;
    b.group(`pole${i}`, x, y, z, yaw, () => {
      if (fallen) { b.cyl('bark', 0.12, 0.13, 1.6, [0, -0.2, 0], 8, { solid: true }); b.cyl('bark', 0.09, 0.12, 6.2, [0, 1.25, 0.1], 8, { r: [1.75, 0, 0] }); b.solid([0.4, 0.5, 6], [0, 0.4, 3]); return; }
      b.cyl('bark', 0.1, 0.14, 7.6, [0, -0.3, 0], 9, { solid: true }); b.box('planks', [2, 0.12, 0.12], [0, 6.7, 0], { solid: false });
      for (const s of [-0.9, 0, 0.9]) b.cyl('white', 0.05, 0.06, 0.16, [s, 6.82, 0], 7);
    });
    const c = Math.cos(yaw), s = Math.sin(yaw); tops.push(fallen ? [-0.9, 0, 0.9].map((o) => [x + c * o + s * 6, y + 0.4, z - s * o + c * 6]) : [-0.9, 0, 0.9].map((o) => [x + c * o, y + 6.98, z - s * o]));
  });
  for (let i = 0; i < tops.length - 1; i++) for (let k = 0; k < 3; k++) sagWire(wires, tops[i][k], tops[i + 1][k], i === 3 || i === 4 ? 0.4 : 1.1);
}

/** What is strewn over a level by chance: always the same for the same seed. */
export interface Scatter { seed: number; trees: number; /** Trees outside the woods. */ stray: number; /** No tree above this. */ treeline: number; rocks: number; tries: [number, number]; models: RockModel[]; /** Ground kept free of trees. */ open: readonly { x: number; z: number; r: number }[] }
const VALLEY: Scatter = { seed: 20260, trees: 980, stray: 0.035, treeline: 105, rocks: 250, tries: [9000, 2600], models: ['rock_07', 'rock_09', 'namaqualand_boulder_04'], open: [{ x: -60, z: -44, r: 38 }] };
/** Half extents at scale 1, and the range of scales. */
const ROCKS: Record<RockModel, { half: readonly [number, number, number]; s: readonly [number, number]; bed: number }> = {
  rock_07: { half: [0.07, 0.065, 0.14], s: [4, 13], bed: 0.09 }, rock_09: { half: [0.034, 0.014, 0.062], s: [8, 20], bed: 0.045 }, namaqualand_boulder_04: { half: [0.98, 0.8, 0.95], s: [0.4, 1.5], bed: 0.8 }, rock_face_01: { half: [2.2, 1.6, 1.4], s: [1, 1], bed: 1 },
  namaqualand_boulder_02: { half: [1.1, 0.38, 0.52], s: [0.5, 1.9], bed: 0.6 }, namaqualand_boulder_05: { half: [0.6, 0.25, 0.32], s: [0.7, 2.6], bed: 0.4 }, rock_moss_set_01: { half: [0, 0, 0], s: [0.25, 0.3], bed: 1.6 },
};
export function scatter(t: TerrainData, o: Scatter = VALLEY) {
  const rnd = mulberry32(o.seed), trees: TreeInst[] = [], rocks: RockInst[] = [], L = t.half - 4;
  const cells = new Set<string>();
  for (let i = 0; i < o.tries[0] && trees.length < o.trees; i++) {
    const x = (rnd() * 2 - 1) * L, z = (rnd() * 2 - 1) * L, r = rnd(), s = rnd();
    const d = Math.max(t.forestDensity(x, z), o.stray);
    if (r > d) continue;
    const key = `${Math.round(x / 3.1)},${Math.round(z / 3.1)}`; if (cells.has(key)) continue;
    const y = t.heightAt(x, z), n = t.normalAt(x, z);
    if (n[1] < 0.72 || y > o.treeline || t.padWeight(x, z) > 0.25 || t.roadDistance(x, z) < 4.8 || o.open.some((c) => Math.hypot(x - c.x, z - c.z) < c.r)) continue;
    cells.add(key); trees.push({ x, y: y - 0.12, z, s: 0.62 + s * 0.75, yaw: r * 80 + s * 3, kind: i % 4 });
  }
  for (let i = 0; i < o.tries[1] && rocks.length < o.rocks; i++) {
    const x = (rnd() * 2 - 1) * L, z = (rnd() * 2 - 1) * L, q = rnd(), n = t.normalAt(x, z);
    if (n[1] < 0.62 || t.padWeight(x, z) > 0.1 || t.roadDistance(x, z) < 4.4 || q > 0.18 + (1 - n[1]) * 1.6) continue;
    const model = o.models[i % o.models.length], K = ROCKS[model], big = rnd() ** 2;
    const s = K.s[0] + big * K.s[1], e = s * K.bed;
    const low = Math.min(t.heightAt(x + e, z), t.heightAt(x - e, z), t.heightAt(x, z + e), t.heightAt(x, z - e)); // bed the rock into the slope instead of letting its downhill edge hover
    rocks.push({ x, y: (low + t.heightAt(x, z)) / 2 - e * 0.18, z, model, yaw: rnd() * 6.28, tilt: (rnd() - 0.5) * 0.5, s });
  }
  return { trees, rocks };
}

type Parts = Pick<WorldLayout, 'builder' | 'trees' | 'rocks' | 'wires' | 'coils' | 'footprints'>;
/** Sets the loose things of a level on its ground or floors, and gives everything that needs one a box to walk into. */
export function assemble(t: TerrainData, parts: Parts, loose: readonly PropDef[], /** Rooms with a floor above the ground. */ floors: readonly { x: number; z: number; hx: number; hz: number; up: number }[]): WorldLayout {
  const { builder, trees, rocks } = parts, colliders = builder.colliders, props = loose.map((p) => ({ ...p, gy: t.heightAt(p.x, p.z) + (floors.find((f) => Math.abs(p.x - f.x) < f.hx && Math.abs(p.z - f.z) < f.hz)?.up ?? 0) + (p.y ?? 0) }));
  const Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  for (const p of props) if (p.half) { const s = p.scale ?? 1; q.setFromAxisAngle(Y, p.yaw ?? 0); colliders.push({ half: [p.half[0] * s, p.half[1] * s, p.half[2] * s], pos: [p.x, p.gy + p.half[1] * s, p.z], quat: [q.x, q.y, q.z, q.w], tag: 'prop' }); }
  for (const tr of trees) colliders.push({ half: [0.26 * tr.s, 3, 0.26 * tr.s], pos: [tr.x, tr.y + 3, tr.z], quat: [0, 0, 0, 1], tag: 'tree' });
  for (const r of rocks) { const [x, y, z] = ROCKS[r.model].half; if (!x) continue; q.setFromAxisAngle(Y, r.yaw); const off = new THREE.Vector3(0, y * r.s, r.model === 'rock_face_01' ? -1.6 * r.s : 0).applyQuaternion(q); colliders.push({ half: [x * r.s, y * r.s, z * r.s], pos: [r.x + off.x, r.y + off.y, r.z + off.z], quat: [q.x, q.y, q.z, q.w], tag: 'rock' }); }
  return { ...parts, colliders, props };
}

export function buildWorldLayout(t: TerrainData): WorldLayout {
  const b = new StructureBuilder(), wires: Wire[] = [], coils: Coil[] = [], footprints: Footprint[] = [];
  buildFob(b, t, wires, footprints); buildVillage(b, t, footprints, wires); buildComms(b, t, wires, footprints); buildObservation(b, t, footprints); buildClearing(b, t); buildPowerLine(b, t, wires);
  fobDetails(b, t, t.heightAt(0, 61), coils, wires, footprints); villageDetails(b, t); commsDetails(b, t.heightAt(104, -104), wires); observationDetails(b, t.heightAt(130, 22)); roadDetails(b, t); buildRange(b, t.heightAt(0, 61)); buildJunction(b, t, wires);
  const clear = (o: { x: number; z: number }, extra: number) => !JUNCTION_CLEAR.some((c) => Math.hypot(o.x - c.x, o.z - c.z) < c.r + extra);
  const all = scatter(t); for (const [x, z, yaw, s] of [[-88, 74, 1.2, 1.9], [90, 52, -1.3, 2.2], [98, -62, -1.0, 1.8], [-96, -30, 1.4, 1.7], [148, 40, -1.6, 2]]) all.rocks.push({ x, y: t.heightAt(x, z) - 1, z, model: 'rock_face_01', yaw, tilt: 0, s });
  const trees = all.trees.filter((o) => clear(o, 0.4)), rocks = all.rocks.filter((o) => clear(o, 1));
  return assemble(t, { builder: b, trees, rocks, wires, coils, footprints }, PROPS, [{ x: -20, z: 62, hx: 6, hz: 4.5, up: 0.32 }, { x: 111, z: -106, hx: 5, hz: 4, up: 0.32 }]);
}
