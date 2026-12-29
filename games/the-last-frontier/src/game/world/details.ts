import * as THREE from 'three';
import { ROADS } from '../../data/world/layout';
import { mulberry32 } from '../../utils/math';
import type { MatName, StructureBuilder } from './StructureBuilder';
import type { Footprint, Wire } from './structures';
import type { TerrainData } from './terrainData';

/** Second layer of set dressing: weathered, used-looking detail on top of the plain buildings from structures.ts. */
export interface Coil { p: THREE.Vector3[] }
type V3 = [number, number, number];
const PI = Math.PI, loose = { solid: false } as const;
const wire = (out: Wire[], a: V3, b: V3, sag: number) => { out.push({ a: new THREE.Vector3(...a), b: new THREE.Vector3(...b), sag }); };
const PEBBLE = (() => { const g = new THREE.IcosahedronGeometry(1, 1), p = g.getAttribute('position'), v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.86 + 0.16 * Math.sin(v.x * 3.1 + v.y * 2.3) * Math.cos(v.z * 2.9 - v.x) + 0.05 * Math.sin(v.y * 9 + v.z * 7); p.setXYZ(i, v.x * k, v.y * k, v.z * k); } g.computeVertexNormals(); return g; })();

export function aircon(b: StructureBuilder, x: number, y: number, z: number, yaw: number) {
  b.at(x, y, z, yaw, () => {
    b.box('white', [0.86, 0.6, 0.3], [0, 0, 0.17], loose); b.geo('dark', new THREE.CylinderGeometry(0.22, 0.22, 0.02, 18).rotateX(PI / 2), [-0.12, 0.3, 0.325]); for (let i = -2; i <= 2; i++) b.box('steel', [0.44, 0.012, 0.015], [-0.12, 0.3 + i * 0.08, 0.335], loose);
    for (const s of [-0.3, 0.3]) b.box('steel', [0.05, 0.05, 0.34], [s, -0.05, 0.16], loose); b.bar('dark', [0.36, 0.08, 0.05], [0.36, -1.1, 0.03], 0.022, 5);
  });
}
/** Downpipe, conduit and junction box: the clutter that makes a flat wall read as a used building. */
export function servicePipes(b: StructureBuilder, x: number, h: number, z: number, yaw: number) {
  b.at(x, 0, z, yaw, () => { b.bar('steel', [0, 0.12, 0.09], [0, h, 0.09], 0.05, 7); b.bar('steel', [0, 0.12, 0.09], [0, 0.03, 0.34], 0.05, 7); for (const y of [0.7, h * 0.55, h - 0.35]) b.box('dark', [0.16, 0.04, 0.06], [0, y, 0.05], loose); b.bar('dark', [0.3, 1.35, 0.03], [0.3, h, 0.03], 0.016, 5); b.box('olive', [0.26, 0.36, 0.12], [0.3, 1.05, 0.06], loose); });
}
export function container(b: StructureBuilder, mat: MatName = 'olive') { // 20 ft stores container, doors towards +Z
  const W = 2.44, H = 2.55, D = 6.06; b.box(mat, [W - 0.1, H - 0.16, D - 0.1], [0, 0.14, 0], loose); b.solid([W, H + 0.12, D], [0, 0, 0]);
  for (const x of [-W / 2 + 0.06, W / 2 - 0.06]) { for (const z of [-D / 2 + 0.07, D / 2 - 0.07]) { b.box(mat, [0.14, H, 0.16], [x, 0.1, z], loose); b.box('dark', [0.18, 0.13, 0.2], [x, 0, z], loose); b.box('dark', [0.18, 0.12, 0.2], [x, H + 0.02, z], loose); } b.box(mat, [0.13, 0.16, D], [x, 0.08, 0], loose); b.box(mat, [0.13, 0.12, D], [x, H, 0], loose); for (let i = 0; i < 21; i++) b.box(mat, [0.05, H - 0.34, 0.13], [x + Math.sign(x) * 0.005, 0.24, -D / 2 + 0.32 + i * 0.271], loose); }
  for (const z of [-D / 2 + 0.05, D / 2 - 0.05]) for (const y of [0.08, H]) b.box(mat, [W, 0.14, 0.12], [0, y, z], loose);
  for (const s of [-1, 1]) { b.box(mat, [1.08, H - 0.32, 0.05], [s * 0.56, 0.24, D / 2 - 0.02], loose); for (const o of [0.22, 0.42]) { b.bar('steel', [s * (0.56 + o - 0.3), 0.24, D / 2 + 0.05], [s * (0.56 + o - 0.3), H - 0.1, D / 2 + 0.05], 0.02, 5); b.box('dark', [0.05, 0.05, 0.3], [s * (0.56 + o - 0.3), 1.15, D / 2 + 0.06], { solid: false, r: [0, PI / 2, 0] }); } }
}
function camoNet(b: StructureBuilder, w: number, d: number, h: number, edge: number) {
  const f = (u: number, v: number) => { const e = Math.min(u, 1 - u, v, 1 - v) * 2, ridge = Math.abs(Math.sin(u * PI * 2)) * 0.45 + Math.abs(Math.sin(v * PI)) ** 3 * 0.25; return h - ridge * Math.min(1, e * 4) - (h - edge) * Math.pow(1 - Math.min(1, e * 2.4), 2) + Math.sin(u * 23 + v * 17) * 0.05; };
  b.sheet('net', w, d, f, 22, 16);
  for (const u of [0.2, 0.5, 0.8]) for (const v of [0.2, 0.8]) { const x = (u - 0.5) * w, z = (v - 0.5) * d; b.cyl('steel', 0.035, 0.045, f(u, v), [x, 0, z], 7, { solid: true }); }
  for (const [u, v] of [[0, 0], [0.5, 0], [1, 0], [0, 1], [0.5, 1], [1, 1], [0, 0.5], [1, 0.5]]) { const x = (u - 0.5) * w, z = (v - 0.5) * d, k = 1.13; b.bar('rope', [x, f(u, v), z], [x * k, 0, z * k], 0.01, 3); b.box('steel', [0.03, 0.25, 0.03], [x * k, -0.05, z * k], loose); }
}
function vsat(b: StructureBuilder, r = 0.95) {
  const dish = new THREE.SphereGeometry(r, 22, 8, 0, PI * 2, 0, 0.95); for (let i = 0; i < 3; i++) b.bar('steel', [0, 1.15, 0], [Math.cos(i * 2.1) * 0.75, 0, Math.sin(i * 2.1) * 0.75], 0.03, 6);
  for (const s of [[1, -0.55, 1], [0.99, -0.545, 0.99]] as V3[]) b.geo('white', dish, [0, 1.75, -0.15], { r: [-1.0, PI, 0], s }); b.bar('steel', [0, 1.25, 0.1], [0, 1.95, -0.85], 0.02, 5); b.box('dark', [0.14, 0.14, 0.2], [0, 1.9, -0.9], loose); b.box('olive', [0.55, 0.4, 0.4], [0.9, 0, 0.5]); b.solid([1.2, 2.2, 1.2], [0, 0, 0]);
}
function waterTank(b: StructureBuilder, h: number) {
  for (const x of [-0.8, 0.8]) for (const z of [-0.8, 0.8]) b.box('steel', [0.1, h, 0.1], [x, 0, z]); for (const s of [-0.8, 0.8]) { b.bar('steel', [-0.8, 0.3, s], [0.8, h - 0.2, s], 0.025, 5); b.bar('steel', [s, h - 0.2, -0.8], [s, 0.3, 0.8], 0.025, 5); }
  b.box('planks', [2, 0.08, 2], [0, h, 0], loose); b.cyl('dark', 0.82, 0.85, 1.35, [0, h + 0.08, 0], 22); for (let i = 0; i < 4; i++) b.geo('dark', new THREE.TorusGeometry(0.85, 0.035, 6, 24).rotateX(PI / 2), [0, h + 0.3 + i * 0.32, 0]); b.cyl('dark', 0.25, 0.8, 0.22, [0, h + 1.43, 0], 20); b.bar('steel', [0.6, h, 0.6], [0.6, 0.4, 0.6], 0.03, 6); b.bar('steel', [0.6, 0.45, 0.6], [1.1, 0.45, 0.6], 0.025, 6);
}
/** Two-tone wall base as painted on hill cantonment buildings. Spans are [from, to] along each wall seen from outside. */
function dado(b: StructureBuilder, len: number, z: number, yaw: number, gaps: [number, number][], h = 0.95) {
  b.at(0, 0, 0, yaw, () => { let c = -len / 2; for (const [l, r] of [...gaps, [len / 2, len / 2] as [number, number]]) { if (l - c > 0.02) { b.box('fieldgreen', [l - c, h, 0.02], [(l + c) / 2, 0, z + 0.005], loose); b.box('clay', [l - c, 0.05, 0.03], [(l + c) / 2, h, z + 0.005], loose); } c = r; } });
}

