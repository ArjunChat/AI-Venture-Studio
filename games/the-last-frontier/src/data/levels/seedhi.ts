import { buildSeedhi } from '../../game/world/seedhi';
import type { Air } from '../../game/world/atmosphere';
import type { LevelDef } from '../../game/world/Level';
import { fbm, lerp, ridged, smoothstep } from '../../utils/math';
import { CONE, FL, FLOORS, LAKE, on, RAVINE, ROOFS, type RoomId } from '../world/seedhiPlan';

/** The foot of the headwall. In the west it draws back around the lake. */
const HEADWALL = (x: number) => lerp(-114, -194, smoothstep(-36, -54, x));
/** From the last lorry shed in the south up to the works: forty metres in two hundred. West of the ravine a rib of rock carries the old stair, and behind the rib stands the lake. */
function natural(x: number, z: number): number {
  const rib = smoothstep(-40, -62, x), d = HEADWALL(x) - z, west = Math.max(0, -x - 104), east = Math.max(0, x - 98), e = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz), far = Math.hypot(Math.max(0, Math.abs(x) - 130), Math.max(0, -z - 160), Math.max(0, z - 230) * 0.7);
  let h = 44 + 40 * smoothstep(152, -36, z) - 6 * smoothstep(150, 260, z) + (fbm(x * 0.022 + 3, z * 0.022 + 17, 4) - 0.1) * 4.6 + fbm(x * 0.09, z * 0.09, 3) * 0.8;
  h += 5 * rib + 6.6 * smoothstep(58, 53, z) * smoothstep(-34, -38 - 24 * smoothstep(0, -70, z), x) + ridged(x * 0.02 + 6, z * 0.02 + 2, 3) * 3.4 * rib;
  if (d > 0) h += 26 * smoothstep(0, 9, d) + Math.max(0, d - 9) * 0.62 + smoothstep(6, 26, d) * ridged(x * 0.02 + 1, z * 0.02 + 5, 4) * 16;
  h += Math.min(west * 0.62 + (west * west) / 190, 120) * smoothstep(-90, -60, z) + Math.min(east * 0.6 + (east * east) / 160, 130);
  if (z < -86) h = lerp(h, LAKE.y - 9, 1 - smoothstep(0.82, 1.1, e)); // the bed of the lake
  h -= 13.5 * (1 - smoothstep(4.5, 11, Math.abs(x - RAVINE(z)))) * smoothstep(-80, -62, z) * (1 - 0.94 * Math.exp(-(((z - CONE) / 11) ** 2)));
  return h + smoothstep(20, 1500, far) * (ridged(x * 0.0009 + 3.1, z * 0.0009 + 7.7, 4) * 820 + ridged(x * 0.004 + 5.1, z * 0.004 + 2.2, 4) * 190 - 30) + smoothstep(10, 200, far) * ridged(x * 0.006 + 1, z * 0.006 + 8, 4) * 60;
}

/** Past midnight in thin snow. The cloud is torn, and somewhere behind it there is most of a moon. */
const NIGHT: Air = {
  sun: { dir: [-0.5, 0.62, 0.34], color: [0.6, 0.73, 1], power: 0.62 }, fill: { sky: 0x5f7aa8, ground: 0x3a4252, power: 0.62 }, environment: 0.16, exposure: 1.12,
  haze: { ground: 0.0042, uniform: 0.0019, falloff: 0.02, base: 60, cool: [0.05, 0.072, 0.115], warm: [0.08, 0.095, 0.135], share: [0.03, 0.12] },
  sky: { low: [0.075, 0.1, 0.155], high: [0.016, 0.027, 0.058], glow: [0.1, 0.12, 0.17], band: [0.1, 0.6], halo: [0.2, 0.25, 0.34], disc: [0.12, 0.18], lit: [0.12, 0.15, 0.215], dark: [0.028, 0.039, 0.068], blush: [0.12, 0.14, 0.18], veil: [0.075, 0.1, 0.15], cloud: [0.24, 0.6, 0.8, 0.5], stars: 0.55 },
};
/** The same night at four in the morning: the cloud has closed, and the snow has got heavier. */
const LATE: Air = { ...NIGHT, sun: { ...NIGHT.sun, power: 0.42 }, fill: { ...NIGHT.fill, power: 0.6 }, haze: { ...NIGHT.haze, uniform: 0.0032 }, sky: { ...NIGHT.sky, cloud: [0.05, 0.35, 0.95, 0.7], stars: 0.1 } };
/** Inside the hill. */
const INSIDE: Air = { ...NIGHT, sun: { ...NIGHT.sun, power: 0 }, fill: { sky: 0xb0b6b4, ground: 0x6c6a62, power: 1.05 }, environment: 0.16, exposure: 1.16, haze: { ground: 0.006, uniform: 0.0035, falloff: 0.03, base: 80, cool: [0.028, 0.032, 0.034], warm: [0.05, 0.044, 0.034], share: [0.05, 0] } };
const lamp = (at: [number, number, number], power = 11, of?: string, color = 0xffc07a, reach = 10) => ({ at, power, reach, color, ...(of ? { of } : {}) }), room = (id: RoomId, lx: number, lz: number, power = 9, of?: string) => { const p = on(id, lx, lz); return lamp([p.x, 2.35, p.z], power, of, 0xffcf96, 8); };
const FLOOD = 0xe6eeff, inHill = (x: number, z: number) => { const a = x > -33 && x < -2 && z < -114, b = x > 22 && x < 38 && z < -114; return a || b ? smoothstep(-114.2, -121, z) : 0; };

