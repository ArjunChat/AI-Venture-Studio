import * as THREE from 'three';
import { FLOORS, type House, PROPS_04, RIVER, ROOMS, WATER, YARD } from '../../data/world/devgarhPlan';
import { mulberry32 } from '../../utils/math';
import { type Coil, houseDetails } from './details';
import { assemble, bunting, type Footprint, house, sagWire, scatter, tent, terraceWall, truck, type Wire, woodStack, type WorldLayout } from './structures';
import { type MatName, type Opening, StructureBuilder } from './StructureBuilder';
import type { TerrainData } from './terrainData';

type V3 = [number, number, number];
const PI = Math.PI, loose = { solid: false } as const;
const STONE = (() => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position'), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.84 + 0.2 * Math.sin(v.x * 3.3 + v.y * 2.1) * Math.cos(v.z * 2.7 - v.x); p.setXYZ(i, v.x * k, v.y * k, v.z * k); } g.computeVertexNormals(); return g; })();
export const stone = (b: StructureBuilder, at: V3, s: V3, turn: number) => b.geo('stone', STONE, at, { s, r: [turn * 0.7, turn, 0] });

export interface Shell { walls: MatName; roof: MatName; s: Opening[]; n?: Opening[]; e?: Opening[]; w?: Opening[]; floor?: MatName; /** Where the step is, along the front. */ step?: number[] }
/** A house one can go into: footing, floor, walls with working doors, ceiling with beams, and a pitched roof. `fn` furnishes it, measured from the floor. */
export function rooms(b: StructureBuilder, t: TerrainData, fp: Footprint[], name: string, h: House, o: Shell, fn: () => void, kind: Footprint['kind'] = 'civil') {
  const H = 2.6; fp.push({ x: h.x, z: h.z, w: h.W, d: h.D, yaw: h.yaw, kind });
  b.group(name, h.x, t.heightAt(h.x, h.z), h.z, h.yaw, () => {
    b.box('stone', [h.W + 0.6, 1.2, h.D + 0.6], [0, -1.02, 0]); b.box(o.floor ?? 'floor', [h.W - 0.2, 0.14, h.D - 0.2], [0, 0.16, 0]);
    b.at(0, h.up, 0, 0, () => {
      b.room(o.walls, h.W, h.D, H, 0.34, { s: o.s, n: o.n, e: o.e, w: o.w }); b.gable(o.roof, h.W, h.D, h.D * 0.24, H, 0.55, o.roof === 'corrugated' ? 0.05 : 0.13);
      b.box('planks', [h.W - 0.2, 0.06, h.D - 0.2], [0, H - 0.05, 0], loose); for (let i = 0, n = Math.round(h.W / 1.7); i <= n; i++) b.box('bark', [0.13, 0.15, h.D - 0.3], [-h.W / 2 + 0.5 + (i * (h.W - 1)) / n, H - 0.2, 0], loose); fn();
    });
    for (const x of o.step ?? []) b.box('stone', [1.8, 0.2, 0.9], [x, -0.02, h.D / 2 + 0.6]);
  });
}
export const bulb = (b: StructureBuilder, x: number, z: number) => { b.box('lamp', [0.09, 0.11, 0.09], [x, 2.02, z], loose); b.bar('dark', [x, 2.13, z], [x, 2.42, z], 0.006, 3); };
export const paper = (b: StructureBuilder, text: string[], w: number, h: number, p: V3, yaw: number, style: 'register' | 'tag' | 'board' | 'enamel' | 'stencil' = 'register') => b.sign(text, w, h, p, yaw, style);

function school(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const R = ROOMS.school, y = t.heightAt(R.x, R.z);
  rooms(b, t, fp, 'm4_school', R, { walls: 'limewash', roof: 'corrugated', step: [-5.6, 2.6], s: [{ x: -5.6, w: 1.15, h: 2.1, kind: 'door', leaf: { id: 'kitchen', label: 'School Kitchen', open: false, mat: 'planks' } }, { x: -7.4, w: 0.9, y: 1, h: 0.95, kind: 'window' }, { x: 2.6, w: 1.3, h: 2.1, kind: 'door', leaf: { id: 'hall', label: 'School Hall', open: true, mat: 'planks' } }, { x: -0.8, w: 1.2, y: 0.95, h: 1.05, kind: 'window' }, { x: 6, w: 1.2, y: 0.95, h: 1.05, kind: 'window' }], n: [{ x: -4, w: 1.1, y: 1.05, h: 0.9, kind: 'window' }, { x: 6, w: 0.9, y: 1.1, h: 0.8, kind: 'window' }] }, () => {
    b.at(-3.6, 0, 0, PI / 2, () => b.wall('plaster', 6.1, 2.55, 0.12, [{ x: -1.6, w: 1.1, h: 2.05, kind: 'door' }])); bulb(b, -6.2, 0.2); bulb(b, 0.4, 0); bulb(b, 5, 0);
    b.cyl('steel', 0.07, 0.07, 1.8, [-7.4, 0.86, -2.6], 9); b.box('planks', [1.9, 0.05, 0.3], [-5.2, 1.7, -2.95], loose); for (let i = 0; i < 9; i++) b.cyl('steel', 0.036, 0.032, 0.085, [-6 + i * 0.2, 1.75, -2.95], 9);
    b.at(-5.9, 0, 0.35, 0, () => { for (const [x, z] of [[-0.2, 0.1], [0.12, -0.16], [0.34, 0.14]]) b.cyl('steel', 0.036, 0.032, 0.085, [x, 0.86, z], 9); b.box('cloth_yellow', [0.14, 0.03, 0.1], [0.05, 0.86, 0.12], loose); });
    // hall: blackboard, a map of the district, alphabet, and bedding for those who will not sleep at the mill
    b.box('dark', [2.4, 1.1, 0.04], [-1.4, 1.0, -3.03], loose); paper(b, ['SONAPANI', '41 PERSONS', 'DINNER AT TWELVE', 'SHOES OUTSIDE'], 1.7, 0.8, [-1.5, 1.6, -3.0], 0, 'tag'); paper(b, ['CLASS SIX', 'RIVERS OF OUR DISTRICT', 'WHERE DOES THE WATER COME FROM'], 1.3, 0.8, [3.4, 1.65, -3.05], 0, 'board');
    const C: MatName[] = ['cloth_red', 'fieldgreen', 'cloth_blue', 'canvas', 'olive', 'cloth_green']; for (let i = 0; i < 6; i++) { const x = 4.4 + (i % 3) * 1.35, z = 0.5 + Math.floor(i / 3) * 1.5; b.box('hay', [0.95, 0.05, 1.3], [x, 0, z], loose); b.sheetAt(C[i], [x, 0.06, z], 0.98, 1.25, (u, v) => 0.05 + 0.07 * Math.sin(u * PI) * Math.sin(v * PI) + 0.02 * Math.sin(v * 13 + u * 5)); } for (let i = 0; i < 4; i++) b.box(C[(i * 2) % 6], [0.62, 0.14, 0.45], [1.5, 0.02 + i * 0.13, 2.4], loose);
  });
  b.group('m4_school', R.x, y, R.z, 0, () => { // the verandah where the bell hangs
    for (const x of [-8.2, -4, 0.3, 4.6, 8.2]) b.box('planks', [0.14, 2.6, 0.14], [x, 0, 5.4]); b.box('corrugated', [17.6, 0.05, 2.6], [0, 2.62, 4.4], { solid: false, r: [0.13, 0, 0] }); b.box('stone', [17.2, 0.3, 2.2], [0, -0.24, 4.4]);
    b.sign(['GOVERNMENT MIDDLE SCHOOL', 'DEVGARH'], 4.2, 0.62, [1, 2.5, 5.72], 0, 'board'); b.cyl('clay', 0.12, 0.24, 0.3, [-4, 2.0, 5.1], 14); b.bar('rope', [-4, 2.02, 5.1], [-4, 1.4, 5.1], 0.007, 3);
    paper(b, ['OFFICE OF THE SECTOR', 'THE HEADWORKS IS CERTIFIED', 'THERE IS NO DANGER', 'RUMOURS WILL BE FOLLOWED UP'], 0.62, 0.8, [0.6, 1.75, 3.62], 0, 'register'); b.box('planks', [0.8, 1.0, 0.04], [0.6, 1.25, 3.56], loose);
  });
  // yard wall with a gate to the lane
  for (const [a, c, e, f] of [[-52, 22.4, -24.4, 22.4], [-24.4, 22.4, -24.4, 15.8], [-24.4, 9.6, -24.4, -4], [-52, 22.4, -52, -3]] as const) terraceWall(b, t, a, c, e, f, 'm4_yard'); for (const z of [9.2, 16.2]) b.group('m4_yard', -24.4, t.heightAt(-24.4, z), z, 0, () => b.box('stone', [0.7, 1.9, 0.7], [0, -0.2, 0]));
  b.group('m4_flag', -30, t.heightAt(-30, 17.4), 17.4, 0, () => { b.box('stone', [1.6, 0.35, 1.6], [0, -0.05, 0]); b.cyl('white', 0.03, 0.045, 6.4, [0, 0.2, 0], 8, { solid: true }); });
  const line = (x0: number, z0: number, x1: number, z1: number) => { for (const [x, z] of [[x0, z0], [x1, z1]]) b.group('m4_line', x, t.heightAt(x, z), z, 0, () => b.cyl('bark', 0.035, 0.045, 2.1, [0, -0.1, 0], 6, { solid: true })); sagWire(wires, [x0, t.heightAt(x0, z0) + 1.95, z0], [x1, t.heightAt(x1, z1) + 1.95, z1], 0.12); };
  line(-50.4, 7.4, -50.4, 19); b.group('m4_line', -50.4, t.heightAt(-50.4, 13), 13, PI / 2, () => (['cloth_white', 'cloth_red', 'cloth_blue', 'cloth_yellow'] as MatName[]).forEach((m, i) => b.sheetUp(m, [-3.6 + i * 2.2, 1.82, 0], 1.1, 0.95, 0)));
}
function shop(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  const R = ROOMS.shop;
  rooms(b, t, fp, 'm4_shop', R, { walls: 'plaster', roof: 'corrugated', step: [1.7], s: [{ x: 1.7, w: 1.2, h: 2.1, kind: 'door', leaf: { id: 'shop', label: 'Wani Stores', open: true, mat: 'planks' } }, { x: -1.4, w: 2.2, y: 0.9, h: 1.3, kind: 'window' }], n: [{ x: -1.8, w: 0.8, y: 1.3, h: 0.7, kind: 'window' }] }, () => {
    bulb(b, -0.6, 0.4); for (let i = 0; i < 3; i++) { b.cyl('hay', 0.24, 0.28, 0.5, [2.6, 0, -0.9 + i * 0.6 - 1.6 * (i === 2 ? 0 : 0)], 12); } b.box('planks', [2.6, 0.04, 0.3], [-1.4, 0.86, 2.4], loose); (['cloth_red', 'cloth_yellow', 'cloth_green', 'clay', 'cloth_blue'] as MatName[]).forEach((m, i) => b.box(m, [0.22, 0.24, 0.16], [-2.3 + i * 0.42, 0.9, 2.42], loose));
    paper(b, ['CREDIT IS A FRIENDSHIP', 'PLEASE DO NOT END IT'], 0.9, 0.34, [-0.6, 1.95, -2.52], 0, 'board'); for (let i = 0; i < 5; i++) b.bar('rope', [2.0 + i * 0.16, 2.35, -0.6], [2.0 + i * 0.16, 1.6 + (i % 2) * 0.15, -0.6], 0.012, 4);
  });
  b.group('m4_shop', R.x, t.heightAt(R.x, R.z), R.z, R.yaw, () => { b.box('cloth_red', [6.4, 0.03, 1.5], [0, 2.62, 3.55], { solid: false, r: [0.32, 0, 0] }); for (const x of [-3, 3]) b.bar('steel', [x, 0, 4.2], [x, 2.42, 4.2], 0.025, 6); b.sign(['WANI STORES', 'FLOUR  SOAP  BATTERIES  EVERYTHING'], 4.2, 0.55, [-0.4, 3.2, 2.98], 0, 'board'); });
}
function clinic(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  rooms(b, t, fp, 'm4_clinic', ROOMS.clinic, { walls: 'limewash', roof: 'slate', step: [-1.2], s: [{ x: -1.2, w: 1.2, h: 2.1, kind: 'door', leaf: { id: 'clinic_dg', label: 'Clinic', open: false, mat: 'planks' } }, { x: -3.1, w: 0.95, y: 1, h: 0.95, kind: 'window' }, { x: 2.4, w: 0.95, y: 1, h: 0.95, kind: 'window' }], n: [{ x: 2, w: 0.8, y: 1.2, h: 0.7, kind: 'window' }] }, () => {
    b.at(0.6, 0, 0, PI / 2, () => b.wall('planks', 5.5, 2.5, 0.08, [{ x: -1.1, w: 1.1, h: 2.05, kind: 'door' }])); bulb(b, -1.4, 0); bulb(b, 2.6, 0.2);
    b.box('canvas', [0.84, 0.13, 1.85], [3.3, 0.42, -1.4], loose); b.sheetAt('cloth_blue', [3.3, 0.57, -1.1], 0.96, 1.3, (u, v) => 0.03 + 0.03 * Math.sin(v * 9 + u * 4)); b.box('cloth_white', [0.5, 0.1, 0.32], [3.3, 0.56, -2.1], loose); paper(b, ['CLINIC DEVGARH', 'TARA NEGI', 'KNOCK LOUDLY AT NIGHT'], 1.1, 0.6, [-2.4, 1.65, -2.75], 0, 'board');
  });
  const R = ROOMS.clinic; b.group('m4_clinic', R.x, t.heightAt(R.x, R.z), R.z, R.yaw, () => { b.box('planks', [2.4, 0.06, 1.3], [-1.2, 2.65, 3.7], { solid: false, r: [0.15, 0, 0] }); for (const x of [-2.2, -0.2]) b.box('planks', [0.1, 2.6, 0.1], [x, 0, 4.2]); b.sign(['CLINIC'], 1.5, 0.42, [2.4, 2.45, 3.13], 0, 'board'); });
}
function block(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const R = ROOMS.block; rooms(b, t, fp, 'm4_block', R, { walls: 'plaster', roof: 'corrugated', step: [0.4], s: [{ x: 0.4, w: 1.2, h: 2.1, kind: 'door', leaf: { id: 'block', label: 'Block Office', open: false, mat: 'planks' } }, { x: -2.4, w: 1.1, y: 1, h: 1, kind: 'window' }, { x: 2.9, w: 1.1, y: 1, h: 1, kind: 'window' }], n: [{ x: 0, w: 1, y: 1.1, h: 0.8, kind: 'window' }] }, () => {
    bulb(b, 0, 0); b.box('planks', [1.9, 1.15, 0.05], [-1.7, 1.0, -2.93], loose); paper(b, ['TRANSPORT DISTRIBUTION', 'BLOCK OFFICE DEVGARH', 'DISTRICT  SECTOR', 'TASK FORCE VAJRADHAR', 'SHERPURA ROADWAYS'], 0.7, 0.92, [-2.2, 1.58, -2.89], 0, 'register'); paper(b, ['EVACUATION SONAPANI', 'SCHOOL  41 PERSONS', 'BLANKETS LENT  38'], 0.6, 0.7, [-1.3, 1.55, -2.89], 0, 'register');
    for (let i = 0; i < 7; i++) b.box(i % 2 ? 'clay' : 'fieldgreen', [0.07, 0.3, 0.22], [1.6 + i * 0.1, 1.17, -2.75], loose); b.cyl('white', 0.16, 0.16, 0.05, [2.3, 1.85, -2.93], 20, { r: [PI / 2, 0, 0] });
  });
  b.group('m4_block', R.x, t.heightAt(R.x, R.z), R.z, R.yaw, () => { b.sign(['BLOCK DEVELOPMENT OFFICE', 'DEVGARH'], 3.2, 0.6, [0.4, 2.78, 3.36], 0, 'board'); b.box('stone', [0.5, 0.9, 1.4], [-3.8, -0.2, 4.1]); b.cyl('steel', 0.03, 0.03, 5, [3.8, 0, 3.8], 6); });
  sagWire(wires, [-6.4, t.heightAt(-6, 29) + 4.8, 29.2], [-3.8, t.heightAt(-3.8, 2) + 5.4, 2], 0.5);
}
/** A shop that is shut: concrete box, rolled steel, a sign that has seen better summers. */
function shut(b: StructureBuilder, w: number, d: number, name: string[], wall: MatName, cloth: MatName | null) {
  b.box('stone', [w + 0.4, 1.0, d + 0.4], [0, -0.8, 0]); b.box(wall, [w, 3, d], [0, 0.2, 0]); b.box('corrugated', [w - 0.9, 2.2, 0.06], [0, 0.25, d / 2 + 0.02], loose); for (let i = 0; i < 11; i++) b.box('steel', [w - 0.9, 0.02, 0.03], [0, 0.35 + i * 0.2, d / 2 + 0.06], loose); b.box('steel', [w - 0.7, 0.2, 0.24], [0, 2.45, d / 2 + 0.05], loose);
  b.sign(name, w - 0.8, 0.5, [0, 2.93, d / 2 + 0.03], 0, 'board'); b.box('concrete', [w + 0.7, 0.14, d + 1.2], [0, 3.2, 0.25], loose); for (const x of [-w / 2 + 0.3, 0, w / 2 - 0.3]) b.bar('steel', [x, 3.3, -d / 2 + 0.3], [x, 4.1, -d / 2 + 0.3], 0.012, 4); if (cloth) b.box(cloth, [w * 0.9, 0.03, 1.2], [0, 2.75, d / 2 + 0.65], { solid: false, r: [0.3, 0, 0] });
}
function street(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const low = (x: number, z: number, w: number, d: number, yaw: number) => { const c = Math.cos(yaw), s = Math.sin(yaw); return Math.min(...[[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]].map(([p, q]) => { const lx = (p * w) / 2.3, lz = (q * d) / 2.3; return t.heightAt(x + lx * c + lz * s, z - lx * s + lz * c); })); };
  const E = PI / 2, W = -PI / 2, homes = [ // x, z, width, depth, floors, yaw, seed
    [-10.4, -46.6, 7.4, 6, 2, E, 4], [-10.8, -23, 7, 6, 2, E, 3], [-10.6, 2.4, 6.6, 5.8, 2, E, 5], [-10.8, 21.4, 7.2, 6, 1, E, 6], [10.2, -45, 7.4, 6, 2, W, 7], [10.6, -11.4, 7.2, 6.2, 2, W, 8], [10.4, 22.6, 7, 6, 2, W, 9], [10.8, 40, 7, 6, 1, W, 10],
    [23, -34, 7, 5.8, 1, W, 11], [23.6, -14, 7.4, 6, 2, W, 12], [23.4, 26, 7, 6, 1, W, 13], [-24, -26, 6.8, 5.6, 1, 0.2, 14], [-26, -40, 6.4, 5.4, 1, -0.3, 15], [-60, 30, 6.6, 5.6, 1, 0.8, 16], [-34, 40, 6.8, 5.6, 1, 2.6, 17], [-62, -14, 6.4, 5.4, 1, 1.4, 18],
  ] as const;
  homes.forEach(([x, z, w, d, f, yaw, seed], i) => { b.group(`m4_h${i}`, x, low(x, z, w, d, yaw) + 0.15, z, yaw, () => { house(b, w, d, f, seed); houseDetails(b, w, d, f, seed); }); fp.push({ x, z, w, d, yaw, kind: 'civil' }); });
  const shops: [number, number, number, number, string[], MatName, MatName | null][] = [[10, -34, 5.4, W, ['PAHARI TAILORS', 'ALTERATIONS WHILE YOU WAIT'], 'plaster', 'cloth_green'], [10, -25.4, 5.2, W, ['CYCLE AND STOVE REPAIR'], 'limewash', null], [10, 3.6, 5.4, W, ['DEVGARH MEDICAL HALL'], 'plaster', 'cloth_blue'], [10, 31.6, 5, W, ['SHOES'], 'whitewash', 'cloth_yellow'], [-10, 12.4 + 33.2, 5.4, E, ['HOTEL SNOW VIEW', 'MEALS READY'], 'limewash', 'cloth_red']];
  shops.forEach(([x, z, w, yaw, n, wall, cloth], i) => { b.group(`m4_s${i}`, x, low(x, z, w, 5, yaw) + 0.05, z, yaw, () => shut(b, w, 5, n, wall, cloth)); fp.push({ x, z, w, d: 5, yaw, kind: 'civil' }); });
  // tea stall, the only place that is open whatever happens
  b.group('m4_tea', 6.6, t.heightAt(6.6, 13.4), 13.4, W, () => { b.sheet('cloth_blue', 4.4, 3.6, (u, v) => 2.5 - v * 0.35 - Math.sin(u * PI * 2) ** 2 * 0.07, 14, 8); for (const x of [-2.1, 2.1]) for (const z of [-1.7, 1.7]) b.cyl('bark', 0.035, 0.045, z > 0 ? 2.15 : 2.5, [x, 0, z], 6, { solid: true }); b.sign(['TEA', 'ALSO TEA'], 1.3, 0.5, [0, 2.35, 1.72], 0, 'board'); b.box('lamp', [0.1, 0.12, 0.1], [0, 2.02, -0.4], loose); });
  // poles down the street, and the wires that nobody has ever counted
  const poles: [number, number][] = [[-3.8, -46], [3.8, -22], [-3.8, 2], [3.8, 26], [12.6, 58]]; poles.forEach(([x, z], i) => { const y = t.heightAt(x, z); b.group('m4_poles', x, y, z, 0, () => { b.cyl('concrete', 0.09, 0.14, 6.4, [0, -0.3, 0], 8, { solid: true }); b.box('steel', [1.3, 0.07, 0.07], [0, 5.5, 0], loose); b.bar('steel', [0, 3.9, 0], [Math.sign(-x) * 0.55, 4.1, 0], 0.02, 5); }); b.group('m4_lamps@dusk', x, y, z, 0, () => b.box('lamp', [0.3, 0.09, 0.16], [Math.sign(-x) * 0.6, 4.02, 0], loose)); const n = poles[i + 1]; if (n) for (const k of [-0.55, 0, 0.55]) sagWire(wires, [x + k, y + 5.3, z], [n[0] + k, t.heightAt(...n) + 5.3, n[1]], 0.55); });
  const top = (x: number, z: number, h: number): V3 => [x, t.heightAt(x, z) + h, z]; bunting(b, wires, top(-6.6, -20, 4.9), top(6.8, -14, 5.2), 'm4_flags'); bunting(b, wires, top(-7, 20, 3.2), top(6.8, 22.6, 5), 'm4_flags');
  for (const [x, z, yaw] of [[-14.4, -20, 0.2], [15, -8, 1.5], [-27.6, -22, 0.2], [14.6, 38, 1.6], [-7.6, 26.6, 1.57]]) b.group('m4_wood', x, t.heightAt(x, z), z, yaw, () => woodStack(b));
  // standing water: the street has more hollows than anybody has filled
  const r = mulberry32(12); for (let i = 0; i < 22; i++) { const z = -48 + i * 4.3 + r() * 2, x = (r() - 0.5) * 6, s = 0.45 + r() * 0.75, y = Math.max(...[0, 1, 2, 3].map((k) => t.heightAt(x + Math.cos(k * 1.57) * s, z + Math.sin(k * 1.57) * s))); b.group('m4_puddles', x, y + 0.012, z, r() * 3, () => b.geo('puddle', new THREE.CircleGeometry(s, 18).rotateX(-PI / 2), [0, 0, 0], { s: [1.4, 1, 0.8] }, false)); }
  // the well at the corner of the lane, where everybody hears everything
  b.group('m4_well', -15.4, t.heightAt(-15.4, 10.2), 10.2, 0, () => { for (let k = 0; k < 4; k++) for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28 + k * 0.26; stone(b, [Math.cos(a) * 0.95, 0.1 + k * 0.2, Math.sin(a) * 0.95], [0.28, 0.12, 0.2], -a); } b.solid([1.9, 0.85, 1.9], [0, 0, 0]); for (const x of [-1, 1]) b.cyl('bark', 0.05, 0.06, 1.9, [x, 0, 0], 7); b.cyl('bark', 0.06, 0.06, 2.1, [-1.05, 1.8, 0], 8, { r: [0, 0, -PI / 2] }); b.bar('rope', [0, 1.8, 0.05], [0, 0.6, 0.05], 0.012, 4); });
}
/** The river itself, its walls, the bridge that was closed on the second day of rain, and the houses on the far bank. */
function river(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const g = new THREE.BufferGeometry(), P: number[] = [], U: number[] = [], I: number[] = []; let n = 0;
  for (let z = -200; z <= 200; z += 4) { const x = RIVER(z); for (const s of [-1, 0, 1]) { P.push(x + s * 11.5, WATER(z) + (s ? 0 : 0.16), z); U.push((s + 1) * 1.6, z / 6); } if (n++) { const k = n * 3 - 6; for (const o of [0, 1]) I.push(k + o, k + o + 3, k + o + 1, k + o + 1, k + o + 3, k + o + 4); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals(); b.group('m4_river', 0, 0, 0, 0, () => b.geo('water', g, [0, 0, 0], {}, false));
  // nobody wades into this: the bodies of the bank end where the water begins
  b.group('m4_banks', 0, 0, 0, 0, () => { for (let z = -196; z <= 196; z += 4) for (const s of [-1, 1]) b.solid([1.2, 5, 4.4], [RIVER(z) + s * 10.1, WATER(z) - 2.4, z], [0, Math.atan2(RIVER(z + 2) - RIVER(z - 2), 4), 0]); });
  const r = mulberry32(8); for (let i = 0; i < 260; i++) { const z = -194 + r() * 388, s = r() < 0.5 ? -1 : 1, x = RIVER(z) + s * (7.4 + r() * 4.4), k = 0.3 + r() ** 2 * 0.9; b.group(`m4_bed${Math.floor((z + 200) / 60)}`, x, Math.max(WATER(z) - 0.3, t.heightAt(x, z)), z, r() * 6, () => stone(b, [0, k * 0.2, 0], [k * 1.2, k * 0.7, k], i)); }
  for (let i = 0; i < 30; i++) { const z = -190 + i * 13 + r() * 5, x = RIVER(z) + (r() - 0.5) * 9; b.group('m4_foam', x, WATER(z) + 0.1, z, r() * 6, () => { stone(b, [0, 0, 0], [0.9, 0.42, 0.8], i); }); }
  // flood wall along the town, with gaps where people have always gone down to wash
  for (const [a, c] of [[-66, -46], [-40, -8], [-2, 24], [30, 56]] as const) for (let z = a; z < c; z += 8) { const f = Math.min(z + 8, c); terraceWall(b, t, RIVER(z) - 15.4, z, RIVER(f) - 15.4, f, `m4_wall${Math.floor((z + 80) / 40)}`); }
  // footbridge: concrete deck on one pier near the bank, closed with a chain
  const z = -84, X = RIVER(z), y0 = t.heightAt(X - 17, z) + 0.15, xs = X - 15, xe = X + 16; b.group('m4_bridge', 0, 0, 0, 0, () => {
    b.box('concrete', [xe - xs, 0.35, 1.9], [(xs + xe) / 2, y0 - 0.35, z]); for (const s of [-0.9, 0.9]) { for (let i = 0; i <= 15; i++) b.box('steel', [0.05, 1.05, 0.05], [xs + (i * (xe - xs)) / 15, y0, z + s], loose); for (const h of [0.55, 1.05]) b.bar('steel', [xs, y0 + h, z + s], [xe, y0 + h, z + s], 0.024, 5); }
    b.box('concrete', [1.4, y0 - WATER(z) + 2.4, 2.4], [X - 11.6, WATER(z) - 2.4, z]); b.box('concrete', [1.2, y0 - WATER(z) + 2.4, 2.2], [X + 5, WATER(z) - 2.4, z]); b.box('stone', [2, 2.2, 3.2], [xs - 0.6, y0 - 2.3, z]);
    b.solid([0.3, 1.4, 1.9], [xs + 0.4, y0, z]); for (const s of [-0.85, 0.85]) b.cyl('steel', 0.045, 0.045, 1.15, [xs + 0.2, y0, z + s], 8); b.bar('dark', [xs + 0.2, y0 + 0.95, z - 0.85], [xs + 0.2, y0 + 0.72, z], 0.016, 5); b.bar('dark', [xs + 0.2, y0 + 0.72, z], [xs + 0.2, y0 + 0.95, z + 0.85], 0.016, 5);
    b.sign(['CLOSED', 'WATER'], 0.6, 0.34, [xs + 0.16, y0 + 0.62, z], -PI / 2, 'stencil');
  });
  // the marks: painted by hand, one line a year, and 2006 a man's height above the rest. They face the bank, where people stand to read them.
  b.group('m4_marks', xs + 1.05, y0, z + 1.35, 0, () => { b.box('planks', [0.12, 3.2, 0.46], [0.6, -2.3, 0]); b.box('steel', [0.9, 0.05, 0.05], [0.2, 0.3, 0], loose); b.sign(['2006', '', '', '1994', '1978', '', 'NOON', 'NOW'], 0.42, 2.2, [0.53, -0.5, 0], -PI / 2, 'gauge'); });
  for (const [x, zz, w, d, f, yaw, seed] of [[96, -62, 7, 6, 2, -1.4, 21], [101, -44, 6.6, 5.6, 1, -1.8, 22], [98, -96, 6.8, 5.8, 1, -1.2, 23], [104, 8, 7, 6, 2, -1.6, 24], [100, 26, 6.4, 5.4, 1, -1.5, 25], [108, 60, 7, 6, 2, -1.7, 26]] as const) { const gy = Math.min(...[[-3, -3], [3, -3], [-3, 3], [3, 3]].map(([p, q]) => t.heightAt(x + p, zz + q))); b.group(`m4_far${seed}`, x, gy + 0.15, zz, yaw, () => { house(b, w, d, f, seed); }); fp.push({ x, z: zz, w, d, yaw, kind: 'civil' }); }
  void wires;
}
/** A country bus: painted metal, a roof rack, and more windows than bolts. */
function bus(b: StructureBuilder, side: MatName, board: string) {
  b.box('dark', [2.2, 0.3, 8.4], [0, 0.45, 0], loose); for (const x of [-1.02, 1.02]) for (const z of [-2.7, 2.5]) { b.cyl('rubber', 0.5, 0.5, 0.3, [x + 0.15, 0.5, z], 18, { r: [0, 0, PI / 2] }); b.cyl('steel', 0.22, 0.22, 0.32, [x + 0.16, 0.5, z], 10, { r: [0, 0, PI / 2] }); }
  b.box(side, [2.4, 1.0, 8.8], [0, 0.72, 0], loose); b.box('cloth_yellow', [2.42, 0.12, 8.82], [0, 1.36, 0], loose); b.box('glass', [2.34, 0.78, 8.5], [0, 1.72, 0], loose); for (let i = 0; i <= 7; i++) for (const x of [-1.18, 1.18]) b.box(side, [0.08, 0.82, 0.12], [x, 1.7, -4.2 + i * 1.2], loose); for (const x of [-0.4, 0.4]) b.box(side, [0.06, 0.82, 0.08], [x, 1.7, -4.28], loose);
  b.box('white', [2.44, 0.16, 8.9], [0, 2.5, 0], loose); b.box('dark', [2.2, 0.16, 0.14], [0, 0.6, -4.46], loose); for (const x of [-0.85, 0.85]) b.cyl('lamp', 0.12, 0.12, 0.05, [x, 1.0, -4.4], 12, { r: [-PI / 2, 0, 0] }); b.sign([board], 1.7, 0.28, [0, 2.42, -4.47], PI, 'board');
  for (const x of [-1, 1]) b.bar('steel', [x, 2.86, -3.6], [x, 2.86, 3.8], 0.02, 5); for (let i = 0; i < 7; i++) { b.bar('steel', [-1, 2.68, -3.6 + i * 1.23], [-1, 2.88, -3.6 + i * 1.23], 0.014, 4); b.bar('steel', [1, 2.68, -3.6 + i * 1.23], [1, 2.88, -3.6 + i * 1.23], 0.014, 4); } b.box('canvas', [1.6, 0.42, 2.4], [0.1, 2.68, 1.6], loose); b.box('cloth_blue', [0.8, 0.34, 1.0], [-0.3, 2.68, -1.2], loose);
  b.solid([2.4, 2.7, 8.8], [0, 0, 0]);
}
/** A works lorry: a wooden body somebody's cousin built, on a chassis that has forgotten its colour. */
export function lorry(b: StructureBuilder, load: 'boxes' | 'canvas') {
  b.box('dark', [1.0, 0.24, 7], [0, 0.72, 0.2], loose); for (const x of [-0.98, 0.98]) for (const z of [-2.35, 1.5, 2.6]) { b.cyl('rubber', 0.5, 0.5, 0.34, [x + 0.17, 0.5, z], 18, { r: [0, 0, PI / 2] }); b.cyl('steel', 0.24, 0.24, 0.36, [x + 0.18, 0.5, z], 12, { r: [0, 0, PI / 2] }); }
  b.box('clay', [2.3, 1.15, 1.7], [0, 0.8, -2.5], loose); b.box('clay', [2.3, 0.14, 1.75], [0, 2.62, -2.45], loose); for (const x of [-1.08, 1.08]) for (const z of [-3.28, -1.72]) b.box('clay', [0.12, 0.72, 0.12], [x, 1.93, z], loose); b.box('glass', [2.1, 0.68, 0.04], [0, 1.94, -3.3], loose); for (const x of [-1.12, 1.12]) b.box('glass', [0.03, 0.66, 1.4], [x, 1.94, -2.5], loose);
  b.box('white', [2.32, 0.1, 0.06], [0, 1.72, -3.38], loose); for (let i = -4; i <= 4; i++) b.box('dark', [0.08, 0.42, 0.04], [i * 0.15, 1.05, -3.37], loose); b.box('dark', [2.4, 0.24, 0.2], [0, 0.6, -3.5], loose); for (const x of [-0.85, 0.85]) b.cyl('lamp', 0.12, 0.12, 0.05, [x, 1.22, -3.37], 12, { r: [-PI / 2, 0, 0] }); b.box('clay', [2.2, 1.7, 0.08], [0, 0.95, -1.62], loose);
  b.sign(['SHERPURA ROADWAYS'], 1.9, 0.24, [0, 2.88, -3.2], PI, 'board'); b.box('planks', [2.44, 0.12, 4.9], [0, 1.0, 1.0], loose); for (const x of [-1.2, 1.2]) { for (let k = 0; k < 4; k++) b.box(k % 2 ? 'cloth_yellow' : 'planks', [0.05, 0.3, 4.9], [x, 1.14 + k * 0.32, 1.0], loose); for (let i = 0; i < 5; i++) b.box('planks', [0.1, 1.35, 0.12], [x * 1.03, 1.1, -1.2 + i * 1.1], loose); } for (let k = 0; k < 3; k++) b.box('planks', [2.4, 0.3, 0.05], [0, 1.14 + k * 0.32, 3.44], loose);
  if (load === 'canvas') b.at(0, 2.35, 1.0, 0, () => b.sheet('canvas', 2.6, 5, (u, v) => 0.35 * Math.sin(u * PI) + 0.05 * Math.sin(v * 15) + (u < 0.06 || u > 0.94 ? -0.35 : 0), 14, 12)); else for (let i = 0; i < 9; i++) b.box(i % 4 ? 'planks' : 'canvas', [0.7, 0.42, 0.9], [-0.75 + (i % 3) * 0.75, 1.12 + (i > 5 ? 0.43 : 0), -0.6 + Math.floor((i % 6) / 3) * 1.1 + (i > 5 ? 0.5 : 0)], loose);
  b.solid([2.5, 2.7, 7.2], [0, 0, 0]);
}
function stand(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  const y = (x: number, z: number) => t.heightAt(x, z); b.group('m4_bus', 21.4, y(21.4, 69), 69, 0.12, () => bus(b, 'cloth_blue', 'SONAPANI')); b.group('m4_bus', 25.2, y(25.2, 68), 68, 0.05, () => bus(b, 'cloth_green', 'DEVGARH'));
  b.group('m4_army', 8, y(8, 75.6), 75.6, 1.3, () => truck(b)); fp.push({ x: 8, z: 75.6, w: 2.5, d: 7, yaw: 1.3, kind: 'military' }); b.group('m4_tent', 2.4, y(2.4, 66.4), 66.4, 0.1, () => tent(b, 3.6, 4.6)); fp.push({ x: 2.4, z: 66.4, w: 3.6, d: 4.6, yaw: 0.1, kind: 'military' });
  for (const [x, z, yaw, k] of [[9.4, 58.6, 0.08, 1], [9.0, 67.2, -0.05, 2]]) b.group(`m4_home${k}+@home_lorry${k}`, x, y(x, z), z, yaw, () => truck(b));
  b.group('m4_shelter', 15.4, y(15.4, 57.6), 57.6, 0, () => { b.box('concrete', [5.4, 0.14, 2.4], [0, 2.5, 0], loose); b.box('concrete', [5.4, 2.5, 0.16], [0, 0, -1.1]); for (const x of [-2.5, 2.5]) b.box('concrete', [0.2, 2.5, 0.2], [x, 0, 1]); b.box('concrete', [4.6, 0.45, 0.45], [0, 0, -0.7]); b.sign(['BUS STAND DEVGARH'], 3, 0.36, [0, 2.36, 1.13], 0, 'board'); b.sign(['SONAPANI     NO SERVICE', 'KUHASA        NO SERVICE', 'SHERPURA      6 AM', 'BRIDGE         CLOSED'], 1.5, 0.9, [-1.4, 1.62, -1.0], 0, 'tag'); });
}
/** The yard of the works company, a kilometre from anybody who might ask. */
function yard(b: StructureBuilder, t: TerrainData, wires: Wire[], fp: Footprint[]) {
  const { x0, x1, z0, z1, gate, gap } = YARD, wallAt = (ax: number, az: number, bx: number, bz: number) => { const n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / 3)); for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f, L = Math.hypot(bx - ax, bz - az) / n; b.group('m4_ywall', x, t.heightAt(x, z), z, Math.atan2(-(bz - az), bx - ax), () => { b.box('concrete', [L + 0.02, 2.5, 0.2], [0, -0.4, 0]); b.box('concrete', [0.34, 2.7, 0.34], [-L / 2, -0.4, 0], loose); b.bar('steel', [-L / 2, 2.3, 0], [L / 2, 2.3, 0], 0.01, 3); }); } };
  wallAt(x0, z0, gate - 2.6, z0); wallAt(gate + 2.6, z0, x1, z0); wallAt(x0, z0, x0, gap - 1.1); wallAt(x0, gap + 1.1, x0, z1); wallAt(x0, z1, x1 - 6, z1);
  for (let z = z0 + 1; z < z1; z += 4) b.group('m4_ywall', x1, t.heightAt(x1, z), z, 0, () => { b.box('steel', [0.07, 1.6, 0.07], [0, -0.2, 0]); for (const h of [0.5, 0.95, 1.35]) b.bar('steel', [0, h, 0], [0, h, 4], 0.01, 3); });
  b.group('m4_gate', gate, t.heightAt(gate, z0), z0, 0, () => { for (const s of [-1, 1]) { b.box('concrete', [0.5, 3, 0.5], [s * 2.6, -0.4, 0]); b.at(s * 2.4, 0.1, 0.1, s * -1.9 + (s < 0 ? PI : 0) * 0, () => { b.box('corrugated', [2.3, 2, 0.05], [s < 0 ? 1.15 : -1.15, 0, 0]); }); } b.sign(['SARAL HEADWORKS PVT LTD', 'TRANSPORT YARD', 'NO ENTRY  NO QUESTIONS AT THE GATE'], 2.6, 0.9, [-4.6, 1.5, -0.13], PI, 'board'); });
  const lampPost = (x: number, z: number, h: number, yaw: number) => { b.group('m4_ylamps', x, t.heightAt(x, z), z, yaw, () => { b.cyl('steel', 0.06, 0.09, h, [0, -0.2, 0], 8, { solid: true }); b.box('dark', [0.5, 0.36, 0.24], [0, h - 0.3, 0.1], loose); }); b.group('m4_yglow@yard_lamps', x, t.heightAt(x, z), z, yaw, () => b.box('lamp', [0.42, 0.28, 0.04], [0, h - 0.26, 0.24], loose)); }; lampPost(33.2, 105.4, 5, 0.3); lampPost(39.6, 121.6, 4.6, 0); lampPost(21, 131, 3.4, PI / 2);
  rooms(b, t, fp, 'm4_office', ROOMS.office, { walls: 'plaster', roof: 'corrugated', step: [1.2], s: [{ x: 1.2, w: 1.15, h: 2.1, kind: 'door', leaf: { id: 'depot_office', label: 'Works Office', open: false, mat: 'planks' } }, { x: -1.9, w: 1.3, y: 1, h: 1, kind: 'window' }], w: [{ x: 0, w: 1, y: 1.1, h: 0.8, kind: 'window' }], e: [{ x: 0.6, w: 1.0, h: 2.05, kind: 'door', leaf: { id: 'depot_back', label: 'Side Door', open: false, mat: 'planks' } }] }, () => {
    bulb(b, -0.6, 0); paper(b, ['GOING UP TODAY', 'LORRY 1  PIPE', 'LORRY 2  GALLERY ONE', 'LORRY 3  THE CUT'], 1.1, 0.8, [-1.7, 1.75, -2.43], 0, 'board'); b.box('planks', [2.2, 0.04, 0.3], [-2.6, 1.95, -2.3], loose); for (let i = 0; i < 6; i++) b.box(i % 2 ? 'cloth_red' : 'olive', [0.07, 0.3, 0.22], [2.8 + i * 0.09, 1.72, -1.7], loose); for (let i = 0; i < 14; i++) b.box('white', [0.21, 0.004, 0.3], [-0.4 + Math.sin(i * 7) * 1.2, 0.01 + i * 0.001, 1.1 + Math.cos(i * 5) * 0.7], { solid: false, r: [0, i, 0] });
    b.cyl('steel', 0.14, 0.12, 0.34, [-3.3, 0, -0.6], 12, loose); b.box('dark', [0.2, 0.05, 0.2], [-3.3, 0.32, -0.6], loose);
  }, 'military');
  rooms(b, t, fp, 'm4_cold', ROOMS.cold, { walls: 'whitewash', roof: 'corrugated', step: [0.6], s: [{ x: 0.6, w: 1.2, h: 2.05, kind: 'door', leaf: { id: 'cold', label: 'Cold Store', open: false, mat: 'steel' } }] }, () => {
    for (const z of [-2.05]) b.box('canvas', [5, 2.4, 0.05], [0, 0, z], loose); b.box('planks', [1.1, 0.3, 2], [1.9, 0, 0.9]); b.sheetAt('fieldgreen', [1.9, 0.32, 0.9], 1.0, 1.8, (u, v) => 0.05 + 0.04 * Math.sin(v * 8 + u * 3)); for (let i = 0; i < 9; i++) paper(b, ['.  .  .  .  .  .', '.  .  .  .  .'], 0.16, 0.22, [-1.6 + i * 0.2, 1.35 + (i % 2) * 0.05, -2.0], 0, 'register');
  });
  b.group('m4_coldsign', 48, t.heightAt(48, 134.5), 134.5, -PI / 2, () => { b.sign(['COLD STORE', 'APPLES ONLY'], 1.4, 0.5, [-1.4, 1.9, 2.42], 0, 'stencil'); b.bar('steel', [0.1, 1.3, 2.5], [1.2, 1.3, 2.5], 0.03, 6); });
  // the company has put up a fence of old roof sheets, so that the town does not see what is loaded at the gate. It works in both directions
  b.group('m4_hoarding', 23.9, t.heightAt(23.9, 98.8), 98.8, 0.77, () => { for (let i = 0; i < 7; i++) { const x = -3 + i, y = t.heightAt(23.9 + x * 0.72, 98.8 - x * 0.7) - t.heightAt(23.9, 98.8); b.box('corrugated', [1.03, 2.5 + (i % 3) * 0.07, 0.04], [x, y + 0.08, (i % 2) * 0.03], { solid: false, r: [0, 0, 0.012 * ((i * 5) % 3) - 0.012] }); if (i % 2 === 0) { b.box('bark', [0.1, 2.75, 0.1], [x - 0.42, y - 0.1, -0.1], loose); b.box('bark', [0.07, 2.2, 0.07], [x - 0.42, y - 0.1, -0.62], { solid: false, r: [0.45, 0, 0] }); } } b.solid([7, 2.6, 0.16], [0, 0, 0]); }); fp.push({ x: 23.9, z: 98.8, w: 7, d: 0.6, yaw: 0.77, kind: 'military' });
  // timber for the tunnel, stacked along the river side: whoever keeps low behind it is not seen from the lamp
  for (const [x, z, yaw] of [[49.9, 115.9, -0.03], [49.9, 119.6, 0.03], [50, 123.4, 0], [49.8, 127.2, -0.02], [43.7, 131.9, 1.6], [22.4, 137, 0.88]]) { b.group('m4_timber', x, t.heightAt(x, z), z, yaw, () => { for (let r = 0; r < 6; r++) for (let i = 0; i < 4; i++) b.box(r % 2 ? 'planks' : 'bark', [0.27, 0.2, 3.3 + ((i * 7 + r * 3) % 5) * 0.06], [-0.44 + i * 0.29, 0.1 + r * 0.24, ((i + r) % 3) * 0.05 - 0.05], loose); b.sheetAt('canvas', [0, 1.56, 0.3], 1.5, 2.4, (u, v) => (u < 0.1 || u > 0.9 ? -0.24 : 0) + 0.02 * Math.sin(v * 9 + u * 5)); b.solid([1.2, 1.62, 3.4], [0, 0, 0]); }); fp.push({ x, z, w: 1.2, d: 3.4, yaw, kind: 'military' }); }
  // loading shed over the crates, coal behind it, and the gap in the wall that the coal hides
  b.group('m4_shed', 25, t.heightAt(25, 131), 131, 0, () => { for (const x of [-4, 4]) for (const z of [-5, 0, 5]) b.box('steel', [0.14, 3.2, 0.14], [x, 0, z]); b.box('corrugated', [8.8, 0.06, 10.8], [0, 3.25, 0], { solid: false, r: [0, 0, 0.05] }); for (const z of [-5, 0, 5]) b.bar('steel', [-4, 3.1, z], [4, 3.3, z], 0.05, 6); }); fp.push({ x: 25, z: 131, w: 8.8, d: 10.8, yaw: 0, kind: 'military' });
  const heap = (x: number, z: number, s: number) => b.group('m4_coal', x, t.heightAt(x, z), z, x, () => { const r = mulberry32(Math.round(x * 7)); b.cyl('dark', 0.25 * s, 1.9 * s, 1.5 * s, [0, -0.1, 0], 11); for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = (0.4 + r() * 1.5) * s; b.geo('dark', STONE, [Math.cos(a) * d, Math.max(0.05, 1.4 * s - d * 0.76), Math.sin(a) * d], { s: [0.16, 0.12, 0.15], r: [r(), r(), 0] }); } b.solid([2.5 * s, 1.4 * s, 2.5 * s], [0, 0, 0]); }); heap(21.2, 136, 1); heap(19.4, 133.4, 0.8); heap(13.6, 135.4, 1.05);
  b.group('m4_lorry1+@yard_lorry1', 32.6, t.heightAt(32.6, 116), 116, PI + 0.08, () => lorry(b, 'boxes')); b.group('m4_lorry2+@yard_lorry2', 34.8, t.heightAt(34.8, 131), 131, 0.12, () => lorry(b, 'canvas')); for (const [x, z] of [[32.6, 116], [34.8, 131]]) fp.push({ x, z, w: 2.5, d: 7.2, yaw: 0, kind: 'military' });
  for (let i = 0; i < 4; i++) b.group('m4_pipes', 46 + (i % 2) * 0.1, t.heightAt(46, 123.5), 122.4 + i * 0.52, 0, () => b.cyl('steel', 0.23, 0.23, 6, [-3, 0.24, 0], 14, { r: [0, 0, -PI / 2] })); b.group('m4_pipes', 46, t.heightAt(46, 123.2), 123.2, 0, () => b.solid([6, 0.8, 2.2], [0, 0, 0]));
  sagWire(wires, [21, t.heightAt(21, 131) + 3.1, 131], [21.6, t.heightAt(21.6, 141.6) + 0.8, 141.6], 0.3); sagWire(wires, [21, t.heightAt(21, 131) + 3.1, 131], [39.6, t.heightAt(39.6, 121.6) + 4.2, 121.6], 0.6); sagWire(wires, [39.6, t.heightAt(39.6, 121.6) + 4.2, 121.6], [33.2, t.heightAt(33.2, 105.4) + 4.6, 105.4], 0.6);
}
function mill(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  b.group('m4_mill', -10, t.heightAt(-10, -152), -152, 0, () => {
    for (const x of [-6.8, -2.3, 2.3, 6.8]) for (const z of [-4, 4]) b.cyl('bark', 0.12, 0.14, z > 0 ? 3.5 : 3.9, [x, -0.1, z], 9, { solid: true }); b.box('corrugated', [14.8, 0.05, 9.2], [0, 3.72, 0], { solid: false, r: [0.05, 0, 0] }); for (const x of [-6.8, -2.3, 2.3, 6.8]) b.bar('bark', [x, 3.75, -4], [x, 3.45, 4], 0.08, 7); b.at(0, 0, -4.2, 0, () => b.wall('weatherboard', 13.6, 2.6, 0.08)); b.at(-6.9, 0, 0, PI / 2, () => b.wall('weatherboard', 8, 2.6, 0.08));
    b.box('planks', [3.4, 0.08, 0.9], [3.6, 0.78, -1.6]); for (const x of [2.2, 5]) b.box('planks', [0.1, 0.78, 0.8], [x, 0, -1.6]); b.cyl('steel', 0.42, 0.42, 0.02, [3.6, 0.95, -1.6], 24, { r: [PI / 2, 0, 0] }); b.sign(['ALL HEADS COUNTED', 'NOON  41', 'SIX  41'], 1.2, 0.7, [-3.4, 1.7, -4.13], 0, 'tag');
    const C: MatName[] = ['cloth_red', 'fieldgreen', 'cloth_blue', 'canvas', 'cloth_green', 'olive', 'cloth_yellow']; for (let i = 0; i < 9; i++) { const x = -5.8 + (i % 5) * 1.5, z = -2.6 + Math.floor(i / 5) * 2.1; b.box('hay', [1.0, 0.09, 1.7], [x, 0, z], loose); b.sheetAt(C[i % 7], [x, 0.1, z], 1.02, 1.5, (u, v) => 0.05 + (i % 3 ? 0.03 : 0.17) * Math.sin(u * PI) * Math.sin(v * PI) + 0.02 * Math.sin(v * 11 + u * 6)); } for (let i = 0; i < 5; i++) b.box(C[i], [0.55, 0.36, 0.4], [-6.2 + i * 0.7, 0, 3.0 - (i % 2) * 0.2], loose);
  }); fp.push({ x: -10, z: -152, w: 14.8, d: 9.2, yaw: 0, kind: 'civil' });
  for (const [x, z, yaw] of [[4.4, -152, 0.1], [6, -147, 1.5]]) b.group('m4_logs', x, t.heightAt(x, z), z, yaw, () => { for (let r = 0; r < 3; r++) for (let i = 0; i < 4 - r; i++) b.cyl('bark', 0.2, 0.23, 3.6, [-0.7 + i * 0.45 + r * 0.22, 0.2 + r * 0.36, -1.8], 9, { r: [PI / 2, 0, 0] }); b.solid([2, 1, 3.6], [0, 0, 0]); });
  // a wall of rock and boards at the bend: whoever stands behind it cannot be seen from the cut
  for (let i = -4; i < 7; i++) { const x = 7.4 + i * 1.5, z = -126.4 + i * 0.35; b.group('m4_bend', x, t.heightAt(x, z), z, i, () => stone(b, [0, 0.5, 0], [0.95, 0.95, 0.75], i)); b.group('m4_bend', x, t.heightAt(x, z), z, -0.23, () => { for (let k = 0; k < 3; k++) b.box(k % 2 ? 'weatherboard' : 'planks', [1.56, 0.3, 0.05], [0, 1.0 + k * 0.33, 0.28 + (k % 2) * 0.03], { solid: false, r: [0, 0, 0.02 * ((i * 5 + k * 3) % 3) - 0.02] }); b.box('bark', [0.12, 2.1, 0.12], [-0.72, 0, 0.2], loose); b.solid([1.56, 2.0, 1.1], [0, 0, 0]); }); }
}
function heights(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  for (const [x, z, r] of [[-108, -60, 5.6], [-117.4, -57.6, 3.6]]) b.group('m4_floors', x, t.heightAt(x, z), z, 0, () => { b.cyl('stone', r, r + 0.2, 0.3, [0, -0.2, 0], 30); for (let i = 0; i < Math.round(r * 5.4); i++) { const a = (i / Math.round(r * 5.4)) * 6.28; if (Math.sin(a) > 0.85) continue; stone(b, [Math.cos(a) * r, 0.24, Math.sin(a) * r], [0.36, 0.24, 0.26], -a); } b.cyl('bark', 0.06, 0.08, 1.6, [0, 0.1, 0], 7, { solid: true }); b.solid([r * 1.7, 0.1, r * 1.7], [0, 0, 0]); });
  b.group('m4_hayshed', -118, t.heightAt(-118, -68), -68, 0, () => { for (const x of [-4.6, 0, 4.6]) for (const z of [-2.6, 2.6]) b.cyl('bark', 0.09, 0.11, z > 0 ? 2.7 : 2.3, [x, -0.1, z], 8, { solid: true }); b.box('slate', [10.4, 0.1, 6.6], [0, 2.5, 0], { solid: false, r: [-0.09, 0, 0] }); b.at(0, 0, -2.7, 0, () => b.wall('stone', 9.4, 2.2, 0.35)); b.at(-4.7, 0, 0, PI / 2, () => b.wall('stone', 5.2, 1.5, 0.35)); for (const [x, s] of [[-3, 1], [2.9, 0.9]]) { b.cyl('hay', 1.05 * s, 1.25 * s, 1.4 * s, [x, 0, -1.2], 14); b.solid([2 * s, 1.4 * s, 2 * s], [x, 0, -1.2]); } }); fp.push({ x: -118, z: -68, w: 10, d: 6, yaw: 0, kind: 'civil' });
  // potato terraces between the town and the spur
  for (const [a, c, e, f] of [[-34, -62, -30, -92], [-54, -64, -58, -100], [-34, -66, -26, -70], [-60, -34, -76, -44], [-70, -20, -84, -30], [-44, -128, -36, -142]] as const) terraceWall(b, t, a, c, e, f, `m4_terr${Math.round(a)}`);
  for (const [x, z, s] of [[-30, -74, 0.9], [-56, -72, 1], [-28, -80, 0.8], [-66, -36, 0.9], [-20, 52, 1], [-104, -70, 0.9]]) b.group('m4_hay', x, t.heightAt(x, z), z, x, () => { b.cyl('hay', 0.95 * s, 1.15 * s, 1.1 * s, [0, 0, 0], 14); b.cyl('hay', 0.05, 1.2 * s, 1.15 * s, [0, 1.1 * s, 0], 14); b.solid([1.9 * s, 1.9 * s, 1.9 * s], [0, 0, 0]); });
}
/** The road through the spur. A works lorry has stood across it since the morning, and nothing is wrong with its axle. */
function cut(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  b.group('m4_block_lorry+@cut_lorry', 25.6, t.heightAt(25.6, -106.4), -106.4, 0.85, () => lorry(b, 'canvas')); fp.push({ x: 25.6, z: -106.4, w: 2.5, d: 7.2, yaw: 0.85, kind: 'military' });
  b.group('m4_cutlamp@cut_lamps', 24.4, t.heightAt(24.4, -112.4), -112.4, 0, () => { b.box('lamp', [0.14, 0.2, 0.14], [0, 1.2, 0], loose); }); b.group('m4_cutpost', 24.4, t.heightAt(24.4, -112.4), -112.4, 0, () => { b.cyl('steel', 0.03, 0.03, 1.3, [0, -0.1, 0], 6); b.sign(['ROAD CLOSED', 'BROKEN AXLE'], 0.7, 0.4, [0, 0.8, -0.05], PI, 'stencil'); });
}

