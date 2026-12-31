import type { Chamber } from '../../game/world/underground';
import type { House } from './devgarhPlan';
import type { PropDef } from './props';

const PI = Math.PI;
/** Height of the works above the sea of this level: a shelf cut into the mountain below the headwall. */
export const FL = 84;
/** The ravine that the lake once ran down: x for every z. It begins under the moraine and has been dry for seven months. */
export const RAVINE = (z: number) => -26 + 7 * Math.sin(z * 0.035);
/** Chhaya Tal, behind the moraine, and how high it stands tonight. Seven metres above the men who are drilling under it. */
export const LAKE = { x: -104, z: -140, rx: 62, rz: 46, y: 91 } as const;
/** An avalanche came down here in March and filled the ravine. It is the only way across. */
export const CONE = 122;

/** Houses with a room to walk into. Their front is their own +Z side. */
export const ROOMS = {
  shed: { x: 21, z: 142, yaw: PI / 2, W: 11, D: 8, up: 0.2 }, core: { x: -5, z: -84, yaw: PI / 2, W: 8.6, D: 6.2, up: 0.3 }, bunk: { x: 6, z: -50, yaw: PI, W: 10, D: 6, up: 0.3 },
  mess: { x: 22, z: -48, yaw: PI, W: 8, D: 6, up: 0.3 }, office: { x: 60, z: -62, yaw: -PI / 2, W: 7.4, D: 5.8, up: 0.3 }, relay: { x: 63, z: -95, yaw: -PI / 2, W: 6.2, D: 5.2, up: 0.3 },
} satisfies Record<string, House>;
export type RoomId = keyof typeof ROOMS;
/** A point given in the measure of a house: to its right and out of its front. */
export function on(id: RoomId, lx: number, lz: number) { const { x, z, yaw } = ROOMS[id], c = Math.cos(yaw), s = Math.sin(yaw); return { x: +(x + lx * c + lz * s).toFixed(3), z: +(z - lx * s + lz * c).toFixed(3) }; }
const side = (yaw: number) => Math.abs(Math.sin(yaw)) > 0.5, box = (r: House, by: number) => ({ x: r.x, z: r.z, hx: (side(r.yaw) ? r.D : r.W) / 2 + by, hz: (side(r.yaw) ? r.W : r.D) / 2 + by });
/** Rooms whose floor lies above the ground. */
export const FLOORS = Object.values(ROOMS).map((r) => ({ ...box(r, -0.3), up: r.up }));
/** Roofs that keep the snow off. */
export const ROOFS = [...Object.values(ROOMS).map((r) => ({ ...box(r, 0.4), up: 3.4 })), { x: 52, z: -106, hx: 2.6, hz: 2.2, up: 2.8 }];

