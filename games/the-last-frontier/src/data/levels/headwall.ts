import { buildHeadwall } from '../../game/world/headwall';
import type { Air } from '../../game/world/atmosphere';
import type { LevelDef } from '../../game/world/Level';
import { clamp, fbm, lerp, ridged, smoothstep } from '../../utils/math';
import { CREST, FL, FLOORS, GORGE, HOOD, LAKE, on, type RoomId, TORRENT } from '../world/headwallPlan';

/** A bank of rubble that a glacier left lying across a valley. To the north of it is a lake, to the south there is nothing for a hundred metres, and then there is Devgarh. */
function natural(x: number, z: number): number {
  const d = z - CREST(x), shelf = smoothstep(-18, -40, x), e = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz), rough = (fbm(x * 0.03 + 5, z * 0.03 + 11, 4) - 0.1) * 3.4 + fbm(x * 0.11, z * 0.11, 3) * 0.7;
  const far = Math.hypot(Math.max(0, Math.abs(x) - 150 - Math.max(0, z - 180) * 0.12), Math.max(0, -z - 175), Math.max(0, z - 760) * 0.8);
  const fall = (from: number, start: number) => { const k = Math.max(0, start), h = from - 0.47 * k + 5 * smoothstep(30, 60, k) - 5 * smoothstep(80, 120, k); return h > -14 ? h : -22 + 8 * Math.exp((h + 14) / 8); };
  let h = lerp(fall(97, d - 3), fall(FL, z - 40), shelf) + rough * smoothstep(2, 16, Math.abs(d)) * (1 - 0.75 * smoothstep(150, 260, z));
  if (d < -2 && x > -60) h = lerp(h, lerp(LAKE.bed, 97, smoothstep(0.62, 1.03, e)) + rough * 0.4, smoothstep(-2, -7, d)); // down to the water
  h += Math.max(0, e - 1.08) * 74 * smoothstep(-30, -64, z) * smoothstep(-50, -30, x + Math.max(0, -z - 60));
  const n = 4 - z; if (n > 0) h += smoothstep(-34, -46, x) * (24 * smoothstep(0, 9, n) + Math.max(0, n - 9) * 0.5 + smoothstep(8, 30, n) * ridged(x * 0.02 + 1, z * 0.02 + 5, 4) * 13); // the shoulder of the headwall, and the rooms in it
  const west = Math.max(0, -x - 128), east = Math.max(0, x - 134); h += Math.min(west * 0.5 + (west * west) / 200, 120) * (0.25 + 0.75 * smoothstep(40, 0, z)) + Math.min(east * 0.7 + (east * east) / 160, 140);
  const g = Math.abs(x - GORGE(z)); if (z > -68) h = lerp(h, Math.min(h, z < 6 ? 89.4 : h - 9), (1 - smoothstep(4, 13, g)) * smoothstep(-68, -58, z) * (1 - smoothstep(210, 260, z)));
  return h + smoothstep(20, 1500, far) * (ridged(x * 0.0009 + 3.1, z * 0.0009 + 7.7, 4) * 860 + ridged(x * 0.004 + 5.1, z * 0.004 + 2.2, 4) * 190 - 30) + smoothstep(10, 240, far) * (40 + ridged(x * 0.006 + 1, z * 0.006 + 8, 4) * 70);
}

/** Half past four. The snow has stopped, the cloud has torn, and there is a moon somewhere behind it. */
const NIGHT: Air = {
  sun: { dir: [-0.42, 0.56, -0.4], color: [0.6, 0.73, 1], power: 0.85 }, fill: { sky: 0x647fae, ground: 0x3c4454, power: 0.72 }, environment: 0.2, exposure: 1.12,
  haze: { ground: 0.0016, uniform: 0.00055, falloff: 0.022, base: 0, cool: [0.055, 0.08, 0.13], warm: [0.09, 0.105, 0.15], share: [0.03, 0.12] },
  sky: { low: [0.085, 0.115, 0.18], high: [0.014, 0.026, 0.06], glow: [0.11, 0.13, 0.19], band: [0.1, 0.6], halo: [0.2, 0.25, 0.34], disc: [0.12, 0.18], lit: [0.13, 0.165, 0.235], dark: [0.028, 0.039, 0.068], blush: [0.12, 0.14, 0.18], veil: [0.08, 0.105, 0.155], cloud: [0.4, 0.76, 0.7, 0.35], stars: 0.85 },
};
/** The same morning, two hours later. The sun is up for the peaks and not yet for anybody else. */
const DAWN: Air = {
  sun: { dir: [0.86, 0.2, 0.24], color: [1, 0.74, 0.54], power: 3.5 }, fill: { sky: 0x9fb4d6, ground: 0x5c5a58, power: 1.2 }, environment: 0.56, exposure: 1.05,
  haze: { ground: 0.0022, uniform: 0.00055, falloff: 0.024, base: 0, cool: [0.31, 0.385, 0.5], warm: [0.86, 0.66, 0.5], share: [0.07, 0.6] },
  sky: { low: [0.5, 0.56, 0.66], high: [0.1, 0.19, 0.36], glow: [0.98, 0.7, 0.5], band: [0.18, 0.85], halo: [1, 0.72, 0.48], disc: [0.4, 1.8], lit: [0.9, 0.76, 0.7], dark: [0.28, 0.31, 0.4], blush: [0.98, 0.58, 0.38], veil: [0.8, 0.68, 0.64], cloud: [0.44, 0.78, 0.62, 0.35], stars: 0.05 },
};
/** Inside the hill. */
const INSIDE: Air = { ...NIGHT, sun: { ...NIGHT.sun, power: 0 }, fill: { sky: 0xb0b6b4, ground: 0x6c6a62, power: 0.86 }, environment: 0.14, exposure: 1.16, haze: { ground: 0.007, uniform: 0.004, falloff: 0.03, base: 84, cool: [0.026, 0.031, 0.034], warm: [0.05, 0.044, 0.034], share: [0.05, 0] } };
const lamp = (at: [number, number, number], power = 11, of?: string, color = 0xffc07a, reach = 10) => ({ at, power, reach, color, ...(of ? { of } : {}) }), room = (id: RoomId, lx: number, lz: number, power = 9) => { const p = on(id, lx, lz); return lamp([p.x, 2.35, p.z], power, undefined, 0xffcf96, 8); };
const inHill = (x: number, z: number) => (x < -86 && x > -114 && z < -13 && z > -40 ? 1 : x > -82 && x < -42 && z < 6 && z > -38 ? smoothstep(5.8, -2, z) : 0);