export function fobDetails(b: StructureBuilder, t: TerrainData, y: number, coils: Coil[], wires: Wire[], fp: Footprint[]) {
  const X = 38, A = 27.5, B = 94.5, G = 5;
  b.group('fob_wire', 0, y, 0, 0, () => { for (const [x0, z0, x1, z1] of [[-X, B, -G, B], [G, B, X, B], [-X, A, -G, A], [G, A, X, A], [-X, A, -X, B], [X, A, X, B]]) { const g = Math.max(t.heightAt(x0, z0), t.heightAt(x1, z1), t.heightAt((x0 + x1) / 2, (z0 + z1) / 2)) - y; b.coil(coils, [x0, g + 1.42, z0], [x1, g + 1.42, z1]); } });
  b.group('fob_net', -18, y, 36.2, 0, () => camoNet(b, 14, 11.5, 4.3, 2.5));
  for (const [i, z] of [[0, 47.5], [1, 55.2]] as const) { b.group(`fob_stores${i}`, 34.7, y, z, 0, () => { container(b, i ? 'corrugated' : 'olive'); b.sign([i ? 'STORES 2' : 'STORES 1', 'RATIONS AND TENTAGE'], 1.3, 0.4, [-1.26, 1.7, 0], -PI / 2, 'stencil'); }); fp.push({ x: 34.7, z, w: 2.4, d: 6, yaw: 0, kind: 'military' }); }
  b.group('fob_water', -31.4, y, 70.5, 0.1, () => waterTank(b, 2.9));
  b.group('fob_vsat', -30.6, y, 63.2, -0.5, () => vsat(b)); b.group('fob_vsat', -30, y, 0, 0, () => { b.bar('dark', [-0.2, 0.03, 63.6], [2.2, 0.03, 64.4], 0.025); b.bar('dark', [2.2, 0.03, 64.4], [3.8, 0.03, 64.2], 0.025); b.bar('dark', [1.6, 0.03, 57.6], [3.8, 0.03, 58.8], 0.025); });
  b.group('fob_command', -20, y + 0.16, 62, 0, () => { // painted dado, cooling units, grilles, roof tank and duckboards
    dado(b, 12, 4.5, 0, []); dado(b, 12, 4.5, PI, []); dado(b, 9, 6, PI / 2, [[-0.8, 0.8]]); dado(b, 9, 6, -PI / 2, []);
    aircon(b, 0, 1.75, -4.5, PI); aircon(b, -4.6, 1.75, -4.5, PI); aircon(b, -6, 1.75, 2.4, -PI / 2); servicePipes(b, -5.6, 3.3, 4.5, 0); servicePipes(b, 5.5, 3.3, -4.5, PI); servicePipes(b, 6, 3.3, 3.95, PI / 2);
    for (const [x, z, yaw] of [[-3, 4.5, 0], [2.5, 4.5, 0], [-3, -4.5, PI], [6, 2.8, PI / 2], [6, -2.8, PI / 2]]) b.at(x, 1, z, yaw, () => { for (let i = -3; i <= 3; i++) b.box('steel', [0.018, 1.08, 0.018], [i * 0.19, 0.01, 0.06], loose); for (const h of [0.35, 0.75]) b.box('steel', [1.38, 0.018, 0.022], [0, h, 0.062], loose); b.box('limewash', [1.7, 0.09, 0.42], [0, 1.2, 0.2], loose); });
    b.cyl('dark', 0.6, 0.62, 1.0, [3.8, 3.38, -2.8], 18); b.box('steel', [0.06, 0.06, 5.5], [3.2, 3.4, -0.4], loose); for (const x of [-1.6, 1.4]) b.sandbags(2.6, 2, [x, 3.8, 4.6], 0);
    b.box('limewash', [0.8, 0.1, 2.4], [6.65, -0.1, 0]); b.box('steel', [0.12, 0.16, 0.12], [6.14, 2.35, 1.2], loose); b.box('lamp', [0.1, 0.12, 0.2], [6.2, 2.25, 1.2], loose);
    for (let i = 0; i < 17; i++) b.box('planks', [0.3, 0.035, 1.35], [7.4 + i * 0.44, -0.16 + 0.03, 0], { solid: false, r: [0, Math.sin(i * 9) * 0.03, 0] }); for (const z of [-0.5, 0.5]) b.box('planks', [7.5, 0.04, 0.1], [10.9, -0.16, z], loose);
  });
  // Whitewashed stones along the internal road and the path to the command block
  b.group('fob_stones', 0, y, 0, 0, () => { const put = (x: number, z: number, i: number) => b.geo('whitewash', PEBBLE, [x, 0.03, z], { s: [0.13 + (i % 3) * 0.02, 0.09, 0.11 + (i % 2) * 0.02], r: [i, i * 2.1, 0] }); let i = 0; for (let z = 31; z < 91; z += 1.7) for (const x of [-3.9, 3.9]) { i++; if (x < 0 && Math.abs(z - 62) < 1.6) continue; put(x + Math.sin(i * 3.3) * 0.05, z, i); } for (let x = -12.6; x < -4.4; x += 1.2) for (const s of [-1.05, 1.05]) put(x, 62 + s, i++); for (let a = 0; a < 26; a++) put(-7.5 + Math.cos((a / 26) * PI * 2) * 2.1, 50 + Math.sin((a / 26) * PI * 2) * 2.1, a); });
  b.group('fob_bunker', 13.2, y, 31.4, 0, () => { b.sandbags(3.4, 8, [0, 0, -1.5], 0); b.sandbags(2.7, 8, [-1.6, 0, 0], PI / 2); b.sandbags(2.7, 8, [1.6, 0, 0], PI / 2); for (const x of [-1.5, 1.5]) for (const z of [-1.4, 1.3]) b.box('planks', [0.13, 2.05, 0.13], [x, 0, z]); for (const z of [-1.4, 0, 1.3]) b.box('planks', [3.7, 0.12, 0.14], [0, 2.05, z], loose); b.box('corrugated', [3.9, 0.05, 3.5], [0, 2.17, 0]); b.sandbags(3.4, 2, [0, 2.2, -0.9], 0); b.sandbags(3.4, 2, [0, 2.2, 0], 0); b.sandbags(3.4, 1, [0, 2.2, 0.9], 0); b.box('planks', [2.6, 0.06, 0.4], [0, 1.1, -1.15], loose); });
  for (const [i, z] of [[0, 45], [1, 61]] as const) b.group(`fob_hut${i}`, 24, y, z, PI / 2, () => { // sandbag skirts, roof vents, entrance steps
    for (const s of [-1, 1]) { b.sandbags(9, 3, [s * 3.35, 0, 0], PI / 2); b.box('concrete', [1.5, 0.12, 0.7], [0, 0, s * 7.1], loose); b.box('corrugated', [1.7, 0.05, 1.0], [0, 2.32, s * 6.85], { solid: false, r: [s * 0.12, 0, 0] }); }
    for (const v of [-3.2, 0.2, 3.4]) { b.cyl('steel', 0.13, 0.13, 0.5, [0, 3.1, v], 10); b.cyl('steel', 0.05, 0.24, 0.14, [0, 3.62, v], 10); } });
  b.group('fob_line', 0, y, 0, 0, () => { for (const z of [77.6, 85.4]) b.box('planks', [0.08, 1.9, 0.08], [-30.2, 0, z]); const c: MatName[] = ['cloth_white', 'cloth_green', 'cloth_green', 'cloth_white', 'cloth_blue']; for (let i = 0; i < 6; i++) b.geo(c[i % 5], new THREE.PlaneGeometry(i % 3 ? 0.62 : 0.9, i % 2 ? 0.8 : 1.05, 3, 3).translate(0, i % 2 ? -0.4 : -0.52, 0), [-30.2, 1.78 - Math.sin(((i + 0.8) / 7) * PI) * 0.12, 78.6 + i * 1.15], { r: [0, PI / 2, 0] }, false); });
  wire(wires, [-30.2, y + 1.85, 77.6], [-30.2, y + 1.85, 85.4], 0.14); wire(wires, [9.5, y + 5.6, 73], [24, y + 3.6, 61], 0.6); wire(wires, [8, y + 5.6, 34], [24, y + 3.6, 45], 0.6); wire(wires, [9.5, y + 5.6, 73], [-14, y + 3.6, 64], 0.9); wire(wires, [-9.5, y + 5.6, 89], [-17, y + 2.6, 81], 0.4);
}