/** Rooms in the hill. Gallery One, driven to drain the lake and plugged in 2011, and the last forty metres of the old gauge gallery. */
export const TUNNELS: Chamber[] = [
  { id: 'mouth', x0: 23.6, x1: 28.4, z0: -138, z1: -114.2, h: 3.4, rough: true, dado: null, wall: 'rock', floor: 'concrete', gaps: [{ side: 's', at: 26, w: 3.4, h: 3 }, { side: 'e', at: -132, w: 2 }, { side: 'n', at: 26, w: 2.4, h: 2.6 }] },
  { id: 'load', x0: 29, x1: 36, z0: -135.6, z1: -128.4, h: 2.8, rough: true, dado: null, wall: 'rock', floor: 'concrete', gaps: [{ side: 'w', at: -132, w: 2 }] },
  { id: 'plug', x0: 24.2, x1: 27.8, z0: -149, z1: -138.6, h: 2.8, rough: true, dado: null, wall: 'concrete', floor: 'concrete', gaps: [{ side: 's', at: 26, w: 2.4, h: 2.6 }] },
  { id: 'gpost', x0: -31, x1: -23.2, z0: -126, z1: -117, h: 2.7, dado: 'fieldgreen', gaps: [{ side: 'e', at: -120, w: 1.5 }] },
  { id: 'gauges', x0: -22.9, x1: -7.6, z0: -121.4, z1: -118.6, h: 2.5, rough: true, dado: null, wall: 'rock', floor: 'concrete', open: ['e'], gaps: [{ side: 'w', at: -120, w: 1.5 }] },
  { id: 'gdoor', x0: -7.4, x1: -4.6, z0: -121.4, z1: -114.2, h: 2.5, rough: true, dado: null, wall: 'rock', floor: 'concrete', gaps: [{ side: 'w', at: -120, w: 2.8, h: 2.5 }, { side: 's', at: -6, w: 1.4, h: 2.15, leaf: { id: 'gauge_door', label: 'Gauge Door', open: false, mat: 'steel' } }] },
];
/** Spoil from the tunnel, tipped where it was easiest. */
export const HEAPS = [[10, -72, 5, 2.6], [40, -84, 4.4, 2.3], [16, -97, 4.6, 2.5], [41, -101, 3.4, 1.9], [23, -84, 3.6, 2], [48, -72, 3.2, 1.7], [-14, -68, 3.4, 1.9]] as const;
/** Snow that a plough has pushed aside: as high as a man's belt, and it stops a bullet. */
export const BANKS = [[27, -62, 7, 0.1], [44, -56, 6, 1.4], [34, -76, 5, 1.2], [2, -68, 5, 0.4], [6, -90, 5, 1.5], [30, -92, 6, 0.2], [52, -84, 5, 1.3], [21, -106, 4, 1.4], [34, -107, 4, 1.7], [44, -46, 5, 0.1], [58, -78, 5, 0.2], [-15, -92, 5, 0.3], [-2, -104, 4, 0.2]] as const;
/** Where the floodlights reach. Each section has its own switch. */
export const LIT = [{ id: 'flood_west', x: 7, z: -84, r: 15 }, { id: 'flood_gate', x: 36, z: -56, r: 17 }, { id: 'flood_mouth', x: 28, z: -103, r: 14 }] as const;

