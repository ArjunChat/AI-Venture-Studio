import { buildKuhasa } from '../../game/world/kuhasa';
import type { Air } from '../../game/world/atmosphere';
import type { LevelDef } from '../../game/world/Level';
import { fbm, lerp, ridged, smoothstep } from '../../utils/math';
import { FLOORS, STREAM } from '../world/kuhasaPlan';

/** The meadow opens behind a narrow approach in the south-west, climbs gently to the north and is cut in two by the ravine. */
function natural(x: number, z: number): number {
  const narrow = smoothstep(62, 126, z), half = lerp(124, 42, narrow), side = Math.abs(x - 12 * Math.sin(z * 0.012 + 0.6) + narrow * 60);
  const wall = Math.max(0, side - half), head = Math.max(0, -z - 146), climb = Math.max(-46, Math.min(34, (190 - z) * 0.085)), far = Math.hypot(Math.max(0, side - half - 14), Math.max(0, -z - 120), Math.max(0, z - 330) * 0.7);
  let h = 70 + climb + fbm(x * 0.012 + 40, z * 0.012 + 11, 4) * 9 + fbm(x * 0.055, z * 0.055, 3) * 1.4;
  h += Math.min(wall * 0.3 + (wall * wall) / 210, 46 + wall * 0.2) + Math.min((head * head) / 130, 34 + head * 0.16);
  h += smoothstep(140, 1700, far) * (ridged(x * 0.00085 + 9.2, z * 0.00085 + 2.4, 4) * 640 + ridged(x * 0.0036 + 1.7, z * 0.0036 + 6.1, 4) * 150 - 40) + smoothstep(20, 260, far) * ridged(x * 0.006 + 4, z * 0.006, 4) * 46;
  const s = STREAM(x), d = Math.abs(z - s) / 1.05; h -= 10 * (1 - smoothstep(3.2, 15.5, d)) * (1 - smoothstep(260, 420, Math.abs(x)));
  return h;
}

/** Civil twilight: the east is pale, the valley still blue, and the first stars are going. */
const BEFORE_DAWN: Air = {
  sun: { dir: [0.8, 0.34, -0.36], color: [0.62, 0.74, 1], power: 1.7 }, fill: { sky: 0x93a9cc, ground: 0x44464a, power: 1.55 }, environment: 0.5, exposure: 1.3,
  haze: { ground: 0.0014, uniform: 0.0005, falloff: 0.026, base: 74, cool: [0.15, 0.205, 0.3], warm: [0.4, 0.35, 0.4], share: [0.04, 0.5] },
  sky: { low: [0.3, 0.37, 0.48], high: [0.035, 0.07, 0.15], glow: [0.66, 0.47, 0.42], band: [0.14, 0.85], halo: [0.7, 0.5, 0.42], disc: [0.25, 0], lit: [0.34, 0.37, 0.46], dark: [0.12, 0.15, 0.22], blush: [0.62, 0.36, 0.3], veil: [0.42, 0.42, 0.5], cloud: [0.44, 0.78, 0.6, 0.3], stars: 0.7 },
};
/** The sun has just cleared the eastern ridge. */
const SUNRISE: Air = {
  sun: { dir: [0.84, 0.25, -0.3], color: [1, 0.76, 0.54], power: 5 }, fill: { sky: 0xaabdd9, ground: 0x625a4e, power: 1.15 }, environment: 0.62, exposure: 1.08,
  haze: { ground: 0.0018, uniform: 0.00052, falloff: 0.03, base: 72, cool: [0.36, 0.43, 0.53], warm: [0.92, 0.72, 0.52], share: [0.08, 0.7] },
  sky: { low: [0.55, 0.6, 0.68], high: [0.14, 0.25, 0.43], glow: [1, 0.74, 0.5], band: [0.2, 0.85], halo: [1, 0.76, 0.5], disc: [0.5, 2.6], lit: [0.95, 0.84, 0.77], dark: [0.36, 0.38, 0.46], blush: [1, 0.62, 0.38], veil: [0.88, 0.76, 0.7], cloud: [0.44, 0.78, 0.65, 0.35], stars: 0 },
};