/** Carved timber, painted joinery and working clutter for a hill house. Same local frame as `house` in structures.ts. */
export function houseDetails(b: StructureBuilder, w: number, d: number, floors: number, seed: number) {
  const h1 = 2.5, wallH = floors * 2.5, rise = d * 0.3, slope = Math.atan2(rise, d / 2), run = d / 2 + 0.65, L = run / Math.cos(slope), rnd = mulberry32(seed * 31);
  for (const s of [-1, 1]) for (const e of [-1, 1]) b.box('painted_wood', [0.06, 0.26, L], [e * (w / 2 + 0.66), wallH + 0.2 + rise - Math.tan(slope) * (run / 2) - 0.1, (s * run) / 2], { solid: false, r: [s * slope, 0, 0] }); // bargeboards
  b.bar('slate', [-w / 2 - 0.6, wallH + 0.42 + rise, 0], [w / 2 + 0.6, wallH + 0.42 + rise, 0], 0.11, 7);
  for (const s of [-1, 1]) for (let i = 0; i <= 5; i++) { const x = -w / 2 + (i * w) / 5; b.box('planks', [0.09, 0.1, 0.62], [x, wallH + 0.06, s * (d / 2 + 0.28)], { solid: false, r: [s * 0.22, 0, 0] }); }
  for (let i = 0; i < 12; i++) { const s = i % 2 ? 1 : -1, f = 0.25 + rnd() * 0.65, z = s * run * f; b.geo('stone', PEBBLE, [(rnd() - 0.5) * w, wallH + 0.46 + rise - Math.tan(slope) * Math.abs(z), z], { s: [0.17 + rnd() * 0.1, 0.09, 0.14], r: [s * slope, rnd() * 3, 0] }); } // stones that hold the slates down
  if (floors > 1) { for (let i = 0; i < 24; i++) b.box('painted_wood', [0.05, 0.62, 0.025], [-w / 2 + 0.15 + (i * (w - 0.3)) / 23, h1 + 0.36, d / 2 + 1.1], loose); b.box('painted_wood', [w, 0.18, 0.03], [0, h1 + 0.1, d / 2 + 1.14], loose); for (let i = 0; i < 7; i++) b.cyl('hay', 0.05, 0.09, 0.42, [-w / 2 + 0.7 + i * 0.27, h1 + 1.72 - (i % 2) * 0.05, d / 2 + 0.95], 7); b.bar('rope', [-w / 2 + 0.3, h1 + 2.16, d / 2 + 0.95], [w / 2 - 0.3, h1 + 2.16, d / 2 + 0.95], 0.01, 3); }
  for (const s of [-1, 1]) for (let y = 0; y < h1; y += 0.42) b.box('stone', [0.46 - (Math.round(y / 0.42) % 2) * 0.14, 0.38, 0.09], [s * (w / 2 - 0.2), 0.22 + y, d / 2 + 0.03], loose); // dressed corner stones
  const dx = ((seed % 3) - 1) * w * 0.22, side = dx > 0 ? -1 : 1; b.box('painted_wood', [1.35, 0.16, 0.2], [dx, 2.3, d / 2 + 0.06], loose); b.box('stone', [1.9, 0.12, 1.2], [dx, -0.1, d / 2 + 0.75], loose);
  for (let i = 0; i < 3; i++) { const r = 0.13 + rnd() * 0.08, x = dx + side * (0.95 + i * 0.36), z = d / 2 + 0.35; b.cyl('clay', r * 0.7, r, r * 1.6, [x, 0, z], 12); b.geo('clay', new THREE.TorusGeometry(r * 0.72, 0.018, 5, 14).rotateX(PI / 2), [x, r * 1.6, z]); }
  b.at(-side * (w / 2 + 0.35), 0, -0.4, PI / 2, () => { for (let r = 0; r < 6; r++) for (let i = 0; i < 11; i++) b.cyl('bark', 0.065, 0.075, 0.5, [-1.0 + i * 0.19 + (r % 2) * 0.09, 0.08 + r * 0.135, -0.25], 6, { r: [PI / 2, 0, 0] }); b.solid([2.2, 0.85, 0.5], [0, 0, 0]); b.box('slate', [2.5, 0.04, 0.8], [0, 0.98, 0], { solid: false, r: [0.12, 0, 0] }); }); // winter firewood under a lean-to
}