/** Mission 05: the Cold Stair, the works below the headwall, and the lake behind them. */
export const SEEDHI: LevelDef = {
  id: 'seedhi', name: 'Thandi Seedhi', world: { size: 400, cell: 2, limit: 188 }, natural, build: buildSeedhi, spawn: { x: 30, z: 146, yaw: 1.2 },
  pads: [
    { id: 'shed', x: 22, z: 143, hx: 9, hz: 9, falloff: 12, lift: 0.2, blend: 1, dirt: 0.5 }, { id: 'crest', x: -66, z: -95, hx: 3.4, hz: 2.6, falloff: 4, lift: 0.3, blend: 1, dirt: 0.2 }, { id: 'chain', x: 60, z: 59, hx: 7, hz: 6, falloff: 9, lift: 0, blend: 1, dirt: 0.5 }, { id: 'lookout', x: -80, z: 13, hx: 5, hz: 5, falloff: 7, lift: 0.8, blend: 1, dirt: 0.2 }, { id: 'crest', x: -66, z: -88, hx: 4, hz: 4, falloff: 8, lift: 0.3, blend: 0.9, dirt: 0.1 },
    { id: 'works', x: 27, z: -76, hx: 45, hz: 37.5, falloff: 9, lift: FL - natural(27, -76), blend: 1, dirt: 0.45 }, { id: 'hill_a', x: -17, z: -120, hx: 14.8, hz: 6.6, falloff: 2, lift: FL - natural(-17, -120), blend: 1, dirt: 0 }, { id: 'hill_b', x: 30, z: -132, hx: 7.6, hz: 18, falloff: 2, lift: FL - natural(30, -132), blend: 1, dirt: 0 },
  ],
  cover: [{ x0: -36, z0: -132, x1: 0, z1: -116 }, { x0: 18, z0: -154, x1: 42, z1: -116 }], lips: [{ x0: -8, x1: -4, z: -116, h: 3 }, { x0: 22, x1: 30, z: -116, h: 4.2 }], under: { at: inHill, light: INSIDE },
  roads: [
    { id: 'main', name: 'Works Road', width: 2, points: [[42, 199], [39, 172], [37, 146], [46, 118], [64, 90], [60, 60], [46, 38], [32, 12], [32, -14], [36, -40]] },
    { id: 'stair_low', name: 'Path to the Stair', width: 0.8, foot: true, points: [[34, 136], [8, 128], [-20, 122], [-42, 112], [-60, 92], [-70, 72], [-73, 60]] },
    { id: 'stair', name: 'Cold Stair', width: 0.8, foot: true, points: [[-75, 50], [-78, 32], [-79, 15], [-72, -12], [-66, -38], [-68, -64], [-68, -80], [-66, -95], [-57, -97], [-47, -94], [-26, -94], [-16, -92]] },
    { id: 'shelf', name: 'Pipe Shelf', width: 1.8, foot: true, points: [[62, 92], [80, 78], [90, 56], [86, 32], [68, 12], [46, -4], [34, -12]] },
  ],
  forests: [{ x: 74, z: 150, rx: 34, rz: 46, density: 0.5 }, { x: -10, z: 168, rx: 40, rz: 34, density: 0.5 }, { x: 10, z: 84, rx: 26, rz: 30, density: 0.3 }, { x: -96, z: 128, rx: 40, rz: 40, density: 0.45 }],
  locations: [
    { id: 'gallery_one', name: 'Gallery One', grid: 'TS-2612', x: 27, z: -132, radius: 14, description: 'It was driven to drain the lake. It has been shut since 2011.', discoverable: true },
    { id: 'gauge_end', name: 'Measuring Post', grid: 'TS-2712', x: -27, z: -121, radius: 7, description: 'Where the gauge gallery ends. Somebody has gone on measuring here.', discoverable: false },
    { id: 'core_shed', name: 'Core Shed', grid: 'TS-0508', ...on('core', 0, 0), radius: 5.6, description: 'Sixty years of rock, in boxes, with numbers on them.', discoverable: false },
    { id: 'relay_hut', name: 'Relay Hut', grid: 'TS-6309', ...on('relay', 0, 0), radius: 5.4, description: 'The mast that Devgarh\'s siren hangs on.', discoverable: true },
    { id: 'office_five', name: 'Site Office', grid: 'TS-6006', ...on('office', 0, 0), radius: 5.4, description: 'A desk, a kettle and a view of the wall.', discoverable: false },
    { id: 'crest', name: 'Moraine Crest', grid: 'TS-6608', x: -66, z: -95, radius: 11, description: 'From here one can see what everybody has been talking about.', discoverable: true },
    { id: 'lookout', name: 'Old Lookout', grid: 'TS-8001', x: -80, z: 13, radius: 11, description: 'Three walls and a view, built in 1966 to watch a border that has never moved.', discoverable: true },
    { id: 'chain', name: 'The Chain', grid: 'TS-6006', x: 60, z: 59, radius: 14, description: 'Two posts, a chain and a hut on runners.', discoverable: true },
    { id: 'stairfoot', name: 'Foot of the Stair', grid: 'TS-7306', x: -73, z: 62, radius: 10, description: 'Iron rungs in a wall of ice.', discoverable: true },
    { id: 'shed', name: 'Lorry Shed', grid: 'TS-2114', x: 22, z: 143, radius: 13, description: 'Where the road used to begin, and now ends.', discoverable: false },
    { id: 'works', name: 'Saral Works', grid: 'TS-2707', x: 27, z: -78, radius: 48, description: 'Floodlights, spoil heaps and warm huts, under a wall of rock.', discoverable: true },
  ],
  relief: [60, 70], light: { from: NIGHT, to: LATE, picture: 'qwantani_dawn', turn: 1.2, dusk: true, night: true },
  ground: { snow: [18, 40], hollows: [10, 30, 1], rock: [30, 400], grass: [0.7, 0.74, 0.72], canopy: [70, 104] },
  plants: { treeline: [82, 60], tint: [0.62, 0.68, 0.7], bushes: 0.06, grass: 0.03, dry: 1, bare: (x, z) => z < -30 || Math.abs(x - RAVINE(z)) < 11 || FLOORS.some((f) => Math.abs(x - f.x) < f.hx + 1 && Math.abs(z - f.z) < f.hz + 1) },
  gravel: (x, z) => (1 - smoothstep(3, 6, Math.abs(x - RAVINE(z)))) * smoothstep(-80, -62, z) * 0.6, loading: ['Cutting steps into the ice', 'Letting it snow'],
  dressing: {
    lamps: [
      room('shed', -1.4, -0.6, 13), lamp([on('shed', 1.9, -2.9).x, 0.7, on('shed', 1.9, -2.9).z], 6, undefined, 0xff8a3c, 6), room('core', 1.6, -0.6, 12), room('bunk', 0, 0, 10), room('mess', 0, -0.4, 11), room('office', 0.4, -0.4, 10, 'office_lamp'), room('relay', -0.2, -0.6, 8),
      lamp([7, 6.4, -84], 620, 'flood_west', FLOOD, 30), lamp([36, 6.4, -56], 720, 'flood_gate', FLOOD, 32), lamp([28, 6.4, -103], 620, 'flood_mouth', FLOOD, 30), lamp([64.4, 1.1, 57.4], 12, undefined, 0xff8a3c, 11), lamp([62.6, 2.4, 53.4], 9, undefined, 0xffcf96, 8), lamp([-80.6, 0.8, 12.4], 11, undefined, 0xff8a3c, 11), lamp([-6, 2.5, -112.4], 7, undefined, 0xffcf96, 8),
      lamp([26, 3, -118], 10, undefined, 0xffe0b0, 11), lamp([26, 3, -128], 10, undefined, 0xffe0b0, 11), lamp([32.6, 2.4, -132], 12, undefined, 0xffd9a8, 10), lamp([26, 2.4, -143], 6, undefined, 0xd4e2da, 9), lamp([-27, 2.3, -121], 11, undefined, 0xffd9a8, 10), lamp([-14, 2.2, -120], 6, undefined, 0xffd9a8, 9), lamp([-6, 2.2, -118], 6, undefined, 0xffd9a8, 8),
      lamp([59, 2, -62], 60, 'office_fire', 0xff7a2c, 18), lamp([56, 1.2, -62], 30, 'office_fire', 0xff9a3c, 14),
    ],
    smoke: [{ ...on('shed', 1.9, -2.9), up: 5 }, { ...on('bunk', 3.2, -2.3), up: 4.6 }, { ...on('mess', -2.9, -2.2), up: 4.6 }, { ...on('core', 3.7, -0.4), up: 4.6 }, { x: -80.6, z: 12.4, up: 0.8 }, { x: 64.4, z: 57.4, up: 1.1 }].map((s) => ({ at: [s.x, s.up, s.z] as [number, number, number], rate: 4, size: 0.8, alpha: 0.3, range: 170 })),
    mist: [[-26, 40], [-26, -20], [-90, -130], [60, 100], [10, 60]], falling: { kind: 'snow', amount: 1, roofs: ROOFS }, sounds: { generator: [52, -106], fire: [64.4, 57.4], relay: [63, -95] },
    menu: { eye: [-62, 2, -80], eyeBase: [-62, -80], look: [20, 3, -90], lookBase: [20, -90], focus: [10, -80] }, compound: { x: 27, z: -76, w: 90, d: 74 },
  },
};
