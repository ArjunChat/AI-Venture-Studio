import { buildDevgarh } from '../../game/world/devgarh';
import type { Air } from '../../game/world/atmosphere';
import type { LevelDef } from '../../game/world/Level';
import { fbm, lerp, ridged, smoothstep } from '../../utils/math';
import { FLOORS, on, RIVER, ROOFS, TERRACE } from '../world/devgarhPlan';

/** How far from the river's middle the hills begin, on the town's side: wide around the bazaar, narrow above and below it. */
const shelf = (z: number) => lerp(lerp(112, 74, smoothstep(58, 108, z)), 84, smoothstep(-62, -112, z));
/** A shelf of old river gravel between a brown river and a green hill. North of the town a spur of rock comes down to the water. */
function natural(x: number, z: number): number {
  const d = x - RIVER(z), west = Math.max(0, -d - shelf(z)), east = Math.max(0, d - 17), far = Math.hypot(Math.max(0, -d - 190, d - 120), Math.max(0, Math.abs(z) - 260) * 0.5);
  let h = TERRACE(z) + fbm(x * 0.02 + 7, z * 0.02 + 31, 3) * (1.4 + Math.min(6, west * 0.07)) + fbm(x * 0.08, z * 0.08, 2) * 0.35;
  h += Math.min(west * 0.31 + (west * west) / 420, 92 + west * 0.16) + Math.min(east * 0.4 + (east * east) / 260, 110 + east * 0.2) + (west > 6 || east > 6 ? ridged(x * 0.009 + 3, z * 0.009 + 5, 3) * smoothstep(6, 70, Math.max(west, east)) * 11 : 0);
  h += 12.5 * Math.exp(-(((z + 108) / 12.5) ** 2)) * (1 - smoothstep(-24, -13, d)) * smoothstep(-150, -70, d) + smoothstep(120, 1500, far) * (ridged(x * 0.0009 + 4.2, z * 0.0009 + 8.4, 4) * 560 + ridged(x * 0.004 + 2, z * 0.004 + 6, 4) * 120 - 30);
  return h - 6.4 * (1 - smoothstep(6.5, 13.5, Math.abs(d)));
}

/** Four days of rain. There is no sun in it anywhere, only a lighter grey. */
const RAIN: Air = {
  sun: { dir: [-0.45, 0.72, 0.5], color: [0.84, 0.9, 1], power: 1.25 }, fill: { sky: 0xa9b6c4, ground: 0x55584f, power: 1.35 }, environment: 0.5, exposure: 1.0,
  haze: { ground: 0.0044, uniform: 0.0017, falloff: 0.026, base: 40, cool: [0.36, 0.41, 0.46], warm: [0.42, 0.45, 0.47], share: [0.03, 0.15] },
  sky: { low: [0.5, 0.54, 0.58], high: [0.3, 0.35, 0.41], glow: [0.56, 0.59, 0.62], band: [0.1, 0.4], halo: [0.6, 0.63, 0.67], disc: [0, 0], lit: [0.55, 0.59, 0.63], dark: [0.25, 0.29, 0.34], blush: [0.55, 0.57, 0.6], veil: [0.5, 0.54, 0.58], cloud: [0.02, 0.3, 1, 0.75], stars: 0 },
};
/** The same rain, two hours after dark. What little light there is comes back from the cloud over the bazaar. */
const NIGHT: Air = {
  sun: { dir: [0.4, 0.8, -0.35], color: [0.58, 0.7, 1], power: 0.62 }, fill: { sky: 0x5b6f92, ground: 0x2c3036, power: 0.86 }, environment: 0.2, exposure: 1.1,
  haze: { ground: 0.0052, uniform: 0.0022, falloff: 0.026, base: 40, cool: [0.045, 0.06, 0.088], warm: [0.075, 0.075, 0.085], share: [0.03, 0.1] },
  sky: { low: [0.075, 0.09, 0.125], high: [0.022, 0.032, 0.055], glow: [0.1, 0.1, 0.12], band: [0.1, 0.5], halo: [0.09, 0.1, 0.13], disc: [0, 0], lit: [0.085, 0.1, 0.135], dark: [0.028, 0.036, 0.055], blush: [0.11, 0.1, 0.11], veil: [0.07, 0.085, 0.115], cloud: [0.02, 0.3, 1, 0.75], stars: 0 },
};
const lamp = (at: [number, number, number], power = 11, of?: string, color = 0xffc07a, reach = 10) => ({ at, power, reach, color, ...(of ? { of } : {}) }), room = (id: Parameters<typeof on>[0], lx: number, lz: number, power = 9, of?: string) => { const p = on(id, lx, lz); return lamp([p.x, 2.35, p.z], power, of, 0xffcf96, 8); };

