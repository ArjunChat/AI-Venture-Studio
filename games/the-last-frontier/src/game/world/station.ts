import * as THREE from 'three';
import { CHEST, LAMPS_03, PROPS_03, ROOMS } from '../../data/world/stationPlan';
import type { Coil } from './details';
import { StructureBuilder, type MatName } from './StructureBuilder';
import { assemble, sagWire, scatter, type Footprint, type Wire, type WorldLayout } from './structures';
import type { TerrainData } from './terrainData';
import { cagedLamp, chamber, services } from './underground';

const PI = Math.PI, loose = { solid: false } as const;
/** The seven who were behind the door in 2006. Mohan Negi is Dhanraj's son. */
export const SEVEN = ['MOHAN NEGI', 'TASHI NAMGYAL', 'IQBAL HUSSAIN', 'SURESH KOLI', 'BIR BAHADUR', 'JOGINDER PAL', 'ANTHONY DAS'];

function portal(b: StructureBuilder, t: TerrainData, wires: Wire[]) {
  const y = t.heightAt(0, 2);
  b.group('m3_portal', 0, y, 0, 0, () => {
    b.at(0, -0.4, -0.25, 0, () => b.wall('concrete', 14.4, 6.6, 0.55, [{ x: 0, w: 1.7, y: 0.4, h: 2.3, kind: 'open' }]));
    for (const s of [-1, 1]) { b.box('concrete', [0.6, 5.4, 4.6], [s * 7.1, -0.4, -2]); b.box('concrete', [0.7, 5.6, 1], [s * 2.1, -0.4, 0.2]); b.box('concrete', [0.55, 3.8, 0.9], [s * 5, -0.4, 0.2]); }
    b.box('concrete', [15, 0.35, 1], [0, 6.2, -0.2]); b.box('concrete', [5, 0.3, 1.5], [0, 2.75, 0.5]); b.box('stone', [3.4, 0.12, 2], [0, -0.02, 0.9], loose);
    // moss, rust and forty winters: streaks under the ledge, and the netting that hid it from the air
    for (let i = 0; i < 9; i++) b.box(i % 3 ? 'dark' : 'fieldgreen', [0.07 + (i % 4) * 0.05, 1.1 + ((i * 7) % 5) * 0.4, 0.012], [-6 + i * 1.47, 4.3 - ((i * 7) % 5) * 0.4, 0.03], loose);
    b.sheetUp('net', [-4.2, 6.1, 0.55], 5, 2.6, 0.1); b.sheetUp('net', [3.6, 6.1, 0.6], 4.2, 2.1, -0.08);
    b.sign(['DHRUVA', '1966'], 1.7, 0.72, [0, 3.62, 0.04], 0, 'stone'); b.sign(['KEY OUT BEFORE SHUTDOWN'], 1.2, 0.26, [-2.9, 1.95, 0.035], 0, 'enamel');
    // the speaking tube, worn bright at the height of a mouth
    b.cyl('clay', 0.035, 0.035, 1.7, [1.36, 0, 0.14], 8); b.cyl('clay', 0.09, 0.045, 0.12, [1.36, 1.5, 0.24], 12, { r: [1.1, 0, 0] });
    b.box('steel', [0.26, 0.5, 0.14], [-1.36, 1, 0.12], loose); b.bar('steel', [-1.36, 1.25, 0.2], [-1.36, 1.25, 0.44], 0.018, 6); b.bar('steel', [-1.36, 1.25, 0.44], [-1.36, 1.02, 0.44], 0.018, 6);
    b.box('redlamp', [0.09, 0.07, 0.05], [1.36, 2.35, 0.06], loose);
  });
  // rails that once carried spoil out, and the heap at the end of them
  b.group('m3_rails', 0, y, 0, 0, () => { for (const x of [-0.45, 0.45]) b.box('steel', [0.06, 0.07, 12], [x + 2.9, 0.02, 7.6], loose); for (let i = 0; i < 13; i++) b.box('bark', [1.4, 0.07, 0.18], [2.9, -0.02, 2 + i * 0.92], loose); b.box('steel', [1.1, 0.75, 1.7], [2.9, 0.32, 9.8]); b.box('dark', [0.95, 0.06, 1.5], [2.9, 1.03, 9.8], loose); for (const z of [9.2, 10.4]) for (const x of [2.45, 3.35]) b.cyl('steel', 0.18, 0.18, 0.06, [x, 0.2, z], 12, { r: [0, 0, PI / 2] }); });
  sagWire(wires, [6.6, y + 5.8, 0.2], [18, t.heightAt(18, 14) + 5.4, 14], 0.9); b.group('m3_pole', 18, t.heightAt(18, 14), 14, 0, () => { b.cyl('bark', 0.09, 0.13, 6, [0, -0.3, 0], 8, { solid: true }); b.bar('bark', [-0.6, 5.3, 0], [0.6, 5.3, 0], 0.05, 6); });
  b.group('m3_post', -7.6, t.heightAt(-7.6, 34), 34, 0.25, () => { for (const x of [-0.7, 0.7]) b.box('planks', [0.1, 1.7, 0.1], [x, -0.1, 0]); b.box('planks', [1.7, 0.7, 0.05], [0, 0.85, 0], loose); b.sign(['FALLING ROCK', 'NO WAY THROUGH', 'FOREST DEPT.'], 1.6, 0.62, [0, 1.2, 0.035], 0); });
}
/** Where the shaft comes out: a steel hood that breathes, and a patch where no snow has ever lain. */
function ledge(b: StructureBuilder, t: TerrainData) {
  const y = t.heightAt(54, -36);
  b.group('m3_hood', 55.4, y, -38.4, 0, () => { b.box('concrete', [2.2, 0.5, 2.2], [0, 0, 0]); b.box('steel', [1.5, 0.75, 1.5], [0, 0.5, 0]); for (let i = 0; i < 5; i++) b.box('dark', [1.2, 0.05, 0.03], [0, 0.6 + i * 0.12, 0.76], { solid: false, r: [0.5, 0, 0] }); b.box('steel', [1.8, 0.06, 1.8], [0, 1.27, 0]); b.sign(['V 1', 'KEEP CLEAR OF SNOW'], 0.8, 0.28, [0, 0.27, 1.11], 0, 'stencil'); });
}
function station(b: StructureBuilder, t: TerrainData, fp: Footprint[]) {
  for (const r of ROOMS) chamber(b, t, r); fp.push({ x: 0, z: -0.6, w: 14, d: 2, yaw: 0, kind: 'military' });
  for (const l of LAMPS_03) cagedLamp(b, l.at[0], t.heightAt(l.at[0], l.at[2]) + l.at[1] + 0.08, l.at[2], `m3_lamps${Math.round(l.at[2] / 20)}${l.of ? `@${l.of}` : ''}`);
  services(b, t, -1.42, -57.5, -1.5, 2.55, 'm3_pipes'); services(b, t, -1.82, -86, -68.6, 2.65, 'm3_pipes_low'); services(b, t, -19.8, -88.4, -70, 2.2, 'm3_pipes_west');
  const U = t.heightAt(0, -30), L = t.heightAt(0, -80), up = (n: string, fn: () => void) => b.group(n, 0, U, 0, 0, fn), low = (n: string, fn: () => void) => b.group(n, 0, L, 0, 0, fn), on = (x: number, z: number, yaw: number, fn: () => void, y = 0) => b.at(x, y, z, yaw, fn);
  // the pipes run along the west wall: what hangs there hangs below them
  const plate = (x: number, z: number, yaw: number, text: string[], w = 0.72) => b.sign(text, w, 0.2, [x, x < 0 ? 1.95 : 2.42, z], yaw, 'enamel');
  up('m3_plates', () => { plate(1.585, -23.9, -PI / 2, ['LISTENING']); plate(-1.585, -24.4, PI / 2, ['REST']); plate(-1.585, -35.9, PI / 2, ['ORDERLY ROOM']); plate(-1.585, -45.9, PI / 2, ['SICK ROOM']); plate(1.585, -52.3, -PI / 2, ['MACHINES']); plate(-1.585, -53.3, PI / 2, ['GAUGES'], 0.6); b.sign(['LOWER GALLERY', 'HOLD THE RAIL'], 1.3, 0.34, [1.585, 1.75, -59.4], -PI / 2, 'stencil'); });
  // --- the long passage: ribs, buckets, coats on hooks, and a line on the floor for walking in the dark
  up('m3_spine', () => {
    for (let z = -3.2; z > -57; z -= 6) { if ([-25, -25.5, -37, -47, -53.5, -55].some((d) => Math.abs(d - z) < 1.3)) continue; for (const s of [-1, 1]) b.box('concrete', [0.16, 2.9, 0.42], [s * 1.52, 0, z], loose); b.box('concrete', [3.2, 0.22, 0.42], [0, 2.68, z], loose); }
    for (let i = 0; i < 27; i++) b.box('cloth_yellow', [0.07, 0.004, 1.1], [0, 0.014, -2.6 - i * 2], loose);
    for (const [x, z, y] of [[1.585, -12.4, -PI / 2], [-1.585, -30.8, PI / 2], [1.585, -42, -PI / 2]]) b.sign([z > -20 ? 'A' : z > -35 ? 'B' : 'C', z > -20 ? 'KEEP LEFT IN THE DARK' : z > -35 ? 'COUNT YOUR PARTY' : 'NO LAMP BEYOND THE RAMP'], 1.15, 0.6, [x, 1.72, z], y, 'stencil');
    b.box('planks', [0.05, 0.14, 2.6], [-1.56, 1.72, -13.6], loose); for (let i = 0; i < 8; i++) { const z = -12.5 - i * 0.32; b.bar('steel', [-1.53, 1.76, z], [-1.42, 1.8, z], 0.008, 4); if (i === 1 || i === 4 || i === 5) b.sheetUp((['fieldgreen', 'olive', 'canvas'] as MatName[])[i % 3], [-1.44, 1.78, z], 0.42, 1.05, PI / 2); }
    b.box('planks', [0.4, 0.05, 2.2], [-1.36, 0.42, -13.6], loose); for (const z of [-12.7, -14.5]) b.box('bark', [0.34, 0.42, 0.06], [-1.36, 0, z], loose); for (let i = 0; i < 4; i++) for (const s of [-0.06, 0.06]) b.box(i % 2 ? 'rubber' : 'bark', [0.26, 0.16, 0.09], [-1.36, 0, -12.95 - i * 0.44 + s], loose);
    b.box('planks', [0.12, 0.06, 1.3], [1.5, 1.35, -16.6], loose); for (let i = 0; i < 3; i++) { b.cyl('redlamp', 0.13, 0.09, 0.24, [1.38, 1.04, -16.2 - i * 0.4], 12); b.bar('dark', [1.38, 1.28, -16.2 - i * 0.4], [1.48, 1.36, -16.2 - i * 0.4], 0.006, 3); }
    b.box('rope', [1.1, 0.02, 0.7], [0, 0.012, -1.6], loose); b.flat(['BOOTS'], 0.7, 0.2, [0, 0.026, -1.6], 0, -PI / 2, 'stencil');
  });
  // --- listening room: a wall of keys, one chair with a cushion, and a chart that is still filled in
  up('m3_listening', () => {
    b.box('steel', [0.5, 1.9, 2.6], [12.7, 0, -22.2]); for (let r = 0; r < 5; r++) for (let c = 0; c < 12; c++) b.box((r * 7 + c * 3) % 11 === 0 ? 'lamp' : 'dark', [0.02, 0.05, 0.05], [12.44, 0.95 + r * 0.17, -23.3 + c * 0.2], loose);
    b.box('planks', [0.55, 0.05, 2.6], [12.35, 0.78, -22.2]); b.sign(['1 HIMSHIKHAR  2 GARUDA  3 KUHASA', '4 JUNCTION  5 HEADWALL  6 --'], 1.9, 0.24, [12.43, 1.86, -22.2], -PI / 2, 'tag');
    b.sign(['WHO CALLED, AND WAS ANSWERED', '02:10  GARUDA            NO', '02:31  OUTPOST           NO', '05:40  KUHASA            YES', '05:41  SECTOR            "RECEIVED"', '21:00  HIMSHIKHAR        NO'], 2.2, 1.15, [7.4, 1.72, -20.012], PI, 'register');
    b.box('cloth_red', [0.36, 0.07, 0.36], [10.4, 0.43, -25], loose);
    // the long table where six people once sat, and the hooks for their headsets
    b.box('planks', [0.9, 0.06, 4.6], [6.4, 0.74, -26]); for (const z of [-28, -26, -24]) for (const x of [6.05, 6.75]) b.box('bark', [0.08, 0.74, 0.08], [x, 0, z], loose); b.box('planks', [0.06, 0.4, 4.6], [6.4, 0.8, -26], loose);
    for (let i = 0; i < 6; i++) { const s = i % 2 ? 1 : -1, z = -27.6 + Math.floor(i / 2) * 1.6; b.box('dark', [0.22, 0.16, 0.26], [6.4 + s * 0.22, 0.8, z], loose); b.box(i === 3 ? 'lamp' : 'steel', [0.01, 0.03, 0.03], [6.4 + s * 0.335, 0.9, z + 0.05], loose); b.bar('dark', [6.4 + s * 0.12, 1.2, z + 0.4], [6.4 + s * 0.12, 0.8, z + 0.4], 0.01, 4); if (i !== 3) b.box('canvas', [0.3, 0.02, 0.36], [6.4 + s * 0.26, 0.955, z], loose); } b.bar('dark', [12.4, 1.1, -24.2], [11.7, 0.82, -24.4], 0.01, 3);
  });
  // --- bunk room: a calendar for every year somebody was here
  up('m3_bunks', () => {
    for (let i = 0; i < 48; i++) { const x = -14.2 + (i % 16) * 0.6, y = 2.1 - Math.floor(i / 16) * 0.5; b.sign([String(1967 + i + (i > 27 ? 12 : 0)), i % 3 ? '. . . . . . .' : ': : : : : : :'], 0.34, 0.42, [x, y, -20.012], PI, i > 27 ? 'register' : 'tag'); }
    const T: MatName[] = ['fieldgreen', 'canvas', 'olive', 'cloth_blue']; [-13.9, -12.1, -10.3, -8.5].forEach((x, i) => { b.box('canvas', [0.84, 0.12, 1.85], [x, 0.42, -29.7], loose); b.sheetAt(T[i], [x, 0.555, -29.4], 0.94, 1.3, (u, v) => 0.015 * Math.sin(v * 11 + u * 5 + i) + 0.02 * Math.sin(u * PI)); b.box('cloth_white', [0.48, 0.09, 0.3], [x, 0.54, -30.45], loose); b.sign([['MEHER', 'KEEP OFF THE MAPS'], ['ARVIND', ''], ['J. LEPCHA', ''], ['K. THAPA', 'BED 5 IS THE FLOOR']][i], 0.4, 0.16, [x, 1.05, -30.985], 0, 'tag'); });
    b.cyl('steel', 0.07, 0.07, 2.3, [-3, 0.85, -30.2], 9); for (let i = 0; i < 5; i++) { b.cyl('white', 0.042, 0.036, 0.09, [-8.8 + i * 0.13, 0.77, -23.4], 10); }
    b.bar('rope', [-6.4, 2.1, -30.9], [-3.6, 2.1, -30.9], 0.007, 3); (['cloth_white', 'cloth_green', 'cloth_white'] as MatName[]).forEach((m, i) => b.sheetUp(m, [-6 + i * 0.8, 2.1, -30.85], 0.5, 0.62, 0));
  });
  // --- orderly room: the machine that wrote every letter
  up('m3_orderly', () => {
    on(-9.7, -37.1, PI / 2, () => { b.box('dark', [0.36, 0.1, 0.34], [0, 0, 0], loose); b.box('dark', [0.32, 0.09, 0.16], [0, 0.1, -0.08], loose); b.cyl('rubber', 0.026, 0.026, 0.4, [0.2, 0.22, -0.1], 10, { r: [0, 0, PI / 2] }); for (let r = 0; r < 4; r++) for (let k = 0; k < 9; k++) b.cyl('white', 0.009, 0.009, 0.012, [-0.13 + k * 0.032, 0.095 + r * 0.008, 0.13 - r * 0.028], 6); b.flat(['DISTRICT OFFICE', 'TO ALL RESIDENTS OF', 'SONAPANI'], 0.2, 0.26, [0, 0.36, -0.12], 0, -0.25, 'register'); }, 0.77);
    b.sign(['e  e  e  e  e', 'THIS ONE DROPS'], 0.5, 0.2, [-10.985, 1.55, -36.4], PI / 2, 'tag'); b.sign(['RELAY, OPERATION AND SHUTDOWN', 'CHAPTER 4  FOUR MINUTES', 'I. PANT, CAPT, 1988'], 0.62, 0.42, [-10.985, 1.6, -37.5], PI / 2, 'register');
    for (let i = 0; i < 4; i++) b.box((['cloth_white', 'cloth_yellow', 'cloth_blue', 'cloth_green'] as MatName[])[i], [0.21, 0.03, 0.3], [-9.55, 0.77, -38.0 + i * 0.33 + (i > 1 ? 1.0 : 0)], loose);
  });
  up('m3_sick', () => {
    b.box('canvas', [0.84, 0.13, 1.85], [-9.6, 0.42, -49.4], loose); b.sheetAt('fieldgreen', [-9.6, 0.59, -49.0], 0.98, 1.2, (u, v) => 0.02 * Math.sin(v * 9 + u * 4)); b.box('cloth_white', [0.5, 0.1, 0.32], [-9.6, 0.56, -50.15], loose);
    b.cyl('steel', 0.012, 0.012, 1.75, [-10.5, 0, -50.4], 6); b.sheetUp('cloth_white', [-6.4, 2, -48.9], 1.8, 1.5, 0); b.bar('steel', [-7.4, 2.02, -48.9], [-5.4, 2.02, -48.9], 0.012, 5); b.sign(['SWEEP TWICE', 'BOIL ONCE'], 0.6, 0.24, [-4.2, 1.6, -43.012], PI, 'tag');
  });
  // --- machine room: one pump, looked after by somebody who has no spare parts
  up('m3_machines', () => { b.cyl('fieldgreen', 0.62, 0.62, 1.7, [6.6, 0.35, -52.2], 20, { r: [0, 0, 0], solid: true }); b.cyl('steel', 0.12, 0.12, 3.1, [6.6, 0.3, -52.2], 10); b.cyl('steel', 0.7, 0.7, 0.08, [6.6, 1.1, -52.2], 20); b.bar('steel', [6.6, 2.9, -52.2], [10.9, 2.9, -52.2], 0.11, 9); b.bar('steel', [6.6, 0.6, -52.2], [6.6, 0.6, -57.9], 0.11, 9); b.box('concrete', [1.8, 0.35, 1.8], [6.6, 0, -52.2]); b.box('steel', [0.3, 1.6, 1.3], [10.8, 0.7, -56.4]); b.sign(['FOUR SWITCHES', 'ONE MINUTE EACH', '4 3 2 1', 'KEY OUT BEFORE SHUTDOWN'], 1.0, 0.7, [10.64, 1.7, -56.4], -PI / 2, 'enamel'); for (let i = 0; i < 4; i++) b.box(i ? 'redlamp' : 'lamp', [0.03, 0.05, 0.05], [10.64, 1.15, -56.85 + i * 0.3], loose); });
  // --- gauge room: a float for every chamber, and the plan on the wall
  up('m3_gauges', () => {
    b.box('steel', [3.6, 2, 0.32], [-20.4, 0.4, -48.2]); for (let i = 0; i < 6; i++) { const x = -21.9 + i * 0.6; b.box('dark', [0.36, 1.5, 0.02], [x, 0.7, -48.37], loose); b.sign([['CHAMBER'], ['GALLERY 1'], ['DOOR 4'], ['WEST'], ['SHAFT'], ['TAL']][i], 0.36, 0.12, [x, 2.28, -48.375], PI, 'tag'); b.box(i === 5 ? 'redlamp' : 'screen', [0.3, 0.035, 0.02], [x, 0.85 + [0.1, 0.35, 0.02, 0.05, 0, 1.2][i], -48.385], loose); }
    b.sign(['STATION DHRUVA', 'AS DRIVEN 1966 TO 1979', 'GALLERY ONE   N   212 m', 'GAUGE GALLERY  W   31 m', 'SHAFT V1        --', 'NORTH OF DOOR 4: ROCK'], 2.6, 1.7, [-24.985, 1.75, -54.6], PI / 2, 'register');
    b.box('steel', [1.9, 0.08, 0.1], [-21, 2.3, -57.85], loose);
  });
  // --- the lower gallery and its drawing office
  low('m3_names', () => {
    b.sign(['CLOSED FROM THIS SIDE', '14 OCTOBER 2006', ...SEVEN], 0.82, 1.35, [-1.55, 1.55, -85.985], 0, 'stone'); b.cyl('clay', 0.05, 0.035, 0.03, [-1.55, 0.72, -85.8], 12); b.box('stone', [0.5, 0.7, 0.24], [-1.55, 0, -85.84]); b.cyl('lamp', 0.012, 0.012, 0.03, [-1.55, 0.75, -85.8], 6);
    for (let i = 0; i < 7; i++) { b.bar('white', [1.985, 1.3, -84.4 + i * 1.5], [1.985, 1.3, -83.5 + i * 1.5], 0.008, 3); b.sign([`${31 + i * 1.5} m`, 'M.B.'], 0.2, 0.12, [1.98, 1.48, -84 + i * 1.5], -PI / 2, 'tag'); }
    b.sign(['11 m MORE THAN THE PLAN', 'WHERE DO THEY GO?   M.B.'], 0.6, 0.24, [1.98, 1.12, -74.9], -PI / 2, 'tag'); b.box('redlamp', [0.12, 0.09, 0.06], [0, 2.52, -85.93], loose);
  });
  low('m3_drawings', () => {
    on(CHEST.x, CHEST.z + 0.35, PI, () => { b.box('painted_wood', [2.1, 1.05, 0.85], [0, 0, 0]); for (let i = 0; i < 5; i++) { b.box('dark', [1.9, 0.012, 0.02], [0, 0.2 + i * 0.17, 0.425], loose); for (const x of [-0.5, 0.5]) b.box('clay', [0.16, 0.03, 0.03], [x, 0.09 + i * 0.17, 0.44], loose); b.sign([['SURVEY 1979'], ['GAUGES'], ['MESS ACCOUNTS'], ['GALLERY ONE'], ['DOORS']][i], 0.3, 0.07, [0, 0.13 + i * 0.17, 0.437], 0, 'tag'); } b.flat(['DRAWING REGISTER'], 0.42, 0.3, [0.5, 1.065, 0], 0.2, -PI / 2, 'register'); });
    b.sign(['WHAT IS NOT DRAWN', 'IS NOT THERE'], 1.4, 0.34, [8.2, 2.3, -79.985], 0, 'enamel');
    [[6.75, 0.12], [7.25, -0.05], [7.72, 0.2]].forEach(([x, r], i) => b.flat([['FIRST WARNING', 'SECTOR, 2024', 'RETURNED: NO FILE'], ['SECOND WARNING', 'SECTOR, 2025', 'NOTED'], ['THIRD WARNING', 'TASK FORCE VAJRADHAR', 'ITEM 14 OF 60']][i], 0.3, 0.42, [x, 0.775, -75.3], r, -PI / 2, 'register'));
    b.box('dark', [11, 0.012, 0.02], [8.2, 0.42, -79.97], loose);
  });
  low('m3_card', () => { b.box('planks', [0.5, 0.05, 0.4], [5.7, 0.36, -79.2], loose); });
  // --- the wet side: the only place from which Door Four can be wound
  low('m3_wet', () => {
    on(2.5, -86.75, 0, () => { b.box('steel', [0.5, 1.3, 0.34], [0, 0, 0]); b.geo('steel', new THREE.TorusGeometry(0.34, 0.028, 8, 28), [0, 1.35, -0.28]); for (let i = 0; i < 3; i++) { const a = (i * PI) / 3; b.bar('steel', [Math.cos(a) * 0.33, 1.35 + Math.sin(a) * 0.33, -0.28], [-Math.cos(a) * 0.33, 1.35 - Math.sin(a) * 0.33, -0.28], 0.016, 6); } b.bar('steel', [0, 1.35, 0], [0, 1.35, -0.28], 0.03, 8); b.bar('steel', [-0.1, 1.2, 0.1], [-1.4, 2.2, 0.25], 0.03, 7); });
    b.sign(['DOOR 4', 'SHUTS FROM THIS SIDE ONLY', 'REPAIRED 2007'], 1, 0.42, [2.6, 2.1, -86.32], PI, 'stencil'); for (let i = 0; i < 9; i++) b.box('dark', [0.9 + (i % 3) * 0.5, 0.01, 0.4 + (i % 4) * 0.2], [-3 + i * 0.72, 0.03, -89 - ((i * 5) % 7) * 0.6], loose);
    for (let i = 0; i < 6; i++) b.bar('steel', [-0.9 + i * 0.36, 0, -94.2], [-0.9 + i * 0.36, 2.2, -94.2], 0.03, 6); b.solid([2.4, 2.4, 0.12], [0, 0, -94.2]); b.sign(['GALLERY ONE', 'SARAL HEADWORKS', 'NO ENTRY  2011'], 0.9, 0.4, [0, 1.5, -94.13], 0, 'board');
    // the shaft: rungs going up out of the light
    for (let i = 0; i < 20; i++) b.bar('steel', [7.72, 0.3 + i * 0.32, -90.24], [7.72, 0.3 + i * 0.32, -89.76], 0.015, 5); for (const z of [-90.26, -89.74]) b.bar('steel', [7.74, 0, z], [7.74, 6.5, z], 0.02, 5); for (let i = 0; i < 26; i++) b.box(i % 3 ? 'bark' : 'hay', [0.05 + (i % 3) * 0.02, 0.006, 0.05], [5 + ((i * 0.618) % 1) * 2.6, 0.03, -91.6 + ((i * 0.381) % 1) * 3.2], { solid: false, r: [0, i, 0] });
  });
  low('m3_leaves', () => { for (let i = 0; i < 12; i++) b.box(i % 2 ? 'bark' : 'hay', [0.06, 0.006, 0.05], [-5.2 - ((i * 0.618) % 1) * 5, 0.03, -90.9 + ((i * 0.381) % 1) * 1.6], { solid: false, r: [0, i, 0] }); b.box('steel', [0.5, 0.05, 0.24], [-20.9, 1.35, -86], loose); });
}