/** Mission 06: the old headworks on the moraine, the lake behind it, and the only door that shuts from the wet side. */
export const HEADWALL: LevelDef = {
  id: 'headwall', name: 'Chhaya Tal', world: { size: 400, cell: 2, limit: 188 }, natural, build: buildHeadwall, spawn: { x: 28, z: -15.4, yaw: 0.25 },
  pads: [
    { id: 'yard', x: -62, z: 22, hx: 28, hz: 16, falloff: 9, lift: FL - natural(-62, 22), blend: 1, dirt: 0.4 }, { id: 'mark', x: 22, z: -35, hx: 4, hz: 2.6, falloff: 5, lift: 91.1 - natural(22, -35), blend: 1, dirt: 0.3 }, { id: 'box', x: 84, z: CREST(84), hx: 4, hz: 2.6, falloff: 5, lift: 0, blend: 1, dirt: 0.3 },
    { id: 'hood', x: HOOD.x, z: HOOD.z, hx: 3.4, hz: 3.4, falloff: 6, lift: 0, blend: 1, dirt: 0.2 }, { id: 'look', x: 6, z: CREST(6) + 1, hx: 4, hz: 2.6, falloff: 4, lift: 0, blend: 1, dirt: 0.3 },
    { id: 'hill_a', x: -62, z: -15, hx: 19, hz: 21, falloff: 2, lift: FL - natural(-62, -15), blend: 1, dirt: 0 }, { id: 'hill_b', x: -101, z: -27, hx: 11, hz: 12.6, falloff: 2, lift: FL - natural(-101, -27), blend: 1, dirt: 0 },
  ],
  cover: [{ x0: -82, z0: -38, x1: -42, z1: 4 }, { x0: -114, z0: -42, x1: -88, z1: -12 }], lips: [{ x0: -66, x1: -58, z: 4, h: 4.2 }], under: { at: inHill, light: INSIDE },
  roads: [
    { id: 'main', name: 'Old Works Road', width: 1.8, points: [[-199, 36], [-164, 32], [-128, 30], [-100, 27], [-80, 25], [-58, 22]] },
    { id: 'crest', name: 'Path on the Moraine', width: 0.9, foot: true, points: [[-46, 18], [-38, 10], [-31, 0], [-20, CREST(-20)], [-4, CREST(-4)], [6, CREST(6)], [24, CREST(24)], [44, CREST(44)], [64, CREST(64)], [86, CREST(86)]] },
    { id: 'shore', name: 'Path to the Staff', width: 0.7, foot: true, points: [[12, CREST(12)], [7, -21], [12, -28], [21, -34]] },
    { id: 'lower', name: 'Lower Path', width: 0.7, foot: true, points: [[-44, 32], [-36, 44], [-26, 56], [HOOD.x, HOOD.z]] },
  ],
  forests: [{ x: -30, z: 168, rx: 60, rz: 34, density: 0.6 }, { x: 60, z: 150, rx: 34, rz: 40, density: 0.45 }],
  locations: [
    { id: 'wet_side', name: 'Door Four, Wet Side', grid: 'CT-1002', x: -101, z: -27, radius: 14, description: 'Seven people stood here on the fourteenth of October 2006.', discoverable: true },
    { id: 'valves', name: 'Valve Chamber', grid: 'CT-6203', x: -62, z: -27, radius: 13, description: 'Three wheels, a gauge and a telephone. Built in 1979, and forgotten in 2011.', discoverable: true },
    { id: 'staff', name: 'Measuring Staff', grid: 'CT-2203', x: 22, z: -34, radius: 9, description: 'The lake has been drawing its own line on the stones here.', discoverable: true },
    { id: 'the_cut', name: 'The Cut', grid: 'CT-8502', x: 86, z: CREST(86), radius: 13, description: 'Where the moraine is lowest, and where Ishwar Pant wants to open it.', discoverable: true },
    { id: 'hood', name: 'Iron Hood', grid: 'CT-2007', ...HOOD, radius: 8, description: 'The snow does not stay on it.', discoverable: false },
    { id: 'headworks', name: 'Old Headworks', grid: 'CT-6202', x: -62, z: 20, radius: 28, description: 'A yard, a hut and a gate with a new padlock.', discoverable: true },
    { id: 'moraine', name: 'The Moraine', grid: 'CT-2001', x: 24, z: CREST(24), radius: 60, description: 'On one side of it a lake. On the other side everybody.', discoverable: false },
  ],
  relief: [40, 80], light: { from: NIGHT, to: DAWN, picture: 'qwantani_dawn', turn: 0.6 },
  ground: { snow: [30, 74], hollows: [4, 26, 0.9], rock: [30, 400], grass: [0.74, 0.76, 0.7], canopy: [40, 84] },
  plants: { treeline: [58, 30], open: (x, z) => z > 200 && Math.abs(x - 4) < lerp(60, 170, smoothstep(210, 300, z)) + 14 * Math.sin(z * 0.07), tint: [0.64, 0.68, 0.66], bushes: 0.1, grass: 0.05, dry: 1, bare: (x, z) => z < 44 || Math.abs(x - GORGE(z)) < 14 || FLOORS.some((f) => Math.abs(x - f.x) < f.hx + 1 && Math.abs(z - f.z) < f.hz + 1) },
  gravel: (x, z) => clamp((1 - smoothstep(4, 9, Math.abs(z - CREST(x)))) * 0.6 * smoothstep(-40, -28, x) + (1 - smoothstep(4, 10, Math.abs(x - GORGE(z)))) * 0.8 * smoothstep(-50, -30, z), 0, 1), loading: ['Letting the lake be quiet', 'Looking for the right key'],
  dressing: {
    lamps: [
      room('keeper', 0.2, -0.6, 11), lamp([on('keeper', -2.6, -1.8).x, 0.7, on('keeper', -2.6, -1.8).z], 6, undefined, 0xff8a3c, 6), lamp([-62.6, 0.7, 24.6], 12, undefined, 0xff8a3c, 12), lamp([-59.4, 2.9, 7.2], 9, undefined, 0xffcf96, 10), lamp([85.4, 1.2, -18.6], 7, 'pant_lamp', 0xffcf96, 9), lamp([24.4, 1.4, -33.4], 6, undefined, 0xffcf96, 8),
      lamp([-62, 2.4, -12], 7, undefined, 0xffd9a8, 9), lamp([-56, 1.5, -32.8], 9, undefined, 0xffc88a, 9), lamp([-62, 3.8, -27.5], 26, undefined, 0xffe0b0, 15), lamp([-77.2, 2.2, -27], 9, undefined, 0xffd9a8, 8), lamp([-48, 2, -27], 5, undefined, 0xffd9a8, 7),
      lamp([-107.3, 1.7, -26.4], 9, undefined, 0xffc88a, 8), lamp([-100, 2.8, -26.6], 15, undefined, 0xffd9a8, 11), lamp([-100, 1.9, -35.4], 5, undefined, 0xffd9a8, 7),
    ],
    smoke: [{ ...on('keeper', -2.6, -1.8), up: 4.6 }, { x: -62.6, z: 24.6, up: 0.8 }].map((s) => ({ at: [s.x, s.up, s.z] as [number, number, number], rate: 4, size: 0.8, alpha: 0.3, range: 170, of: undefined as string | undefined })).concat(TORRENT.flatMap(({ z0, z1 }, k) => [0.2, 0.55, 0.9].map((f) => { const z = lerp(z0, z1, f), wide = smoothstep(150, 270, z); return { at: [lerp(GORGE(z), 4 + (f - 0.55) * 90, wide), 4, z] as [number, number, number], rate: 3, size: 4 + k * 1.6, alpha: 0.16, range: 900, of: `torrent_${k}` }; }))),
    mist: [[36, -90], [70, -100], [0, -80], [60, 120], [-20, 130]], sounds: { fire: [-62.6, 24.6] }, streamAt: (x, z, on) => Math.min(on('water_runs') ? Math.abs(x - GORGE(z)) * 0.5 + Math.max(0, -40 - z) : 999, x < -86 && x > -114 && z < -13 && z > -40 ? 2 + Math.hypot(x + 108, z + 26) * 0.4 : 999),
    menu: { eye: [2, 2, -12], eyeBase: [2, -12], look: [60, -6, -90], lookBase: [60, -16], focus: [30, -40] }, compound: { x: -62, z: 22, w: 56, d: 32 },
  },
};
