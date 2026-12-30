import type { Chamber } from '../../game/world/underground';
import type { PropDef } from './props';

const PI = Math.PI, planks = (id: string, label: string, open = false) => ({ id, label, open, mat: 'planks' as const }), steel = (id: string, label: string, open = false) => ({ id, label, open, mat: 'steel' as const });
/** Height of the upper floor above the sea of this map, and how far the lower floor lies below it. */
export const FLOOR = 50, DOWN = 2.4;
/** Station Dhruva, room by room. North is towards the lake. */
export const ROOMS: Chamber[] = [
  { id: 'spine', x0: -1.6, x1: 1.6, z0: -58, z1: -0.6, h: 2.9, open: ['n'], gaps: [{ side: 's', at: 0, w: 1.7, h: 2.3, leaf: steel('station', 'Steel Door') }, { side: 'e', at: -25, w: 1.2 }, { side: 'w', at: -25.5, w: 1.2 }, { side: 'w', at: -37, w: 1.2 }, { side: 'w', at: -47, w: 1.2 }, { side: 'e', at: -53.5, w: 1.3 }, { side: 'w', at: -55, w: 2.8, h: 2.55 }] },
  { id: 'listening', x0: 1.9, x1: 13, z0: -30, z1: -20, h: 2.9, wall: 'plaster', gaps: [{ side: 'w', at: -25, w: 1.2, leaf: { ...planks('listening', 'Listening Room'), swing: 2.75 } }] },
  { id: 'bunks', x0: -15, x1: -1.9, z0: -31, z1: -20, h: 2.9, gaps: [{ side: 'e', at: -25.5, w: 1.2, leaf: { ...planks('bunks', 'Bunk Room', true), swing: 2.75 } }] },
  { id: 'typing', x0: -11, x1: -1.9, z0: -41, z1: -33, h: 2.9, wall: 'plaster', gaps: [{ side: 'e', at: -37, w: 1.2, leaf: { ...planks('typing', 'Orderly Room'), swing: 2.75 } }] },
  { id: 'infirmary', x0: -11, x1: -1.9, z0: -51, z1: -43, h: 2.9, gaps: [{ side: 'e', at: -47, w: 1.2, leaf: { ...planks('infirmary', 'Sick Room'), swing: 2.75 } }] },
  { id: 'machines', x0: 1.9, x1: 11, z0: -58, z1: -49, h: 3.4, wall: 'concrete', gaps: [{ side: 'w', at: -53.5, w: 1.3, leaf: { ...steel('machines', 'Machine Room'), swing: 2.75 } }] },
  { id: 'passage', x0: -15.7, x1: -1.9, z0: -56.4, z1: -53.6, h: 2.6, open: ['e'], gaps: [{ side: 'w', at: -55, w: 1.8 }] },
  { id: 'gauge', x0: -25, x1: -16, z0: -58, z1: -48, h: 3.2, gaps: [{ side: 'e', at: -55, w: 1.8 }, { side: 'n', at: -21, w: 1.8 }] },
  { id: 'ramp', x0: -1.6, x1: 1.6, z0: -68, z1: -58, h: 5.3, ramp: true, dado: null, wall: 'concrete', open: ['s'], gaps: [{ side: 'n', at: 0, w: 2.6, h: 2.6 }] },
  { id: 'lower', x0: -2, x1: 2, z0: -86, z1: -68.3, h: 3, wall: 'concrete', open: ['s'], gaps: [{ side: 'e', at: -73, w: 1.5 }, { side: 'n', at: 0, w: 2.1, h: 2.3 }] },
  { id: 'archive', x0: 2.3, x1: 14, z0: -80, z1: -70, h: 2.9, wall: 'concrete', gaps: [{ side: 'w', at: -73, w: 1.5, leaf: { ...steel('archive', 'Drawing Office', true), swing: 2.75 } }] },
  { id: 'wet', x0: -4, x1: 4, z0: -94, z1: -86.3, h: 3.2, wall: 'concrete', dado: null, floor: 'concrete', gaps: [{ side: 's', at: 0, w: 2.1, h: 2.3, leaf: { ...steel('door_four', 'Door Four', true), swing: 2.8 } }, { side: 'e', at: -90, w: 1.4 }, { side: 'w', at: -90, w: 2 }, { side: 'n', at: 0, w: 2.2, h: 2.2 }] },
  { id: 'shaft', x0: 4.3, x1: 8, z0: -92, z1: -88, h: 6.5, rough: true, dado: null, wall: 'concrete', floor: 'concrete', gaps: [{ side: 'w', at: -90, w: 1.4 }] },
  { id: 'west', x0: -19.3, x1: -4.3, z0: -91.4, z1: -88.6, h: 2.6, rough: true, dado: null, wall: 'stone', floor: 'concrete', open: ['w'], gaps: [{ side: 'e', at: -90, w: 2 }] },
  { id: 'corner', x0: -22.4, x1: -19.6, z0: -91.4, z1: -68, h: 2.6, rough: true, dado: null, wall: 'stone', floor: 'concrete', open: ['s'], gaps: [{ side: 'e', at: -90, w: 2.8, h: 2.6 }] },
  { id: 'gramp', x0: -22.4, x1: -19.6, z0: -68, z1: -58, h: 5, ramp: true, dado: null, wall: 'concrete', open: ['n'], gaps: [{ side: 's', at: -21, w: 1.8, y: 2.4, h: 2.2 }] },
  { id: 'north', x0: -1.5, x1: 1.5, z0: -101, z1: -94.3, h: 2.6, rough: true, dado: null, wall: 'stone', floor: 'concrete', gaps: [{ side: 's', at: 0, w: 2.2, h: 2.2 }] },
];
/** Where a lamp still burns. The third number is the height above the floor there. */
const WARM = 0xffd9a8, COLD = 0xd4e2da, OIL = 0xffbd78;
const lamp = (x: number, z: number, up = 2.5, color = WARM, power = 9, reach = 11, of?: string) => ({ at: [x, up, z] as [number, number, number], color, power, reach, of });
export const LAMPS_03 = [
  lamp(0, -7), lamp(0, -19), lamp(0, -33), lamp(0, -45), lamp(0, -56.5), lamp(9.6, -25, 2.35, WARM, 17), lamp(4.4, -22, 2.4, WARM, 9), lamp(-7.6, -24.4, 2.3, OIL, 16), lamp(-12.4, -28.2, 2.2, OIL, 11), lamp(-8.4, -37, 2.35, WARM, 12), lamp(-8.6, -47.6, 2.3, OIL, 11), lamp(6.4, -53.6, 2.8, COLD, 11), lamp(-10, -55, 2.2, WARM, 6),
  lamp(-22.4, -52, 2.5, WARM, 13), lamp(-18, -55, 2.6, COLD, 7), lamp(0, -72, 2.6, COLD, 8), lamp(0, -83.6, 2.6, COLD, 10), lamp(7.2, -75.4, 2.35, WARM, 14), lamp(11.6, -78, 2.35, WARM, 7, 9), lamp(-2.6, -88.2, 2.7, COLD, 9, 10, 'lamp_wet'), lamp(-20.9, -86, 1.6, OIL, 5, 8), lamp(6.6, -90, 5.6, 0xb8cce0, 5, 8),
];