/** Mission 04: the river town, and the first place in the valley where people still live. */
export const DEVGARH: LevelDef = {
  id: 'devgarh', name: 'Devgarh', world: { size: 400, cell: 2, limit: 188 }, natural, build: buildDevgarh, spawn: { x: 13, z: 78, yaw: 0.35 },
  pads: [
    { id: 'town', x: -2, z: -8, hx: 30, hz: 54, falloff: 14, lift: 0, blend: 1, dirt: 0.35 }, { id: 'school', x: -38, z: 8, hx: 14, hz: 14, falloff: 12, lift: 1.2, blend: 1, dirt: 0.8 }, { id: 'stand', x: 14, z: 66, hx: 13, hz: 10, falloff: 10, lift: 0, blend: 1, dirt: 0.9 },
    { id: 'yard', x: 36, z: 124.5, hx: 20, hz: 21, falloff: 7, lift: -0.8, blend: 1, dirt: 0.85 }, { id: 'mill', x: -9, z: -148, hx: 14, hz: 9, falloff: 12, lift: 0.6, blend: 1, dirt: 0.7 }, { id: 'floors', x: -112, z: -62, hx: 13, hz: 10, falloff: 14, lift: 1, blend: 1, dirt: 0.55 },
    { id: 'bend', x: 10, z: -131, hx: 5, hz: 4, falloff: 9, lift: 0, blend: 0.9, dirt: 0.4 }, { id: 'bridge', x: 37, z: -84, hx: 5, hz: 4, falloff: 6, lift: 0.2, blend: 0.9, dirt: 0.6 },
  ],
  roads: [
    { id: 'main', name: 'River Road', width: 2.2, points: [[-2, -199], [-1, -168], [2, -144], [12, -130], [23, -116], [25, -102], [20, -86], [6, -66], [0, -48], [0, -20], [0, 10], [2, 40], [8, 62], [10, 84], [4, 112], [-4, 150], [-6, 199]] },
    { id: 'works', name: 'Works Track', width: 1.8, points: [[10, 84], [20, 92], [28, 99], [29.5, 108]] },
    { id: 'school', name: 'School Lane', width: 1.2, foot: true, points: [[0, 12], [-12, 14], [-24, 14], [-30, 12]] },
    { id: 'bridge', name: 'Bridge Lane', width: 1.2, foot: true, points: [[20, -86], [28, -85], [37, -84]] },
    { id: 'river', name: 'River Walk', width: 1, foot: true, points: [[36, -80], [32, -58], [32, -24], [34, 10], [34, 40], [24, 58]] },
    { id: 'floors', name: 'Floors Path', width: 0.9, foot: true, points: [[0, -47], [-18, -50], [-42, -44], [-62, -50], [-82, -60], [-100, -62]] },
    { id: 'terraces', name: 'Terrace Path', width: 0.8, foot: true, points: [[-14, -142], [-32, -134], [-46, -120], [-50, -104], [-46, -86], [-40, -66], [-42, -44]] },
    { id: 'spur', name: 'Spur', width: 0.6, foot: true, points: [[-46, -110], [-28, -109], [-10, -107], [5, -106]] },
    { id: 'fields', name: 'Field Path', width: 0.7, foot: true, points: [[-22, 24], [-28, 48], [-24, 76], [-10, 100], [6, 128], [13, 138]] },
  ],
  forests: [{ x: -120, z: 40, rx: 60, rz: 74, density: 0.5 }, { x: -96, z: -138, rx: 56, rz: 40, density: 0.55 }, { x: 140, z: -40, rx: 46, rz: 120, density: 0.5 }, { x: 142, z: 130, rx: 44, rz: 50, density: 0.6 }, { x: -78, z: 140, rx: 46, rz: 50, density: 0.5 }],
  locations: [
    { id: 'kitchen', name: 'School Kitchen', grid: 'DG-3400', ...on('school', -6.2, 0), radius: 3, description: 'A stove, a table and more tin cups than people.', discoverable: false },
    { id: 'depot_office', name: 'Works Office', grid: 'DG-4411', x: 44, z: 114, radius: 3.8, description: 'Two rooms\' worth of paper in one room, and half of it in boxes.', discoverable: false },
    { id: 'cold_store', name: 'Cold Store', grid: 'DG-4813', x: 48, z: 134.5, radius: 3.4, description: 'Built for apples.', discoverable: false },
    { id: 'school', name: 'Old School', grid: 'DG-3401', x: -38, z: 8, radius: 20, description: 'Government Middle School, Devgarh. Forty-one people have their dinner here.', discoverable: true },
    { id: 'bridge', name: 'Footbridge', grid: 'DG-3709', x: 38, z: -84, radius: 13, description: 'A concrete footbridge with the river\'s own marks on its pier.', discoverable: true },
    { id: 'depot', name: 'Saral Works Yard', grid: 'DG-3612', x: 36, z: 125, radius: 25, description: 'A walled yard on the river terrace, below the town.', discoverable: true },
    { id: 'cut', name: 'The Cut', grid: 'DG-2510', x: 24, z: -108, radius: 20, description: 'Where the river road goes through the spur.', discoverable: true },
    { id: 'mill', name: 'Sawmill Sheds', grid: 'DG-0914', x: -9, z: -148, radius: 19, description: 'An old sawmill north of the town, dry and draughty. The people of Sonapani sleep here.', discoverable: true },
    { id: 'floors', name: 'Threshing Floors', grid: 'DG-1106', x: -112, z: -62, radius: 17, description: 'Two stone circles above the town, with a hay shed. High, dry and very cold.', discoverable: true },
    { id: 'terraces', name: 'Terraces', grid: 'DG-4608', x: -45, z: -80, radius: 17, description: 'Potato fields behind stone walls, with a path that goes round the spur.', discoverable: true },
    { id: 'stand', name: 'Bus Stand', grid: 'DG-1406', x: 14, z: 66, radius: 16, description: 'Two buses, one tent and a list of departures that nobody has changed since spring.', discoverable: false },
    { id: 'bazaar', name: 'Devgarh Bazaar', grid: 'DG-0000', x: 0, z: -6, radius: 52, description: 'One street, eleven shops and everybody\'s opinion.', discoverable: true },
  ],
  relief: [40, 70],
  light: { from: RAIN, to: NIGHT, picture: 'qwantani_dawn', turn: 2.2, dusk: true },
  ground: { snow: [240, 330], hollows: [150, 210, 0.7], rock: [120, 230], grass: [0.66, 0.86, 0.58], canopy: [140, 190] },
  plants: { treeline: [170, 150], tint: [0.74, 0.92, 0.72], bushes: 0.8, grass: 1.6, dry: 0.02, bare: (x, z) => Math.abs(x - RIVER(z)) < 9.4 || FLOORS.some((f) => Math.abs(x - f.x) < f.hx + 1 && Math.abs(z - f.z) < f.hz + 1) || (Math.abs(x + 10) < 7.4 && Math.abs(z + 152) < 4.4) || (Math.abs(x + 118) < 5 && Math.abs(z + 68) < 3) || Math.hypot(x + 108, z + 60) < 6.4 || (Math.abs(x) < 5 && Math.abs(z) < 50) },
  gravel: (x, z) => 1 - smoothstep(8, 13, Math.abs(x - RIVER(z))), loading: ['Raising the bazaar', 'Letting it rain'],
  dressing: {
    lamps: [
      room('school', -6.2, 0.2, 10), room('school', 3.4, 0, 9), room('shop', -0.6, 0.4), room('clinic', -1.4, 0), room('block', 0, 0, 7), room('office', -0.6, 0, 9, 'yard_lamps'), lamp([48, 1.1, 134.8], 3.2, undefined, 0xffb066, 6),
      lamp([-3.8, 3.4, -46], 12, 'dusk'), lamp([3.8, 3.4, -22], 12, 'dusk'), lamp([-3.8, 3.4, 2], 12, 'dusk'), lamp([3.8, 3.4, 26], 12, 'dusk'), lamp([7, 2.1, 13.4], 9), lamp([12.6, 3.2, 60], 12, 'dusk'), lamp([-26, 3.2, 9.4], 12, 'dusk'), lamp([-43.6, 0.7, 16.4], 9, undefined, 0xff8a3c),
      lamp([31.6, 4.6, 106.2], 22, 'yard_lamps', 0xe8ecff, 17), lamp([39.6, 4.2, 122.6], 20, 'yard_lamps', 0xffd9a8, 15), lamp([25, 3, 131], 14, 'yard_lamps', 0xffd9a8, 12), lamp([24.4, 1.5, -112.4], 13, 'cut_lamps', 0xfff0d0, 13), lamp([-9.4, 1.0, -153.6], 9, undefined, 0xffb066), lamp([-8.4, 0.7, -144], 10, undefined, 0xff8a3c), lamp([-118, 0.7, -69.2], 7, undefined, 0xffb066), lamp([-108.6, 0.7, -60.4], 9, 'ridge_fire', 0xff8a3c),
    ],
    smoke: [{ ...on('school', -7.4, -2.4), up: 5 }, { x: 7.6, z: 12.2, up: 3 }, { x: -8.4, z: -144, up: 0.6 }, { x: -43.6, z: 16.4, up: 0.8 }].map((s) => ({ at: [s.x, s.up, s.z] as [number, number, number], rate: 4, size: 0.8, alpha: 0.36, range: 170 })),
    mist: [[-90, -20], [120, -60], [110, 60], [-70, 90], [-60, -150]], falling: { kind: 'rain', amount: 1, roofs: ROOFS },
    sounds: { generator: [21.6, 141.6], fire: [-43.6, 16.4] }, streamAt: (x, z) => Math.max(0, Math.abs(x - RIVER(z)) - 9) * 0.62,
    menu: { eye: [2.4, 2.2, 52], eyeBase: [2.4, 52], look: [-1, 4, -20], lookBase: [-1, -20], focus: [0, 20] },
    compound: { x: 36, z: 124.5, w: 38, d: 41 },
  },
};