export function villageDetails(b: StructureBuilder, t: TerrainData) {
  const g = (x: number, z: number) => t.heightAt(x, z);
  for (const [x, z, s] of [[-66.5, -45.5, 1], [-68.6, -46.6, 0.8], [-49.5, -28.5, 0.9]]) b.group('village_hay', x, g(x, z), z, x, () => { b.cyl('hay', 0.95 * s, 1.15 * s, 1.1 * s, [0, 0, 0], 14); b.cyl('hay', 0.05, 1.2 * s, 1.15 * s, [0, 1.1 * s, 0], 14); b.cyl('bark', 0.03, 0.04, 2.7 * s, [0, 0, 0], 5); b.solid([1.9 * s, 1.9 * s, 1.9 * s], [0, 0, 0]); });
  const fence = (pts: [number, number][]) => { for (let k = 0; k < pts.length - 1; k++) { const [x0, z0] = pts[k], [x1, z1] = pts[k + 1], len = Math.hypot(x1 - x0, z1 - z0), n = Math.round(len / 1.5), yaw = Math.atan2(-(z1 - z0), x1 - x0); for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f; b.group('village_fence', x, g(x, z), z, yaw, () => { b.cyl('bark', 0.045, 0.06, 1.15, [-len / n / 2, -0.1, 0], 6); const lift = (g(x + (Math.cos(yaw) * len) / n / 2, z - (Math.sin(yaw) * len) / n / 2) - g(x - (Math.cos(yaw) * len) / n / 2, z + (Math.sin(yaw) * len) / n / 2)) / 2; for (const h of [0.4, 0.82]) b.bar('bark', [-len / n / 2, h - lift + Math.sin(i * 5 + h) * 0.04, 0.05], [len / n / 2, h + lift, 0.05], 0.035, 5); b.solid([len / n, 0.95, 0.12], [0, 0, 0]); }); } } };
  fence([[-72, -62], [-72, -70], [-60, -70.5]]); fence([[-83, -46], [-83, -31], [-79, -28.5]]);
  b.group('village_solar', -57.6, g(-57.6, -51), -51, 0.4, () => { b.cyl('steel', 0.04, 0.05, 2.4, [0, 0, 0], 7, { solid: true }); b.box('solar', [1.5, 0.04, 0.9], [0, 2.4, 0], { solid: false, r: [0.6, 0, 0] }); b.box('steel', [1.56, 0.03, 0.96], [0, 2.375, 0], { solid: false, r: [0.6, 0, 0] }); b.box('white', [0.24, 0.3, 0.12], [0, 1.2, 0.08], loose); });
  b.group('village_trough', -62.6, g(-62.6, -41.4), -41.4, 0.7, () => { b.box('stone', [1.8, 0.5, 0.7], [0, 0, 0]); b.box('glass', [1.5, 0.02, 0.44], [0, 0.49, 0], loose); });
}

