import type { PropDef } from './props';

const PI = Math.PI;
/** Where the river runs: x for every z. It flows south. */
export const RIVER = (z: number) => 62 + 10 * Math.sin(z * 0.018);
/** Height of the town above the sea of this level, before anything is levelled. */
export const TERRACE = (z: number) => 42 - z * 0.035;
/** Height of the water, high and brown after four days of rain. */
export const WATER = (z: number) => TERRACE(z) - 4.5;

export interface House { x: number; z: number; yaw: number; /** Width along the front, and depth. */ W: number; D: number; up: number }
/** Houses with a room to walk into. Their front is their own +Z side. */
export const ROOMS = {
  school: { x: -38, z: 0, yaw: 0, W: 17, D: 6.8, up: 0.3 }, shop: { x: -9.8, z: -12, yaw: PI / 2, W: 6.6, D: 5.8, up: 0.3 }, clinic: { x: -10, z: -34, yaw: PI / 2, W: 8.4, D: 6.2, up: 0.3 }, block: { x: -10.2, z: 33, yaw: PI / 2, W: 8.6, D: 6.6, up: 0.3 },
  office: { x: 44, z: 114, yaw: 0, W: 7.8, D: 5.6, up: 0.3 }, cold: { x: 48, z: 134.5, yaw: -PI / 2, W: 5.6, D: 4.8, up: 0.3 },
} satisfies Record<string, House>;
export type RoomId = keyof typeof ROOMS;
/** A point given in the measure of a house: to its right and out of its front. */
export function on(id: RoomId, lx: number, lz: number) { const { x, z, yaw } = ROOMS[id], c = Math.cos(yaw), s = Math.sin(yaw); return { x: +(x + lx * c + lz * s).toFixed(3), z: +(z - lx * s + lz * c).toFixed(3) }; }
const side = (yaw: number) => Math.abs(Math.sin(yaw)) > 0.5;
/** Rooms whose floor lies above the ground. */
export const FLOORS = Object.values(ROOMS).map((r) => ({ x: r.x, z: r.z, hx: (side(r.yaw) ? r.D : r.W) / 2 - 0.3, hz: (side(r.yaw) ? r.W : r.D) / 2 - 0.3, up: r.up }));
/** Roofs that keep the rain off, the open sheds and awnings among them. */
export const ROOFS = [...Object.values(ROOMS).map((r) => ({ x: r.x, z: r.z, hx: (side(r.yaw) ? r.D : r.W) / 2 + 0.4, hz: (side(r.yaw) ? r.W : r.D) / 2 + 0.4, up: 3.4 })),
  { x: 6.6, z: 13.4, hx: 1.9, hz: 2.2, up: 2.5 }, { x: -10, z: -152, hx: 7, hz: 4.2, up: 4 }, { x: -118, z: -68, hx: 5, hz: 3, up: 3 }, { x: 25, z: 131, hx: 4.4, hz: 5.4, up: 3.4 }, { x: -38, z: 4.6, hx: 8.5, hz: 1.4, up: 2.9 }];

/** The works yard: its wall, the gate in the north, and the gap behind the coal. */
export const YARD = { x0: 17, x1: 55, z0: 104, z1: 145, gate: 29.5, gap: 138.5 };