/** Everything that was built, parked or grown in Devgarh. */
export function buildDevgarh(t: TerrainData): WorldLayout {
  const b = new StructureBuilder(), wires: Wire[] = [], coils: Coil[] = [], footprints: Footprint[] = [];
  school(b, t, wires, footprints); shop(b, t, footprints); clinic(b, t, footprints); block(b, t, wires, footprints); street(b, t, wires, footprints); river(b, t, wires, footprints); stand(b, t, footprints); yard(b, t, wires, footprints); mill(b, t, footprints); heights(b, t, footprints); cut(b, t, footprints);
  const all = scatter(t, { seed: 20264, trees: 520, stray: 0.008, treeline: 190, rocks: 380, tries: [11000, 5600], models: ['rock_07', 'rock_moss_set_01', 'rock_09', 'namaqualand_boulder_05', 'namaqualand_boulder_04'], open: [{ x: 0, z: 0, r: 58 }, { x: -38, z: 8, r: 30 }, { x: -112, z: -62, r: 22 }, { x: 36, z: 124, r: 30 }, { x: -9, z: -148, r: 20 }] });
  for (const [x, z, yaw, s] of [[33, -118, -2.2, 1.7], [15.4, -98, 0.9, 1.7], [36, -100, -1.4, 1.5], [-84, -86, 1.2, 1.8], [-90, 20, 1.5, 2], [-70, 92, 1.4, 1.8]]) all.rocks.push({ x, y: t.heightAt(x, z) - 1.2, z, model: 'rock_face_01', yaw, tilt: 0, s });
  const wet = (o: { x: number; z: number }) => Math.abs(o.x - RIVER(o.z)) < 15.5, clear = (o: { x: number; z: number }) => !wet(o) && !(Math.abs(o.x) < 34 && Math.abs(o.z) < 56) && !footprints.some((f) => Math.hypot(o.x - f.x, o.z - f.z) < Math.max(f.w, f.d) / 2 + 2.6);
  return assemble(t, { builder: b, trees: all.trees.filter(clear), rocks: all.rocks.filter((r) => r.model === 'rock_face_01' || clear(r)), wires, coils, footprints }, PROPS_04, FLOORS);
}