export function commsDetails(b: StructureBuilder, y: number, wires: Wire[]) {
  b.group('comms_block', 111, y + 0.16, -106, 0, () => {
    dado(b, 10, 4, 0, []); dado(b, 10, 4, PI, []); dado(b, 8, 5, PI / 2, []); dado(b, 8, 5, -PI / 2, [[0.2, 1.8]]);
    aircon(b, 2.6, 1.8, -4, PI); aircon(b, 0.2, 1.8, -4, PI); aircon(b, 5, 1.8, -1.4, PI / 2); servicePipes(b, -4.5, 3.2, 4, 0); servicePipes(b, 4.5, 3.2, -4, PI);
    for (let i = 0; i < 9; i++) b.box('steel', [0.5, 0.05, 0.05], [0.4, 3.75, 4.3 + i * 0.75], loose); for (const x of [0.15, 0.65]) b.box('steel', [0.04, 0.12, 6.8], [x, 3.72, 7.5], loose); for (const x of [0.25, 0.4, 0.55]) b.bar('dark', [x, 3.82, 4], [x, 3.82, 10.6], 0.03, 5); for (const z of [6.4, 9]) b.box('steel', [0.08, 3.9, 0.08], [0.4, -0.16, z]);
  });
  b.group('comms_solar', 97.2, y, -113.6, 0.25, () => { for (const x of [-2.1, 0, 2.1]) { b.box('solar', [1.95, 0.05, 1.7], [x, 1.15, 0], { solid: false, r: [0.62, 0, 0] }); for (const s of [-0.5, 0, 0.5]) b.box('steel', [0.012, 0.055, 1.7], [x + s, 1.152, 0], { solid: false, r: [0.62, 0, 0] }); for (const s of [-0.8, 0.8]) { b.bar('steel', [x + s, 0, 0.55], [x + s, 0.9, 0.5], 0.03, 5); b.bar('steel', [x + s, 0, -0.6], [x + s, 1.6, -0.55], 0.03, 5); } } b.solid([6.4, 1.5, 1.4], [0, 0, 0]); });
  b.group('comms_drum', 100.6, y, -91.6, 0.8, () => { for (const x of [-0.42, 0.42]) b.cyl('planks', 0.72, 0.72, 0.07, [x + 0.035, 0.72, 0], 20, { r: [0, 0, PI / 2] }); b.cyl('dark', 0.45, 0.45, 0.8, [0.4, 0.72, 0], 16, { r: [0, 0, PI / 2] }); b.solid([0.95, 1.4, 1.3], [0, 0, 0]); });
  b.group('comms_sand', 104.6, y, -102.6, 0, () => { b.sandbags(2.2, 5, [0, 0, 0], 0); b.sandbags(1.2, 2, [-1.7, 0, 0.6], 0.7); }); wire(wires, [92, y + 6.9, -94], [106.4, y + 3.5, -103], 0.7);
}