const put = (id: RoomId, model: string, lx: number, lz: number, p: Partial<PropDef> = {}): PropDef => ({ model, ...on(id, lx, lz), ...p, yaw: (p.yaw ?? 0) + ROOMS[id].yaw });
const desk = { scale: 0.85, half: [1, 0.4, 0.47] } as Partial<PropDef>, bed = { half: [0.46, 0.3, 1] } as Partial<PropDef>, bench = { half: [0.58, 0.24, 0.24] } as Partial<PropDef>, crate = { half: [0.62, 0.23, 0.26] } as Partial<PropDef>, drum = { half: [0.3, 0.45, 0.3] } as Partial<PropDef>;
export const PROPS_05: PropDef[] = [
  // --- lorry shed: a table made of what there was
  put('shed', 'small_wooden_table_01', -1.2, -0.6, { scale: 1.9, half: [0.46, 0.27, 0.22] }), put('shed', 'wooden_lantern_01', -1.6, -0.6, { y: 1.02, scale: 0.8 }), put('shed', 'binder_notebook', -0.8, -0.5, { y: 1.02, yaw: 0.3, scale: 0.8 }), put('shed', 'modified_thermos', -1.2, -0.85, { y: 1.02 }), put('shed', 'vintage_radio_transceiver', -4.4, -3.1, { y: 0.46, yaw: 0.2 }), put('shed', 'wooden_military_crate', -4.4, -3.1, crate), put('shed', 'wooden_military_crate', -3.0, -3.2, { ...crate, yaw: 0.1 }),
  put('shed', 'barrel_stove', 1.9, -2.9, { half: [0.3, 0.43, 0.3] }), put('shed', 'metal_jug', 1.9, -2.9, { y: 0.86, scale: 0.8 }), put('shed', 'painted_wooden_bench', 3.6, -3.3, bench), put('shed', 'old_tyre', 4.6, 1.8), put('shed', 'old_tyre', 4.6, 1.8, { y: 0.2, yaw: 0.8 }), put('shed', 'old_tyre', 4.5, 1.8, { y: 0.4, yaw: 1.6 }), put('shed', 'tool_cart', 4.6, -0.6, { half: [0.25, 0.45, 0.4], yaw: PI / 2 }), put('shed', 'Barrel_01', -4.8, 2.4, drum), put('shed', 'metal_jerrycan_green', -4.1, 2.7, { yaw: 0.4 }),
  // --- the road and the chain
  { model: 'concrete_road_barrier_02', x: 55.2, z: 62.6, yaw: 0.3, half: [0.9, 0.4, 0.3] }, { model: 'concrete_road_barrier_02', x: 65.6, z: 61.6, yaw: 0.1, half: [0.9, 0.4, 0.3] }, { model: 'Barrel_01', x: 66.4, z: 57.0, ...drum }, { model: 'wooden_military_crate', x: 64.2, z: 55.4, yaw: 0.4, ...crate }, { model: 'old_tyre', x: 54.2, z: 58.8, yaw: 0.6 }, { model: 'metal_jerrycan_green', x: 65.8, z: 55.6 }, { model: 'modified_thermos', x: 64.2, z: 55.4, y: 0.46 },
  // --- the lookout on the ridge
  { model: 'stone_fire_pit', x: -80.6, z: 12.4, y: 0.04 }, { model: 'dead_tree_trunk', x: -82.6, z: 13.6, yaw: 1.3, half: [1.5, 0.2, 0.2] }, { model: 'wooden_crate_02', x: -78.4, z: 9.8, yaw: 0.2, half: [0.26, 0.22, 0.58] }, { model: 'modified_thermos', x: -78.4, z: 9.8, y: 0.46 },
  // --- core shed: sixty years of rock in boxes, and two people who never stopped working
  put('core', 'steel_frame_shelves_01', -2.8, -2.6, { scale: 0.082 }), put('core', 'steel_frame_shelves_01', -1.0, -2.6, { scale: 0.082 }), put('core', 'wooden_crate_02', -2.6, -2.55, { y: 0.12, yaw: PI / 2, scale: 0.7 }), put('core', 'wooden_crate_02', -1.2, -2.55, { y: 0.86, yaw: PI / 2, scale: 0.7 }), put('core', 'metal_office_desk', 1.8, -1.9, desk), put('core', 'binder_notebook', 1.5, -1.8, { y: 0.68, yaw: 0.2, scale: 0.8 }), put('core', 'retro_multimeter', 2.2, -1.9, { y: 0.68, yaw: -0.3 }), put('core', 'vintage_flashlight', 2.5, -1.7, { y: 0.69, yaw: 1 }),
  put('core', 'wooden_stool_01', 1.8, -1.0), put('core', 'barrel_stove', 3.7, -0.4, { half: [0.3, 0.43, 0.3] }), put('core', 'old_bed_frame', -3.6, 0.2, bed), put('core', 'plastic_crate_02', 3.8, 1.6, { yaw: 0.3 }), put('core', 'modified_thermos', 1.2, -2.0, { y: 0.68 }),
  // --- bunk hut and mess: warm, full of socks
  ...[-4.2, -2.6, -1.0].flatMap((x): PropDef[] => [put('bunk', 'old_bed_frame', x, -1.8, bed)]), put('bunk', 'old_bed_frame', 1.0, -1.8, bed), put('bunk', 'barrel_stove', 3.2, -2.3, { half: [0.3, 0.43, 0.3] }), put('bunk', 'painted_wooden_bench', 4.4, -0.4, { ...bench, half: [0.24, 0.24, 0.58] as [number, number, number], yaw: 0 }), put('bunk', 'cardboard_box_01', 4.4, 1.9, { yaw: 0.3 }), put('bunk', 'painted_wooden_cabinet', -4.2, 2.4, { half: [0.6, 0.58, 0.28], yaw: PI, scale: 0.9 }),
  put('mess', 'barrel_stove', -2.9, -2.2, { half: [0.3, 0.43, 0.3] }), put('mess', 'brass_pot_01', -2.9, -2.2, { y: 0.86, scale: 1.3 }), put('mess', 'small_wooden_table_01', 0.6, -0.7, { scale: 1.8, half: [0.46, 0.27, 0.22] }), put('mess', 'metal_jug', 0.3, -0.7, { y: 0.97, scale: 0.8 }), put('mess', 'russian_food_cans_01', 0.9, -0.6, { y: 0.97 }), put('mess', 'painted_wooden_bench', 0.6, -1.8, bench), put('mess', 'painted_wooden_bench', 0.6, 0.5, bench), put('mess', 'plastic_crate_02', 3.2, -2.3, { yaw: 0.2 }), put('mess', 'plastic_crate_02', 3.2, -2.3, { y: 0.3, yaw: 0.4 }),
  // --- Suri's office
  put('office', 'metal_office_desk', 0.4, -1.4, desk), put('office', 'classic_laptop', 0.2, -1.4, { y: 0.68 }), put('office', 'binder_notebook', 0.9, -1.3, { y: 0.68, yaw: 0.3, scale: 0.8 }), put('office', 'painted_wooden_cabinet', -2.6, -2.4, { half: [0.6, 0.58, 0.28] }), put('office', 'worn_metal_rack', 3.1, -1.6, { half: [0.3, 0.9, 0.5], yaw: -PI / 2 }), put('office', 'cardboard_box_01', -2.9, 0.6, { yaw: 0.3 }), put('office', 'cardboard_box_01', -2.9, 0.6, { y: 0.33, yaw: 0.8 }), put('office', 'barrel_stove', 3.0, 1.4, { half: [0.3, 0.43, 0.3] }),
  // --- relay hut
  put('relay', 'metal_office_desk', -0.4, -1.7, desk), put('relay', 'vintage_radio_transceiver', -0.8, -1.8, { y: 0.68 }), put('relay', 'retro_multimeter', 0.2, -1.6, { y: 0.68, yaw: 0.3 }), put('relay', 'utility_box_01', 2.2, -2.0, { y: 0.02 }), put('relay', 'wooden_stool_01', -0.5, -0.7), put('relay', 'power_box_01', 1.4, -2.4, { y: 1.1 }),
  // --- the yard of the works
  { model: 'portable_generator', x: 52, z: -106, yaw: 0.1, scale: 1.9, half: [0.4, 0.3, 0.28] }, { model: 'metal_jerrycan_green', x: 50.4, z: -105, yaw: 0.6 }, { model: 'Barrel_01', x: 53.6, z: -105, ...drum }, { model: 'Barrel_01', x: 54.2, z: -105.6, ...drum }, { model: 'wooden_military_crate', x: 32.0, z: -98.4, yaw: 0.2, ...crate }, { model: 'wooden_military_crate', x: 32.1, z: -98.4, y: 0.46, yaw: 0.35 }, { model: 'concrete_road_barrier_02', x: 19.4, z: -99.6, yaw: 1.2, half: [0.9, 0.4, 0.3] },
  { model: 'hand_truck', x: 12.4, z: -79, yaw: 1.2 }, { model: 'tool_cart', x: 29.6, z: -115.6, yaw: 1.5, half: [0.4, 0.45, 0.25] }, { model: 'old_tyre', x: 46.2, z: -62.4 }, { model: 'Barrel_01', x: 30.6, z: -57.4, ...drum }, { model: 'Barrel_01', x: 0.6, z: -79.4, ...drum }, { model: 'wooden_crate_02', x: 12.6, z: -87.4, yaw: 0.4, half: [0.26, 0.22, 0.58] }, { model: 'concrete_road_barrier_02', x: 31.4, z: -41.2, yaw: 0.1, half: [0.9, 0.4, 0.3] },
  // --- inside the hill
  { model: 'hand_truck', x: 24.4, z: -124, yaw: 2 }, { model: 'metal_toolbox', x: 34.8, z: -129.4, yaw: 0.4 }, { model: 'plastic_crate_02', x: 30.2, z: -129.2, yaw: 0.2 }, { model: 'wooden_ladder', x: 24.0, z: -127.4, yaw: PI / 2, tilt: 0.2 },
  { model: 'metal_office_desk', x: -29.6, z: -121.4, yaw: PI / 2, ...desk }, { model: 'binder_notebook', x: -29.6, z: -121.0, y: 0.68, yaw: 1.7, scale: 0.8 }, { model: 'wooden_stool_01', x: -28.4, z: -121.4 }, { model: 'wooden_lantern_01', x: -29.7, z: -122.1, y: 0.68, scale: 0.6 },
];
