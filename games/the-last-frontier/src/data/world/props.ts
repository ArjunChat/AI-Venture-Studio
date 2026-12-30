/** Placement of imported CC0 GLB props. `half` is the collision box (metres, unscaled), centred on the base. */
export interface PropDef { model: string; x: number; z: number; yaw?: number; y?: number; scale?: number; half?: [number, number, number]; tilt?: number; /** The object it can be taken as: once that is gone, so is this. */ of?: string }

const BARREL: PropDef['half'] = [0.26, 0.44, 0.26];
const BARRIER: PropDef['half'] = [0.78, 0.55, 0.2];

export const PROPS: PropDef[] = [
  // Gate chicane
  { model: 'concrete_road_barrier_02', x: -3.4, z: 104, yaw: 0.1, half: BARRIER }, { model: 'concrete_road_barrier_02', x: -1.8, z: 103.8, yaw: 0.05, half: BARRIER },
  { model: 'concrete_road_barrier_02', x: 3.2, z: 110, yaw: -0.05, half: BARRIER }, { model: 'concrete_road_barrier_02', x: 4.9, z: 110.1, yaw: -0.1, half: BARRIER },
  // Motor pool and stores
  { model: 'covered_car', x: -31, z: 38, yaw: 0.15, half: [0.88, 0.7, 2.15] },
  { model: 'Barrel_01', x: -32.6, z: 47, half: BARREL }, { model: 'Barrel_01', x: -33.3, z: 47.3, yaw: 1, half: BARREL }, { model: 'Barrel_01', x: -32.9, z: 48, yaw: 2, half: BARREL },
  { model: 'metal_jerrycan_green', x: -31.6, z: 47.6, yaw: 0.6 }, { model: 'metal_jerrycan_green', x: -31.3, z: 48.1, yaw: 1.2 },
  { model: 'old_tyre', x: -27.6, z: 34, y: 0.09, tilt: Math.PI / 2, scale: 1.7 }, { model: 'old_tyre', x: -27.55, z: 34.05, y: 0.34, tilt: Math.PI / 2, scale: 1.7 },
  { model: 'portable_generator', x: -28.4, z: 57.4, yaw: 1.57, scale: 1.5, half: [0.4, 0.3, 0.28] },
  { model: 'Barrel_01', x: -28.4, z: 55.6, half: BARREL },
  { model: 'wooden_military_crate', x: -10.6, z: 72.2, yaw: 0.2, half: [0.62, 0.23, 0.26] }, { model: 'wooden_crate_02', x: -12.2, z: 72.6, yaw: 1.4, half: [0.26, 0.22, 0.58] },
  { model: 'old_military_crate', x: 14.6, z: 40, yaw: 1.5, half: [0.6, 0.15, 0.3] }, { model: 'wooden_military_crate', x: 13.8, z: 41.6, yaw: 1.7, half: [0.62, 0.23, 0.26] },
  { model: 'wooden_crate_02', x: 15.2, z: 66.6, yaw: 0.1, half: [0.26, 0.22, 0.58] }, { model: 'wooden_crate_02', x: 15.15, z: 66.6, y: 0.45, yaw: 0.3, half: [0.26, 0.22, 0.58] },
  { model: 'Barrel_01', x: 6.6, z: 92.4, half: BARREL }, { model: 'Barrel_01', x: 7.3, z: 92.2, yaw: 2, half: BARREL },
  { model: 'old_military_compressor', x: -26.4, z: 39.2, yaw: 2.2, half: [0.3, 0.6, 0.75] }, { model: 'tool_cart', x: -25.4, z: 36.6, yaw: 1.5, half: [0.6, 0.45, 0.35] }, { model: 'metal_toolbox', x: -13.0, z: 38.8, yaw: 0.7 },
  { model: 'hand_truck', x: 32.2, z: 51.2, yaw: -1.2, half: [0.28, 0.6, 0.25] }, { model: 'utility_box_01', x: -27.6, z: 59.4, yaw: -1.57, half: [0.26, 0.56, 0.22] }, { model: 'barrel_stove', x: -21, z: 75.6, half: [0.3, 0.43, 0.3] },
  { model: 'wooden_ladder', x: 31.6, z: 41.2, yaw: 0.4, half: [0.4, 0.6, 0.3] }, { model: 'plastic_crate_02', x: 32.6, z: 58.9, yaw: 0.2 }, { model: 'plastic_crate_02', x: 32.65, z: 58.9, y: 0.25, yaw: 0.35 }, { model: 'wooden_military_crate', x: 32.4, z: 44.4, yaw: 1.5, half: [0.62, 0.23, 0.26] },
  // Command block interior
  { model: 'metal_office_desk', x: -24.3, z: 59.3, yaw: 0, half: [1, 0.4, 0.47] }, { model: 'classic_laptop', x: -24.2, z: 59.3, y: 0.79, yaw: 0.1, scale: 0.75 },
  { model: 'metal_stool_01', x: -24.1, z: 60.4, scale: 0.75 }, { model: 'steel_frame_shelves_01', x: -24.9, z: 65.4, yaw: 0, scale: 0.1, half: [5.4, 10.7, 2.5] },
  { model: 'metal_stool_01', x: -21.6, z: 63.9, scale: 0.75 }, { model: 'metal_stool_01', x: -18.8, z: 63.9, yaw: 1, scale: 0.75 },
  // Relay station
  { model: 'metal_office_desk', x: 113.6, z: -108.6, yaw: 0, half: [1, 0.4, 0.47] }, { model: 'vintage_radio_transceiver', x: 113.4, z: -108.65, y: 0.79, scale: 1.25 },
  { model: 'metal_stool_01', x: 113.4, z: -107.5, scale: 0.75, tilt: Math.PI / 2, y: 0.18 }, { model: 'steel_frame_shelves_01', x: 108.6, z: -109.1, scale: 0.1, half: [5.4, 10.7, 2.5] },
  { model: 'portable_generator', x: 105.4, z: -112.8, scale: 1.7, yaw: 0.2, half: [0.4, 0.3, 0.28] }, { model: 'metal_jerrycan_green', x: 106.6, z: -112.7, yaw: 1 },
  { model: 'Barrel_01', x: 103.8, z: -112.4, half: BARREL }, { model: 'Barrel_01', x: 103.1, z: -112.9, half: BARREL },
  // Observation post
  { model: 'old_military_crate', x: 131.6, z: 24.6, yaw: 0.2, half: [0.6, 0.15, 0.3] }, { model: 'wooden_military_crate', x: 132.6, z: 21.4, yaw: 1.5, half: [0.62, 0.23, 0.26] },
  { model: 'vintage_binocular', x: 127.35, z: 21.5, y: 1.27, yaw: 1.4, scale: 1.4 },
  // Recon cache in the forest clearing
  { model: 'wooden_military_crate', x: -123.6, z: 57.2, yaw: 0.7, half: [0.62, 0.23, 0.26] }, { model: 'metal_jerrycan_green', x: -122.4, z: 58.4, yaw: 0.3, y: 0.1, tilt: Math.PI / 2 },
  { model: 'old_military_crate', x: -124.6, z: 54.8, yaw: 2.1, half: [0.6, 0.15, 0.3] },
  { model: 'tree_stump_01', x: -112.5, z: 41.5, yaw: 1, half: [0.5, 0.3, 0.5] }, { model: 'dead_tree_trunk', x: -108.4, z: 57.6, yaw: 0.8, half: [1.5, 0.2, 0.2] }, { model: 'tree_stump_01', x: -97.6, z: 31.4, yaw: 3, half: [0.5, 0.3, 0.5] }, { model: 'dead_tree_trunk', x: -88.6, z: 17.4, yaw: 2.6, half: [1.5, 0.2, 0.2] }, { model: 'dead_tree_trunk', x: 73.2, z: -26.4, yaw: 0.3, half: [1.5, 0.2, 0.2] },
  // Settlement
  { model: 'wooden_ladder', x: -70.6, z: -34.4, yaw: 2.4, half: [0.4, 0.6, 0.3] }, { model: 'metal_toolbox', x: -65.9, z: -35.9, yaw: 1 }, { model: 'plastic_crate_02', x: -53.2, z: -51.4, yaw: 0.9 }, { model: 'worn_metal_rack', x: 113.9, z: -103.1, yaw: Math.PI, half: [0.46, 0.95, 0.3] },
  { model: 'wooden_crate_02', x: -52.6, z: -52.3, yaw: 0.5, half: [0.26, 0.22, 0.58] }, { model: 'Barrel_01', x: -66.8, z: -35.4, half: BARREL }, { model: 'metal_stool_01', x: -47.2, z: -36.2, scale: 0.6 },
  // Uncharted junction, and the rack beside the practice range
  { model: 'portable_generator', x: 47.6, z: -34.6, yaw: 0.5, scale: 1.7, half: [0.4, 0.3, 0.28] }, { model: 'metal_jerrycan_green', x: 46.6, z: -35.3, yaw: 1 }, { model: 'metal_jerrycan_green', x: 46.4, z: -34.7, yaw: 1.9 },
  { model: 'Barrel_01', x: 49.6, z: -33.4, half: BARREL }, { model: 'Barrel_01', x: 50.2, z: -33.7, yaw: 1, half: BARREL }, { model: 'wooden_military_crate', x: 64.6, z: -48.2, yaw: 0.3, half: [0.62, 0.23, 0.26] }, { model: 'old_military_crate', x: 65.9, z: -48.9, yaw: 1.2, half: [0.6, 0.15, 0.3] },
  { model: 'wooden_crate_02', x: 62.9, z: -40.8, yaw: 0.2, half: [0.26, 0.22, 0.58] }, { model: 'wooden_crate_02', x: 62.9, z: -40.8, y: 0.45, yaw: 0.4, half: [0.26, 0.22, 0.58] }, { model: 'metal_toolbox', x: 56.7, z: -42.9, yaw: 0.8 }, { model: 'metal_stool_01', x: 61.4, z: -43.3, scale: 0.75 },
];