/** Everything in the valley under the pass, and in the hill at the end of it. */
export function buildStation(t: TerrainData): WorldLayout {
  const b = new StructureBuilder(), wires: Wire[] = [], coils: Coil[] = [], footprints: Footprint[] = []; portal(b, t, wires); ledge(b, t); station(b, t, footprints);
  const all = scatter(t, { seed: 1966, trees: 620, stray: 0.004, treeline: 66, rocks: 300, tries: [9000, 4200], models: ['rock_07', 'rock_moss_set_01', 'rock_09', 'namaqualand_boulder_05', 'namaqualand_boulder_04'], open: [{ x: 0, z: 12, r: 15 }, { x: 54, z: -34, r: 9 }] });
  for (const [x, z, yaw, s] of [[-13, 2.5, 0.2, 1.5], [14, 1.8, -0.15, 1.7], [-26, 1, 0.1, 2], [27, 0.5, -0.3, 1.8]]) all.rocks.push({ x, y: t.heightAt(x, z) - 0.6, z, model: 'rock_face_01', yaw, tilt: 0, s });
  const inHill = (o: { x: number; z: number }) => o.z < -1 && o.x > -42 && o.x < 34; return assemble(t, { builder: b, trees: all.trees.filter((o) => !inHill(o)), rocks: all.rocks.filter((o) => !inHill(o)), wires, coils, footprints }, PROPS_03, []);
}