/** Everything below the ramps can flood. The two sides of Door Four are two waters. */
export const LOW_DRY = [{ x0: -2.2, z0: -86.1, x1: 2.2, z1: -58 }, { x0: 2.2, z0: -80.2, x1: 14.2, z1: -69.8 }], LOW_WET = [{ x0: -4.2, z0: -101, x1: 8.2, z1: -86.1 }, { x0: -22.6, z0: -91.7, x1: -4.2, z1: -88.3 }, { x0: -22.6, z0: -88.3, x1: -19.4, z1: -58 }];
/** Wet and bare on purpose: nobody has looked after these since the door was repaired. */
export const CHEST = { x: 8.4, z: -71.2 } as const;

export const PROPS_03: PropDef[] = [
  // The cold fire
  { model: 'stone_fire_pit', x: -2, z: 100, y: 0.05 }, { model: 'dead_tree_trunk', x: -4.6, z: 98.4, yaw: 0.9, half: [1.5, 0.2, 0.2] }, { model: 'wooden_military_crate', x: 1.4, z: 102.4, yaw: 0.3, half: [0.62, 0.23, 0.26] }, { model: 'modified_thermos', x: 1.2, z: 102.4, y: 0.46, yaw: 1 }, { model: 'old_military_crate', x: 2.9, z: 101, yaw: 1.4, half: [0.6, 0.15, 0.3] }, { model: 'wooden_lantern_01', x: 1.7, z: 102.5, y: 0.46, scale: 0.7 },
  // The cutting in front of the door
  { model: 'Barrel_01', x: -5.2, z: 1.6, half: [0.26, 0.44, 0.26] }, { model: 'Barrel_01', x: -4.6, z: 2.1, half: [0.26, 0.44, 0.26] }, { model: 'hand_truck', x: 4.8, z: 1.2, yaw: 2.4, half: [0.28, 0.6, 0.25] }, { model: 'old_tyre', x: 5.8, z: 3.4, yaw: 0.4 }, { model: 'plastic_jerrycan', x: 3.9, z: 0.9, yaw: 0.6 }, { model: 'metal_jerrycan_green', x: 3.6, z: 1.4, yaw: 1.9 },
  // Listening room
  { model: 'metal_office_desk', x: 11.6, z: -25, yaw: -PI / 2, scale: 0.95, half: [1, 0.4, 0.47] }, { model: 'vintage_radio_transceiver', x: 11.8, z: -25.7, y: 0.76, yaw: -PI / 2, scale: 1.1 }, { model: 'portable_cassette_player', x: 11.7, z: -24.4, y: 0.76, yaw: -1.4, scale: 1.4 }, { model: 'wooden_stool_01', x: 10.4, z: -25, yaw: 0.4, half: [0.2, 0.22, 0.2] }, { model: 'small_wooden_table_01', x: 4.2, z: -20.8, yaw: 0, scale: 1.35, half: [0.46, 0.27, 0.22] }, { model: 'utility_box_01', x: 4.2, z: -20.45, y: 0.72, yaw: PI, scale: 0.6 },
  { model: 'steel_frame_shelves_01', x: 7.4, z: -29.6, yaw: 0, scale: 0.082, half: [5.4, 10.7, 2.5] }, { model: 'power_box_01', x: 12.8, z: -27.6, y: 1.2, yaw: -PI / 2 }, { model: 'metal_toolbox', x: 7.2, z: -29.6, y: 0.86, yaw: 0.2, scale: 0.9 }, { model: 'retro_multimeter', x: 7.7, z: -29.5, y: 0.86, yaw: 0.5 },
  { model: 'wooden_stool_01', x: 7.4, z: -26, yaw: 0.4, half: [0.2, 0.22, 0.2] }, { model: 'wooden_stool_01', x: 5.4, z: -24.6, yaw: 1.4, half: [0.2, 0.22, 0.2] }, { model: 'wooden_crate_02', x: 3, z: -29.2, yaw: 0.2, scale: 0.8, half: [0.4, 0.3, 0.4] }, { model: 'cardboard_box_01', x: 3.1, z: -28.3, yaw: 0.7 },
  // Bunk room
  ...[-13.9, -12.1, -10.3, -8.5].flatMap((x, i): PropDef[] => [{ model: 'old_bed_frame', x, z: -29.7, yaw: 0, half: [0.46, 0.3, 1] }, { model: 'wooden_military_crate', x: x + 0.05, z: -27.9, yaw: 0.05 * i, half: [0.62, 0.23, 0.26], scale: 0.8 }]), { model: 'barrel_stove', x: -3, z: -30.2, yaw: 0, half: [0.3, 0.43, 0.3] }, { model: 'brass_pot_01', x: -3, z: -30.2, y: 0.86, scale: 0.8 }, { model: 'painted_wooden_bench', x: -8.6, z: -22.1, yaw: 0, half: [0.58, 0.24, 0.24] }, { model: 'small_wooden_table_01', x: -8.6, z: -23.2, yaw: 0, scale: 1.4, half: [0.46, 0.27, 0.22] }, { model: 'metal_jug', x: -8.3, z: -23.2, y: 0.77, yaw: 1, scale: 0.8 }, { model: 'modified_thermos', x: -8.9, z: -23.1, y: 0.77 }, { model: 'painted_wooden_cabinet', x: -3.4, z: -20.5, yaw: PI, scale: 0.9, half: [0.6, 0.58, 0.28] }, { model: 'vintage_flashlight', x: -14.1, z: -28, y: 0.4, yaw: 0.7 },
  // Orderly room
  { model: 'metal_office_desk', x: -9.6, z: -37, yaw: PI / 2, scale: 0.95, half: [1, 0.4, 0.47] }, { model: 'metal_stool_01', x: -8.5, z: -37.1, scale: 0.7, half: [0.2, 0.3, 0.2] }, { model: 'steel_frame_shelves_01', x: -6.6, z: -40.6, yaw: 0, scale: 0.082, half: [5.4, 10.7, 2.5] }, { model: 'binder_notebook', x: -9.7, z: -36.2, y: 0.76, yaw: 1.4, scale: 0.8 }, { model: 'cardboard_box_01', x: -6.9, z: -40.6, y: 0.86, yaw: 0.1, scale: 0.7 }, { model: 'cardboard_box_01', x: -6.2, z: -40.6, y: 0.12, yaw: 0.2, scale: 0.7 }, { model: 'painted_wooden_cabinet', x: -3.6, z: -33.5, yaw: PI, scale: 0.9, half: [0.6, 0.58, 0.28] },
  // Sick room
  { model: 'old_bed_frame', x: -9.6, z: -49.4, yaw: 0, half: [0.46, 0.3, 1] }, { model: 'medical_box', x: -8.4, z: -50.4, y: 0, yaw: 0.3 }, { model: 'wooden_stool_01', x: -8.2, z: -48.8, yaw: 0.8, half: [0.2, 0.22, 0.2] }, { model: 'vintage_crutches_01', x: -10.7, z: -46.7, yaw: -2.2, scale: 0.85 }, { model: 'small_wooden_table_01', x: -4.4, z: -43.5, yaw: 0, scale: 1.35, half: [0.46, 0.27, 0.22] }, { model: 'pot_enamel_01', x: -4.6, z: -43.5, y: 0.72 }, { model: 'wooden_lantern_01', x: -4.1, z: -43.5, y: 0.72, scale: 0.6 },
  // Machine room
  { model: 'old_military_compressor', x: 7.6, z: -56.2, yaw: 0, half: [0.9, 0.6, 0.6] }, { model: 'portable_generator', x: 4, z: -56.8, yaw: 0.1, scale: 1.7, half: [0.4, 0.3, 0.28] }, { model: 'metal_jerrycan_green', x: 3, z: -55.8, yaw: 0.6 }, { model: 'tool_cart', x: 9.8, z: -51, yaw: -0.6, half: [0.4, 0.45, 0.25] }, { model: 'Barrel_01', x: 10.3, z: -53.4, half: [0.26, 0.44, 0.26] }, { model: 'worn_metal_rack', x: 6, z: -49.4, yaw: PI, half: [0.5, 0.9, 0.25] },
  // Gauge room
  { model: 'metal_office_desk', x: -24, z: -52, yaw: PI / 2, scale: 0.95, half: [1, 0.4, 0.47] }, { model: 'binder_notebook', x: -24, z: -51.4, y: 0.76, yaw: 1.7, scale: 0.8 }, { model: 'classic_laptop', x: -24.1, z: -52.5, y: 0.76, yaw: 1.5, scale: 0.9 }, { model: 'wooden_stool_01', x: -22.8, z: -52, half: [0.2, 0.22, 0.2] }, { model: 'wooden_crate_02', x: -17, z: -48.9, yaw: PI / 2, half: [0.26, 0.22, 0.58] },
  // Drawing office
  { model: 'steel_frame_shelves_01', x: 11.4, z: -79.6, yaw: 0, scale: 0.082, half: [5.4, 10.7, 2.5] }, { model: 'steel_frame_shelves_01', x: 9.6, z: -79.6, yaw: 0, scale: 0.082, half: [5.4, 10.7, 2.5] }, { model: 'steel_frame_shelves_01', x: 13.6, z: -76.4, yaw: -PI / 2, scale: 0.082, half: [5.4, 10.7, 2.5] }, ...[11.1, 11.8, 9.3, 10].map((x, i): PropDef => ({ model: 'cardboard_box_01', x, z: -79.6, y: i % 2 ? 0.86 : 0.12, yaw: 0.05 * i, scale: 0.7 })), { model: 'metal_office_desk', x: 7.2, z: -75.4, yaw: 0, scale: 0.95, half: [1, 0.4, 0.47] }, { model: 'wooden_stool_01', x: 7.2, z: -74.4, yaw: 0.3, half: [0.2, 0.22, 0.2] }, { model: 'wooden_lantern_01', x: 7.9, z: -75.6, y: 0.76, scale: 0.6 },
  { model: 'wooden_military_crate', x: 4, z: -79.2, yaw: 0.05, half: [0.62, 0.23, 0.26], of: 'box_originals' }, { model: 'old_military_crate', x: 5.7, z: -79.2, yaw: 0, half: [0.6, 0.15, 0.3], of: 'box_ledger' },
  // The wet side
  { model: 'metal_toolbox', x: 3.4, z: -87, yaw: 0.6 }, { model: 'wooden_ladder', x: 7.6, z: -90, yaw: -PI / 2, half: [0.4, 0.6, 0.3] }, { model: 'plastic_crate_02', x: -21.8, z: -80, yaw: 0.2 }, { model: 'metal_jerrycan_green', x: -20.1, z: -71.2, yaw: 1 },
];