export function observationDetails(b: StructureBuilder, y: number) {
  b.group('observation', 130, y, 22, 0, () => { camoNet(b, 11.5, 10.5, 3.5, 2.45); b.bar('steel', [3.4, 0, 2.2], [3.4, 5.4, 2.2], 0.025, 5); b.box('olive', [0.36, 0.42, 0.24], [2.5, 1.27, 0], loose); b.box('planks', [0.8, 0.05, 0.5], [2.55, 1.22, 0], loose); });
}

/** Kerb blocks where the mountain road has a drop beside it, and painted kilometre stones. */
export function roadDetails(b: StructureBuilder, t: TerrainData) {
  const pts = ROADS[0].points, g = (x: number, z: number) => t.heightAt(x, z); let left = 0, n = 0;
  for (let k = 0; k < pts.length - 1; k++) { const [x0, z0] = pts[k], [x1, z1] = pts[k + 1], len = Math.hypot(x1 - x0, z1 - z0), dx = (x1 - x0) / len, dz = (z1 - z0) / len; for (; left < len; left += 3.1) for (const s of [-1, 1]) { const x = x0 + dx * left - dz * s * 4.5, z = z0 + dz * left + dx * s * 4.5, r = t.roadDistance(x, z); if (r < 3.7 || r > 5.6 || t.padWeight(x, z) > 0.05 || g(x, z) - g(x - dz * s * 4.5, z + dx * s * 4.5) < 1.7) continue; n++; b.group('road_kerb', x, g(x, z), z, Math.atan2(-dz, dx), () => { b.box('whitewash', [1.05, 0.62, 0.34], [0, -0.12, 0]); b.box('dark', [0.32, 0.6, 0.345], [0, -0.105, 0], loose); }); } left -= len; }
  for (const [x, z, yaw, a, c] of [[6.4, 134, 0.1, 'TRISHUL PT', '1'], [-14.6, -6.4, 0.75, 'SONAPANI', '1'], [30.5, -103.6, 1.3, 'HIMSHIKHAR', '2']] as const) b.group('road_stone', x, g(x, z), z, yaw, () => { b.box('limewash', [0.52, 0.72, 0.2], [0, -0.05, 0]); b.geo('cloth_yellow', new THREE.CylinderGeometry(0.26, 0.26, 0.2, 18, 1, false, 0, PI).rotateX(PI / 2).rotateZ(PI / 2), [0, 0.67, 0]); b.sign([a, `${c} KM`], 0.46, 0.4, [0, 0.38, 0.105], 0, 'stone'); });
  return n;
}