const put = (id: RoomId, model: string, lx: number, lz: number, p: Partial<PropDef> = {}): PropDef => ({ model, ...on(id, lx, lz), ...p, yaw: (p.yaw ?? 0) + ROOMS[id].yaw });
export const PROPS_04: PropDef[] = [
  // --- school kitchen
  put('school', 'barrel_stove', -7.4, -2.4, { half: [0.3, 0.43, 0.3] }), put('school', 'brass_pot_01', -7.4, -2.4, { y: 0.86 }), put('school', 'metal_jug', -6.7, -2.75, { y: 0.02 }), put('school', 'painted_wooden_cabinet', -5.3, -2.75, { half: [0.6, 0.58, 0.28] }), put('school', 'pot_enamel_01', -5.1, -2.7, { y: 1.18 }), put('school', 'russian_food_cans_01', -5.7, -2.7, { y: 1.18 }),
  put('school', 'small_wooden_table_01', -5.9, 0.35, { scale: 1.6, half: [0.46, 0.27, 0.22] }), put('school', 'modified_thermos', -6.35, 0.3, { y: 0.85, yaw: 0.4 }), put('school', 'metal_jug', -5.5, 0.5, { y: 0.85, scale: 0.6 }), put('school', 'clipboard', -5.85, 0.3, { y: 0.86, yaw: 0.2 }), put('school', 'wooden_stool_01', -5.9, 1.25, { half: [0.18, 0.22, 0.18] }), put('school', 'wooden_stool_01', -7.1, 0.5),
  put('school', 'plastic_crate_02', -7.8, 1.6, { yaw: 0.2 }), put('school', 'cardboard_box_01', -7.8, 2.3, { yaw: 1.2 }), put('school', 'plastic_jerrycan', -4.3, -2.6),
  // the hall: benches pushed to the wall, and beds that were lent
  put('school', 'painted_wooden_bench', 1.2, -2.6, { half: [0.58, 0.24, 0.24] }), put('school', 'painted_wooden_bench', 3.0, -2.6, { half: [0.58, 0.24, 0.24] }), put('school', 'painted_wooden_bench', 4.8, -2.6, { half: [0.58, 0.24, 0.24] }), put('school', 'old_bed_frame', 7.4, -1.6, { half: [0.46, 0.3, 1] }), put('school', 'wooden_lantern_01', 2.1, -2.7, { y: 0.02, scale: 0.7 }),
  put('school', 'metal_office_desk', -1.6, -2.3, { scale: 0.85, half: [1, 0.4, 0.47] }), put('school', 'binder_notebook', -1.8, -2.2, { y: 0.68, yaw: 0.2, scale: 0.7 }), put('school', 'cardboard_box_01', 7.7, 1.8, { yaw: 0.4 }), put('school', 'cardboard_box_01', 7.6, 1.7, { y: 0.33, yaw: 0.7 }), put('school', 'hand_truck', 7.9, 0.6, { yaw: -1.2 }),
  // --- Karim Wani's shop
  put('shop', 'steel_frame_shelves_01', -2.2, -2.45, { scale: 0.082 }), put('shop', 'steel_frame_shelves_01', 0.1, -2.45, { scale: 0.082 }), put('shop', 'cardboard_box_01', -2.4, -2.4, { y: 0.86, scale: 0.7 }), put('shop', 'russian_food_cans_01', -1.8, -2.4, { y: 0.86 }), put('shop', 'russian_food_cans_01', 0.1, -2.4, { y: 0.86, yaw: 1 }), put('shop', 'plastic_crate_02', 0.3, -2.4, { y: 0.12 }), put('shop', 'metal_jug', -0.2, -2.4, { y: 1.55 }), put('shop', 'pot_enamel_01', -2.2, -2.4, { y: 1.55 }),
  put('shop', 'metal_office_desk', -0.6, -0.5, { scale: 0.85, half: [1, 0.4, 0.47], yaw: PI }), put('shop', 'binder_notebook', -0.9, -0.35, { y: 0.68, yaw: 0.1, scale: 0.8 }), put('shop', 'plastic_crate_02', 2.6, -1.9, { yaw: 0.1 }), put('shop', 'plastic_crate_02', 2.6, -1.9, { y: 0.3, yaw: 0.25 }), put('shop', 'wooden_crate_02', 2.5, 0.6, { half: [0.26, 0.22, 0.58] }), put('shop', 'wooden_stool_01', 0.6, 1.3), put('shop', 'plastic_jerrycan', -2.8, 0.9), put('shop', 'plastic_jerrycan', -2.8, 1.3, { yaw: 1 }),
  // --- clinic
  put('clinic', 'metal_office_desk', -2.6, -1.9, { scale: 0.85, half: [1, 0.4, 0.47] }), put('clinic', 'binder_notebook', -2.8, -1.8, { y: 0.68, scale: 0.7 }), put('clinic', 'medical_box', -2.0, -1.9, { y: 0.68, yaw: 0.2 }), put('clinic', 'wooden_stool_01', -2.6, -0.9), put('clinic', 'painted_wooden_bench', -3.6, 1.0, { yaw: PI / 2, half: [0.58, 0.24, 0.24] }), put('clinic', 'old_bed_frame', 3.3, -1.4, { half: [0.46, 0.3, 1] }), put('clinic', 'painted_wooden_cabinet', 1.3, -2.55, { half: [0.6, 0.58, 0.28], scale: 0.8 }), put('clinic', 'medical_box', 1.2, -2.5, { y: 0.93, yaw: 2.9 }), put('clinic', 'vintage_crutches_01', 3.9, 1.5, { yaw: 1 }),
  // --- block office
  put('block', 'metal_office_desk', -1.6, -1.8, { scale: 0.85, half: [1, 0.4, 0.47] }), put('block', 'binder_notebook', -1.9, -1.7, { y: 0.68, scale: 0.8, yaw: 0.15 }), put('block', 'clipboard', -1.2, -1.75, { y: 0.69, yaw: -0.2 }), put('block', 'painted_wooden_cabinet', 2.0, -2.75, { half: [0.6, 0.58, 0.28] }), put('block', 'steel_frame_shelves_01', 3.6, -1.2, { scale: 0.082, yaw: -PI / 2 }), put('block', 'cardboard_box_01', 3.6, -1.4, { y: 0.86, scale: 0.7 }), put('block', 'cardboard_box_01', 3.6, -0.9, { y: 0.12, scale: 0.8, yaw: 0.3 }), put('block', 'painted_wooden_bench', 2.3, 2.45, { yaw: PI, half: [0.58, 0.24, 0.24] }), put('block', 'wooden_stool_01', -1.6, -0.6),
  // --- streets
  { model: 'plastic_crate_02', x: -5.6, z: -9.6, yaw: 0.3 }, { model: 'plastic_crate_02', x: -5.6, z: -9.6, y: 0.3, yaw: 0.5 }, { model: 'hand_truck', x: -5.7, z: -15.2, yaw: 1.2 }, { model: 'covered_car', x: 6.4, z: -31, yaw: 0.05, half: [0.95, 0.7, 2.1] }, { model: 'wooden_ladder', x: 6.9, z: -4.2, yaw: 1.5, tilt: 0.2 }, { model: 'old_tyre', x: 6.1, z: 30.4 }, { model: 'old_tyre', x: 6.1, z: 30.4, y: 0.2, yaw: 0.7 },
  { model: 'painted_wooden_bench', x: 5.4, z: 12.1, yaw: -PI / 2, half: [0.58, 0.24, 0.24] }, { model: 'painted_wooden_bench', x: 5.4, z: 15.0, yaw: -PI / 2, half: [0.58, 0.24, 0.24] }, { model: 'barrel_stove', x: 7.6, z: 12.2, half: [0.3, 0.43, 0.3] }, { model: 'brass_pot_01', x: 7.6, z: 12.2, y: 0.86, scale: 0.9 }, { model: 'small_wooden_table_01', x: 7.6, z: 13.8, yaw: PI / 2, scale: 1.3, half: [0.46, 0.27, 0.22] }, { model: 'modified_thermos', x: 7.6, z: 14.1, y: 0.7 }, { model: 'metal_jug', x: 7.6, z: 13.6, y: 0.7, scale: 0.7 },
  { model: 'Barrel_01', x: -5.4, z: 37.2, half: [0.3, 0.45, 0.3] }, { model: 'Barrel_01', x: 6.3, z: -18.6, half: [0.3, 0.45, 0.3] }, { model: 'dead_tree_trunk', x: 30.2, z: 6.4, yaw: 1.4, half: [1.5, 0.2, 0.2] },
  // --- school yard
  { model: 'painted_wooden_bench', x: -44.6, z: 13.4, yaw: 0.2, half: [0.58, 0.24, 0.24] }, { model: 'painted_wooden_bench', x: -42.4, z: 13.8, yaw: -0.1, half: [0.58, 0.24, 0.24] }, { model: 'stone_fire_pit', x: -43.6, z: 16.4, y: 0.03 }, { model: 'brass_pot_01', x: -43.6, z: 16.4, y: 0.3, scale: 1.5 }, { model: 'cardboard_box_01', x: -47.6, z: 9.2, yaw: 0.3 }, { model: 'cardboard_box_01', x: -47.1, z: 9.8, yaw: 1.3 }, { model: 'wooden_crate_02', x: -48.6, z: 14.6, yaw: 0.2, half: [0.26, 0.22, 0.58] }, { model: 'plastic_jerrycan', x: -45.4, z: 17.4 },
  // --- bus stand
  { model: 'old_military_crate', x: 19.8, z: 60.4, yaw: 0.2, half: [0.6, 0.15, 0.3] }, { model: 'wooden_military_crate', x: 20.0, z: 61.8, yaw: 1.4, half: [0.62, 0.23, 0.26] }, { model: 'metal_jerrycan_green', x: 18.9, z: 61.4 }, { model: 'metal_jerrycan_green', x: 18.6, z: 61.7, yaw: 1 }, { model: 'concrete_road_barrier_02', x: 13.6, z: 73.8, yaw: 0.3, half: [0.9, 0.4, 0.3] },
  // --- the yard at the river
  put('office', 'metal_office_desk', -1.9, -1.6, { scale: 0.85, half: [1, 0.4, 0.47] }), put('office', 'binder_notebook', -2.2, -1.5, { y: 0.68, scale: 0.8, yaw: 0.2 }), put('office', 'classic_laptop', -1.4, -1.65, { y: 0.68, yaw: -0.1 }), put('office', 'painted_wooden_cabinet', 0.7, -2.3, { half: [0.6, 0.58, 0.28] }), put('office', 'worn_metal_rack', 3.2, -1.7, { half: [0.5, 0.9, 0.3] }), put('office', 'cardboard_box_01', 1.9, 1.3, { yaw: 0.4 }), put('office', 'cardboard_box_01', 1.9, 1.3, { y: 0.33, yaw: 0.9 }), put('office', 'cardboard_box_01', 2.6, 1.6, { yaw: 1.4 }), put('office', 'wooden_stool_01', -1.9, -0.5),
  put('cold', 'plastic_crate_02', -2.1, -1.6), put('cold', 'plastic_crate_02', -2.1, -1.6, { y: 0.3, yaw: 0.2 }), put('cold', 'plastic_crate_02', -1.4, -1.7, { yaw: 0.4 }), put('cold', 'wooden_crate_02', 2.0, -0.4, { half: [0.26, 0.22, 0.58] }), put('cold', 'wooden_lantern_01', 2.0, -0.6, { y: 0.45, scale: 0.6 }),
  { model: 'portable_generator', x: 21.6, z: 141.6, yaw: 0.6, scale: 1.5, half: [0.4, 0.3, 0.28] }, { model: 'metal_jerrycan_green', x: 20.4, z: 142.2, yaw: 1 }, { model: 'Barrel_01', x: 38.2, z: 118.4, half: [0.3, 0.45, 0.3] }, { model: 'Barrel_01', x: 38.9, z: 118.8, half: [0.3, 0.45, 0.3] }, { model: 'wooden_military_crate', x: 23.4, z: 128.2, yaw: 0.1, half: [0.62, 0.23, 0.26] }, { model: 'wooden_military_crate', x: 23.4, z: 128.2, y: 0.46, yaw: 0.2 }, { model: 'wooden_military_crate', x: 24.9, z: 128.4, yaw: 0.05, half: [0.62, 0.23, 0.26] }, { model: 'wooden_military_crate', x: 26.4, z: 134.0, yaw: 1.5, half: [0.62, 0.23, 0.26] },
  { model: 'hand_truck', x: 34.4, z: 123.4, yaw: 0.6 }, { model: 'old_tyre', x: 53.2, z: 126.2 }, { model: 'old_tyre', x: 53.0, z: 126.6, y: 0.2, yaw: 1 }, { model: 'tool_cart', x: 28.2, z: 130.2, yaw: 0.2, half: [0.4, 0.45, 0.25] }, { model: 'concrete_road_barrier_02', x: 35.6, z: 107.6, yaw: 0.2, half: [0.9, 0.4, 0.3] }, { model: 'concrete_road_barrier_02', x: 40.4, z: 127.6, yaw: 1.4, half: [0.9, 0.4, 0.3] },
  // --- the sawmill in the north, where the forty-one wait
  { model: 'dead_tree_trunk', x: -18.4, z: -145.6, yaw: 0.2, half: [1.5, 0.2, 0.2] }, { model: 'stone_fire_pit', x: -8.4, z: -144.0, y: 0.03 }, { model: 'wooden_crate_02', x: -14.6, z: -153.6, yaw: 0.2, half: [0.26, 0.22, 0.58] }, { model: 'cardboard_box_01', x: -13.6, z: -154.0, yaw: 0.5 }, { model: 'painted_wooden_bench', x: -9.4, z: -154.4, yaw: 0, half: [0.58, 0.24, 0.24] }, { model: 'wooden_lantern_01', x: -9.4, z: -154.4, y: 0.48, scale: 0.7 }, { model: 'plastic_jerrycan', x: -5.4, z: -154.2 },
  // --- the threshing floors
  { model: 'painted_wooden_bench', x: -119.6, z: -69.6, yaw: 0, half: [0.58, 0.24, 0.24] }, { model: 'wooden_lantern_01', x: -118.0, z: -69.4, y: 0.02, scale: 0.7 }, { model: 'stone_fire_pit', x: -108.6, z: -60.4, y: 0.03 },
  // --- the cut
  { model: 'concrete_road_barrier_02', x: 22.6, z: -112.4, yaw: 0.2, half: [0.9, 0.4, 0.3] }, { model: 'Barrel_01', x: 29.6, z: -100.6, half: [0.3, 0.45, 0.3] },
];
