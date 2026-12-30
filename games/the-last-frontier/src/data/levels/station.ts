import type { Air } from '../../game/world/atmosphere';
import type { LevelDef } from '../../game/world/Level';
import { buildStation } from '../../game/world/station';
import { fbm, lerp, ridged, smoothstep } from '../../utils/math';
import { DOWN, FLOOR, LAMPS_03 } from '../world/stationPlan';

/** The foot of the cliff: it runs east and west above the door, and draws back in the east to leave a ledge. */
const CLIFF = (x: number) => lerp(0, -48, smoothstep(30, 42, x));
/** A dead-end valley under the pass. The trees stop where the rock begins, and the rock begins all at once. */
function natural(x: number, z: number): number {
  const d = CLIFF(x) - z, bend = 10 * Math.sin(z * 0.02), wall = Math.max(0, Math.abs(x - bend) - lerp(62, 40, smoothstep(40, 130, z))), calm = Math.max(smoothstep(9, 30, z), smoothstep(24, 42, x));
  let h = FLOOR - 7.5 * smoothstep(12, 125, z) + calm * (fbm(x * 0.02 + 11, z * 0.02 + 4, 4) * 5 + fbm(x * 0.07, z * 0.07, 3) * 1.1);
  h += 3.5 * smoothstep(34, 52, x) * smoothstep(10, -30, z); // the ledge
  if (d > 0) h += 17 * smoothstep(0, 7, d) + Math.max(0, d - 7) * 0.42 + smoothstep(6, 30, d) * fbm(x * 0.05 + 3, z * 0.05, 3) * 5;
  h += Math.min(wall * 0.55 + (wall * wall) / 120, 40 + wall * 0.35);
  const far = Math.hypot(Math.max(0, Math.abs(x) - 110), Math.max(0, -z - 90), Math.max(0, z - 260) * 0.7); h += smoothstep(120, 1500, far) * (ridged(x * 0.0009 + 3.1, z * 0.0009 + 7.7, 4) * 700 + ridged(x * 0.004 + 5.1, z * 0.004 + 2.2, 4) * 150 - 40) + smoothstep(20, 220, far) * ridged(x * 0.006 + 1, z * 0.006 + 8, 4) * 50;
  return h;
}

/** Afternoon under cloud: flat, cold, and no direction in it. */
const OVERCAST: Air = {
  sun: { dir: [-0.5, 0.62, 0.6], color: [0.86, 0.92, 1], power: 2.1 }, fill: { sky: 0xb2c0d0, ground: 0x565a54, power: 1.45 }, environment: 0.6, exposure: 1.02,
  haze: { ground: 0.0034, uniform: 0.0009, falloff: 0.034, base: 44, cool: [0.4, 0.45, 0.5], warm: [0.5, 0.52, 0.54], share: [0.05, 0.3] },
  sky: { low: [0.56, 0.6, 0.65], high: [0.32, 0.38, 0.46], glow: [0.7, 0.71, 0.72], band: [0.1, 0.5], halo: [0.8, 0.82, 0.85], disc: [0.1, 0.35], lit: [0.68, 0.71, 0.75], dark: [0.3, 0.34, 0.4], blush: [0.68, 0.69, 0.7], veil: [0.6, 0.63, 0.67], cloud: [0.12, 0.42, 0.95, 0.6], stars: 0 },
};
/** The same afternoon, an hour and a half later. */
const DUSK: Air = { ...OVERCAST, sun: { dir: [-0.8, 0.3, 0.4], color: [0.95, 0.78, 0.66], power: 1.5 }, fill: { sky: 0x8a97b0, ground: 0x4a4844, power: 1.15 }, environment: 0.42, exposure: 1.02, haze: { ground: 0.004, uniform: 0.0011, falloff: 0.034, base: 44, cool: [0.25, 0.29, 0.36], warm: [0.46, 0.38, 0.34], share: [0.05, 0.4] }, sky: { ...OVERCAST.sky, low: [0.42, 0.42, 0.47], high: [0.17, 0.21, 0.29], glow: [0.62, 0.48, 0.4], lit: [0.5, 0.47, 0.5], dark: [0.2, 0.22, 0.28], blush: [0.62, 0.45, 0.36], veil: [0.42, 0.42, 0.47] } };
/** Inside the hill there is no hour. What light there is comes from the lamps. */
export const INSIDE: Air = { ...OVERCAST, sun: { dir: [-0.5, 0.62, 0.6], color: [1, 1, 1], power: 0 }, fill: { sky: 0xb4bab0, ground: 0x746e62, power: 1.35 }, environment: 0.2, exposure: 1.18, haze: { ground: 0.006, uniform: 0.0035, falloff: 0.03, base: 48, cool: [0.028, 0.032, 0.03], warm: [0.05, 0.044, 0.034], share: [0.05, 0] } };