/** Mission 02: a summer pasture at the tree line, with the first snow in its hollows. */
export const KUHASA: LevelDef = {
  id: 'kuhasa', name: 'Kuhasa Meadow', world: { size: 400, cell: 2, limit: 188 }, natural, build: buildKuhasa, spawn: { x: -58.5, z: 172, yaw: 0.12 },
  pads: [
    { id: 'roadhead', x: -62, z: 166, hx: 11, hz: 9, falloff: 14, lift: 0.3, blend: 1, dirt: 0.8 }, { id: 'cairn', x: -90, z: 104, hx: 4, hz: 4, falloff: 9, lift: 1.2, blend: 0.8, dirt: 0.35 },
    { id: 'camp', x: -40, z: 46, hx: 15, hz: 12, falloff: 14, lift: 0.4, blend: 0.95, dirt: 0.45 }, { id: 'gauge', x: 106, z: 8, hx: 11, hz: 9, falloff: 24, lift: 6, blend: 1, dirt: 0.6 },
    { id: 'ford_w', x: -86, z: STREAM(-86), hx: 4, hz: 2.5, falloff: 7, lift: 0, blend: 1, dirt: 0 }, { id: 'ford_e', x: 56, z: STREAM(56), hx: 4, hz: 2.5, falloff: 7, lift: 0, blend: 1, dirt: 0 }, { id: 'ford_g', x: -128, z: STREAM(-128), hx: 3, hz: 2, falloff: 6, lift: 0, blend: 1, dirt: 0 },
    { id: 'settlement', x: -30, z: -100, hx: 27, hz: 16, falloff: 18, lift: 1.2, blend: 0.96, dirt: 0.6 }, { id: 'hide', x: -120, z: -58, hx: 6, hz: 5, falloff: 20, lift: 9, blend: 1, dirt: 0.3 }, { id: 'cache', x: 62, z: -118, hx: 8, hz: 6, falloff: 14, lift: 1, blend: 0.95, dirt: 0.5 },
  ],
  roads: [
    { id: 'main', name: 'Motor Road', width: 2, points: [[-66, 199], [-61, 184], [-60, 172]] },
    { id: 'trail', name: 'Supply Trail', width: 1, foot: true, points: [[-60, 172], [-64, 150], [-78, 126], [-84, 108], [-78, 86], [-60, 68], [-44, 52]] },
    { id: 'gauge', name: 'Gauge Path', width: 0.8, foot: true, points: [[-44, 52], [-22, 42], [8, 36], [44, 30], [74, 18], [98, 9]] },
    { id: 'ford', name: 'Ford Path', width: 0.8, foot: true, points: [[-44, 52], [-62, 38], [-78, 16], [-86, STREAM(-86)], [-80, -34], [-62, -62], [-46, -86]] },
    { id: 'meadow', name: 'Meadow Path', width: 0.8, foot: true, points: [[98, 9], [80, 0], [62, -6], [56, STREAM(56)], [42, -44], [22, -68], [-4, -90]] },
    { id: 'goat', name: 'Goat Path', width: 0.6, foot: true, points: [[-84, 108], [-104, 84], [-122, 52], [-128, STREAM(-128)], [-132, -26], [-120, -54]] },
    { id: 'hide', name: 'Lookout Path', width: 0.6, foot: true, points: [[-50, -98], [-72, -98], [-96, -82], [-116, -60]] },
    { id: 'cache', name: 'Old Works Path', width: 0.8, foot: true, points: [[-6, -96], [20, -106], [44, -114], [60, -117]] },
  ],
  forests: [{ x: -20, z: 146, rx: 40, rz: 46, density: 0.75 }, { x: -118, z: 150, rx: 40, rz: 46, density: 0.7 }, { x: 80, z: 122, rx: 80, rz: 44, density: 0.4 }, { x: -120, z: 84, rx: 26, rz: 24, density: 0.35 }, { x: 150, z: 60, rx: 34, rz: 34, density: 0.25 }],
  locations: [
    { id: 'clinic', name: 'Kuhasa Health Post', grid: 'KM-2210', x: -22, z: -104, radius: 3.6, description: 'One room for the sick, one for everybody else.', discoverable: false },
    { id: 'settlement', name: 'Kuhasa', grid: 'KM-3010', x: -30, z: -100, radius: 31, description: 'Stone houses used from May until the first snow.', discoverable: true },
    { id: 'gauge', name: 'Relay Hut', grid: 'KM-1000', x: 106, z: 8, radius: 17, description: 'A stone hut and a mast. Not on the signals plan.', discoverable: true },
    { id: 'camp', name: 'Kestrel\'s Camp', grid: 'KM-4004', x: -40, z: 46, radius: 21, description: 'The relay camp of the reconnaissance team.', discoverable: true },
    { id: 'hide', name: 'Shepherd\'s Lookout', grid: 'KM-1205', x: -120, z: -58, radius: 9, description: 'A wall of stones above the houses.', discoverable: true },
    { id: 'cache', name: 'Old Works Shed', grid: 'KM-0611', x: 62, z: -118, radius: 12, description: 'Collapsed on one side, and swept on the other.', discoverable: true },
    { id: 'cairn', name: 'Trail Cairn', grid: 'KM-9010', x: -90, z: 104, radius: 11, description: 'Stones and cloth where the trail leaves the trees.', discoverable: true },
    { id: 'bridge', name: 'Cut Bridge', grid: 'KM-0101', x: -12, z: STREAM(-12), radius: 17, description: 'A herders\' footbridge over the ravine. Its northern cables are down.', discoverable: true },
    { id: 'roadhead', name: 'Road Head', grid: 'KM-6016', x: -62, z: 166, radius: 24, description: 'The end of the motor road.', discoverable: false },
  ],
  relief: [66, 66],
  light: { from: BEFORE_DAWN, to: SUNRISE, picture: 'qwantani_dawn', turn: 0.6 },
  ground: { snow: [172, 300], hollows: [66, 96, 0.9], rock: [168, 330], grass: [1.04, 0.92, 0.66], canopy: [84, 124] }, plants: { treeline: [128, 122], tint: [1.06, 0.86, 0.66], bushes: 0.55, grass: 2.4, dry: 0.3, bare: (x, z) => Math.abs(z - STREAM(x)) < 3.4 || FLOORS.some((f) => Math.abs(x - f.x) < f.hx + 0.8 && Math.abs(z - f.z) < f.hz + 0.8) || (Math.abs(x - 62) < 5.4 && Math.abs(z + 120) < 3.6) },
  gravel: (x, z) => 1 - smoothstep(2.6, 6, Math.abs(z - STREAM(x))), loading: ['Raising the stone houses', 'Growing the high meadow'],
  dressing: {
    lamps: [
      { at: [-24.6, 2.1, -104.4], color: 0xffc27a, power: 13, reach: 9 }, { at: [-19.4, 2.0, -103.2], color: 0xffb066, power: 9, reach: 8 }, { at: [104.6, 2.2, 6.6], color: 0xffd9a8, power: 9, reach: 8 },
    ],
    brazier: [-31.6, 0.3, -92.4], smoke: [{ at: [-24.8, 4.9, -106], rate: 4, size: 0.8, alpha: 0.4, range: 240 }], mist: [[-150, -20], [30, -30], [120, -60], [-20, -170], [100, 90]],
    sounds: { generator: [-9.4, -107.5], relay: [105, 5.4], fire: [-31.6, -92.4] }, streamAt: (x, z) => Math.abs(z - STREAM(x)),
    menu: { eye: [-60, 3, 176], eyeBase: [-60, 176], look: [-60, 6, 100], lookBase: [-60, 100], focus: [-60, 150] },
  },
};
