import type { PropDef } from './props';

/** Where the stream runs: z for every x. */
export const STREAM = (x: number) => -18 - 0.16 * x + 10 * Math.sin(x * 0.03);

const PI = Math.PI;
/** Rooms whose floor lies above the ground. */
export const FLOORS = [{ x: -22, z: -104, hx: 4.4, hz: 3.2, up: 0.3 }, { x: 105, z: 6, hx: 2.6, hz: 2.2, up: 0.24 }];

export const PROPS_02: PropDef[] = [
  // Road head
  { model: 'old_military_crate', x: -53.4, z: 163.6, yaw: 0.2, half: [0.6, 0.15, 0.3] }, { model: 'wooden_military_crate', x: -53.1, z: 165.4, yaw: 1.3, half: [0.62, 0.23, 0.26] }, { model: 'metal_jerrycan_green', x: -54.6, z: 164.6, yaw: 0.9 }, { model: 'metal_jerrycan_green', x: -54.2, z: 164.9, yaw: 1.4 },
  { model: 'wooden_lantern_01', x: -53.4, z: 163.6, y: 0.3, yaw: 0.5, scale: 0.7 }, { model: 'dead_tree_trunk', x: -48.6, z: 171.6, yaw: 0.4, half: [1.5, 0.2, 0.2] }, { model: 'tree_stump_01', x: -73.2, z: 158.4, yaw: 1, half: [0.5, 0.3, 0.5] },
  // Kestrel's camp
  { model: 'stone_fire_pit', x: -40.4, z: 44.6, y: 0.06, yaw: 0.4 }, { model: 'pot_enamel_01', x: -39.3, z: 44.0, yaw: 0.8, tilt: 1.45, y: 0.1, scale: 1.2 }, { model: 'modified_thermos', x: -41.6, z: 43.4, yaw: 1.1, tilt: PI / 2, y: 0.05 },
  { model: 'small_wooden_table_01', x: -46.4, z: 41.2, yaw: 0.35, half: [0.46, 0.27, 0.22] }, { model: 'vintage_radio_transceiver', x: -46.4, z: 41.2, y: 0.53, yaw: 0.45, scale: 1.05, of: 'camp_radio' }, { model: 'retro_multimeter', x: -45.9, z: 41.45, y: 0.53, yaw: 1.2 },
  { model: 'power_box_01', x: -47.6, z: 40.7, y: 0.25, yaw: 0.3 }, { model: 'ammo_box', x: -33.6, z: 42.6, yaw: 0.4 }, { model: 'ammo_box', x: -33.3, z: 42.9, yaw: 1.5 }, { model: 'wooden_military_crate', x: -32.6, z: 44.2, yaw: 1.2, half: [0.62, 0.23, 0.26] }, { model: 'old_military_crate', x: -31.4, z: 47.2, yaw: 0.2, half: [0.6, 0.15, 0.3] },
  { model: 'cardboard_box_01', x: -32.6, z: 45.6, yaw: 0.6 }, { model: 'cardboard_box_01', x: -32.5, z: 45.5, y: 0.33, yaw: 0.9, tilt: 0.06 }, { model: 'russian_food_cans_01', x: -39.6, z: 43.1, yaw: 0.2 }, { model: 'russian_food_cans_01', x: -39.8, z: 42.7, yaw: 1.9, tilt: PI / 2, y: 0.03 }, { model: 'russian_food_cans_01', x: -31.9, z: 45.1, yaw: 2 },
  { model: 'plastic_jerrycan', x: -36.4, z: 40.3, yaw: 0.4 }, { model: 'plastic_jerrycan', x: -36.0, z: 40.6, yaw: 1.7, tilt: PI / 2, y: 0.13 }, { model: 'metal_stool_01', x: -45.3, z: 42.3, scale: 0.7, tilt: PI / 2, y: 0.17 }, { model: 'vintage_flashlight', x: -44.2, z: 50.1, yaw: 0.9, y: 0.02 }, { model: 'picke_dirty_01', x: -29.9, z: 41.3, yaw: 0.6, tilt: 1.35, y: 0.1 },
  { model: 'portable_generator', x: -28.6, z: 50.6, yaw: 0.7, scale: 1.5, half: [0.4, 0.3, 0.28] }, { model: 'metal_jerrycan_green', x: -29.8, z: 51.2, yaw: 1.7, tilt: PI / 2, y: 0.1 },
  // Relay hut
  { model: 'small_wooden_table_01', x: 105.7, z: 4.4, y: 0, yaw: 0, scale: 1.35, half: [0.46, 0.27, 0.22] }, { model: 'portable_cassette_player', x: 105.4, z: 4.4, y: 0.79, yaw: 0.2, scale: 1.5 }, { model: 'binder_notebook', x: 106.05, z: 4.45, y: 0.72, yaw: 0.25, scale: 0.8 }, { model: 'wooden_stool_01', x: 105.4, z: 5.5, yaw: 0.4, half: [0.2, 0.22, 0.2] },
  { model: 'utility_box_01', x: 103.3, z: 7.5, yaw: Math.PI, half: [0.26, 0.56, 0.22] }, { model: 'wooden_lantern_01', x: 104.6, z: 6.6, y: 1.75, scale: 0.6 }, { model: 'modified_thermos', x: 106.4, z: 4.3, y: 0.72, yaw: 2 }, { model: 'power_box_01', x: 101.9, z: 7.6, y: 0.95, yaw: -PI / 2 },
  { model: 'plastic_jerrycan', x: 108.3, z: 4.2, yaw: 0.7 }, { model: 'wooden_crate_02', x: 108.9, z: 6.1, yaw: 0.1, half: [0.26, 0.22, 0.58] },
  // Health post: the front room
  { model: 'metal_office_desk', x: -25.3, z: -106.2, yaw: 0, scale: 0.85, half: [1, 0.4, 0.47] }, { model: 'medical_box', x: -24.8, z: -106.3, y: 0.68, yaw: 0.2 }, { model: 'binder_notebook', x: -25.7, z: -106.1, y: 0.68, yaw: -0.2, scale: 0.7 }, { model: 'wooden_stool_01', x: -25.0, z: -105.2, yaw: 0.9, half: [0.2, 0.22, 0.2] },
  { model: 'barrel_stove', x: -24.8, z: -101.5, yaw: PI, half: [0.3, 0.43, 0.3] }, { model: 'brass_pot_01', x: -24.8, z: -101.5, y: 0.86, scale: 0.8 }, { model: 'painted_wooden_bench', x: -22.1, z: -106.5, yaw: 0, half: [0.58, 0.24, 0.24] }, { model: 'steel_frame_shelves_01', x: -26.0, z: -103.9, yaw: PI / 2, scale: 0.082, half: [5.4, 10.7, 2.5] },
  { model: 'medical_box', x: -26.0, z: -104.1, y: 0.86, yaw: 1.5, scale: 0.8 }, { model: 'cardboard_box_01', x: -26.0, z: -103.6, y: 0.86, yaw: 1.4, scale: 0.7 }, { model: 'plastic_crate_02', x: -26.0, z: -103.8, y: 0.12, yaw: 1.6 },
  // and the ward
  { model: 'old_bed_frame', x: -18.9, z: -105.2, yaw: 0, half: [0.46, 0.3, 1] }, { model: 'painted_wooden_cabinet', x: -20.4, z: -106.5, yaw: 0, scale: 0.7, half: [0.6, 0.58, 0.28] }, { model: 'wooden_lantern_01', x: -20.5, z: -106.4, y: 0.82, scale: 0.6 }, { model: 'metal_jug', x: -20.2, z: -106.3, y: 0.82, yaw: 0.8, scale: 0.8 }, { model: 'vintage_crutches_01', x: -18.3, z: -102.3, y: 0, yaw: -2.2, scale: 0.85 }, { model: 'wooden_stool_01', x: -20.3, z: -104.5, yaw: 0.3, half: [0.2, 0.22, 0.2] },
  // Yards
  { model: 'portable_generator', x: -9.4, z: -107.5, yaw: 0.4, scale: 1.5, half: [0.4, 0.3, 0.28] }, { model: 'metal_jerrycan_green', x: -8.4, z: -108.1, yaw: 0.8 }, { model: 'stone_fire_pit', x: -31.6, z: -92.4, y: 0.05, scale: 1.1 }, { model: 'dead_tree_trunk', x: -33.4, z: -91.2, yaw: 2.2, scale: 0.8, half: [1.5, 0.2, 0.2] }, { model: 'wooden_stool_01', x: -30.2, z: -91.2, yaw: 1.1 },
  { model: 'wooden_ladder', x: -49.4, z: -101.2, yaw: 2.2, half: [0.4, 0.6, 0.3] }, { model: 'metal_jug', x: -38.8, z: -99.8, yaw: 0.6 }, { model: 'Barrel_01', x: -14.8, z: -104.4, half: [0.26, 0.44, 0.26] }, { model: 'hand_truck', x: -14.2, z: -100.4, yaw: -1.1, half: [0.28, 0.6, 0.25] }, { model: 'plastic_jerrycan', x: -27.9, z: -101.0, yaw: 0.5 }, { model: 'plastic_jerrycan', x: -27.6, z: -101.4, yaw: 1.8 },
  // Lookout
  { model: 'modified_thermos', x: -121.6, z: -56.2, yaw: 0.4 }, { model: 'russian_food_cans_01', x: -121.3, z: -55.9, yaw: 1 }, { model: 'vintage_binocular', x: -117.1, z: -57.4, y: 0.86, yaw: -1.2, scale: 1.3 },
  // Old works shed
  { model: 'wooden_crate_02', x: 60.2, z: -121.2, yaw: 0.1, half: [0.26, 0.22, 0.58] }, { model: 'wooden_crate_02', x: 60.2, z: -121.2, y: 0.45, yaw: 0.25, half: [0.26, 0.22, 0.58] }, { model: 'wooden_military_crate', x: 61.8, z: -121.4, yaw: 0.1, half: [0.62, 0.23, 0.26] }, { model: 'Barrel_01', x: 64.8, z: -121.0, half: [0.26, 0.44, 0.26] }, { model: 'Barrel_01', x: 65.4, z: -120.6, yaw: 1, half: [0.26, 0.44, 0.26] }, { model: 'hand_truck', x: 58.9, z: -118.8, yaw: 1.4, half: [0.28, 0.6, 0.25] },
  { model: 'small_wooden_table_01', x: 63.3, z: -119.6, yaw: 0.2, half: [0.46, 0.27, 0.22] }, { model: 'clipboard', x: 63.2, z: -119.6, y: 0.53, yaw: 0.4 }, { model: 'picke_dirty_01', x: 58.6, z: -121.5, yaw: 1.5, y: 0.36, tilt: 0.2 }, { model: 'old_tyre', x: 67.0, z: -118.4, tilt: PI / 2, y: 0.09, scale: 1.7 }, { model: 'metal_toolbox', x: 64.6, z: -118.4, yaw: 0.6 },
  // Searchers' halt above the eastern ford
  { model: 'wooden_military_crate', x: 36.4, z: -35.4, yaw: 0.5, half: [0.62, 0.23, 0.26] }, { model: 'clipboard', x: 36.4, z: -35.4, y: 0.46, yaw: 0.9 }, { model: 'wooden_lantern_01', x: 35.9, z: -35.7, y: 0.46, scale: 0.7 }, { model: 'plastic_jerrycan', x: 37.6, z: -36.2, yaw: 0.8 }, { model: 'cardboard_box_01', x: 34.9, z: -36.6, yaw: 0.3 },
];