const within = (x: number, z: number) => (z > 0 || z < -110 || x < -34 || x > 26 || (z > -17 && Math.abs(x) > 2.4) ? 0 : 1 - smoothstep(-9, -0.8, z));
/** Mission 03: a station under the hill that is on no list. */
export const STATION: LevelDef = {
  id: 'station', name: 'Station Dhruva', world: { size: 320, cell: 2, limit: 146 }, natural, build: buildStation, spawn: { x: -7, z: 116, yaw: -0.25 },
  pads: [
    { id: 'coldfire', x: -1, z: 102, hx: 7, hz: 6, falloff: 14, lift: 0.2, blend: 0.95, dirt: 0.5 }, { id: 'ledge', x: 54, z: -36, hx: 5, hz: 6, falloff: 9, lift: 0.4, blend: 1, dirt: 0.3 },
    { id: 'yard', x: 0, z: 9, hx: 9, hz: 7, falloff: 9, lift: FLOOR - natural(0, 9), blend: 1, dirt: 0.75 },
    { id: 'neck', x: 0, z: -10, hx: 4, hz: 10, falloff: 2, lift: FLOOR - natural(0, -10), blend: 1, dirt: 0 },
    { id: 'upper', x: -4, z: -64, hx: 32, hz: 46, falloff: 2, lift: FLOOR - natural(-4, -64), blend: 1, dirt: 0 }, { id: 'lower', x: -4, z: -84.5, hx: 20, hz: 16.5, falloff: 10, lift: FLOOR - DOWN - natural(-4, -84.5), blend: 1, dirt: 0 },
  ],
  cover: [{ x0: -38, z0: -112, x1: 30, z1: -16 }, { x0: -6, z0: -16, x1: 6, z1: -2 }], under: { at: within, light: INSIDE },
  roads: [
    { id: 'path', name: 'Path to the Cutting', width: 1, foot: true, points: [[-10, 140], [-7, 116], [-2, 96], [9, 74], [6, 50], [-2, 30], [0, 14]] },
    { id: 'ledge', name: 'Goat Path', width: 0.6, foot: true, points: [[6, 50], [24, 34], [40, 14], [50, -8], [54, -30]] },
  ],
  forests: [{ x: -26, z: 82, rx: 42, rz: 62, density: 0.85 }, { x: 40, z: 88, rx: 42, rz: 52, density: 0.8 }, { x: -50, z: 20, rx: 22, rz: 26, density: 0.6 }, { x: 60, z: 26, rx: 20, rz: 20, density: 0.35 }],
  locations: [
    { id: 'listening', name: 'Listening Room', grid: 'ST-0702', x: 7.4, z: -25, radius: 5.4, description: 'Somebody still sits here every night.', discoverable: false }, { id: 'bunks', name: 'Bunk Room', grid: 'ST-0802', x: -8.4, z: -25.5, radius: 6.4, description: 'Beds for twelve. Two are made.', discoverable: false },
    { id: 'orderly', name: 'Orderly Room', grid: 'ST-0603', x: -6.4, z: -37, radius: 4.5, description: 'A desk, a typewriter and paper in four colours.', discoverable: false }, { id: 'sickroom', name: 'Sick Room', grid: 'ST-0604', x: -6.4, z: -47, radius: 4.4, description: 'Swept, warm, and in use.', discoverable: false },
    { id: 'machines', name: 'Machine Room', grid: 'ST-0605', x: 6.4, z: -53.5, radius: 4.7, description: 'The pump, and what feeds it.', discoverable: false }, { id: 'gauges', name: 'Gauge Room', grid: 'ST-2005', x: -20.5, z: -53, radius: 5.4, description: 'Every float in the hill ends at this wall.', discoverable: true },
    { id: 'drawings', name: 'Drawing Office', grid: 'ST-0807', x: 8.1, z: -75, radius: 5.9, description: 'What was built, and what was said to have been built.', discoverable: true }, { id: 'wetchamber', name: 'Door Four, Wet Side', grid: 'ST-0009', x: 1, z: -90.2, radius: 5.2, description: 'The side the water is on.', discoverable: true },
    { id: 'lowgallery', name: 'Lower Gallery', grid: 'ST-0008', x: 0, z: -76, radius: 10.5, description: 'It ends at a door.', discoverable: true }, { id: 'gaugegallery', name: 'Gauge Gallery', grid: 'ST-2008', x: -18, z: -84, radius: 13, description: 'Older than the station, and never dressed.', discoverable: true },
    { id: 'spine', name: 'Station Dhruva', grid: 'ST-0003', x: 0, z: -34, radius: 33, description: 'Built in 1966. Closed on paper in 1994.', discoverable: true }, { id: 'ledge', name: 'Ledge', grid: 'ST-5404', x: 54, z: -36, radius: 11, description: 'A shelf of rock above the trees.', discoverable: true },
    { id: 'cutting', name: 'The Cutting', grid: 'ST-0000', x: 0, z: 9, radius: 15, description: 'A concrete face let into the cliff.', discoverable: true }, { id: 'coldfire', name: 'Cold Fire', grid: 'ST-0010', x: -1, z: 102, radius: 14, description: 'Four arrived here, and five left.', discoverable: false },
  ],
  dressing: { lamps: LAMPS_03, smoke: [], mist: [[-20, 20], [24, 26], [0, 70], [-40, 100]], sounds: { generator: [6.4, -54], relay: [11, -25], fire: [-3, -30] }, menu: { eye: [-12, 1.7, 40], eyeBase: [-12, 40], look: [0, 3, 0], lookBase: [0, 6], focus: [0, 10] } },
  relief: [50, 80], light: { from: OVERCAST, to: DUSK },
  ground: { snow: [104, 180], hollows: [70, 100, 0.5], rock: [62, 210], grass: [0.86, 0.9, 0.66], canopy: [60, 96] }, plants: { treeline: [84, 80], tint: [0.8, 0.84, 0.78], bushes: 0.9, grass: 2.6, dry: 0.25, bare: (x, z) => (z < 3 && z > -115 && x > -40 && x < 32) || (Math.abs(x) < 9 && z < 17 && z > 0) },
  loading: ['Cutting the station into the hill', 'Growing the deodars above it'],
};
