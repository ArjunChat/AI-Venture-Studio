import type { Chamber } from '../../game/world/underground';
import type { House } from './devgarhPlan';
import type { PropDef } from './props';

const PI = Math.PI;
/** Height of the shelf the old headworks stand on, above the sea of this level. */
export const FL = 88;
/** The crest of the moraine: z for every x. It carries nothing but a path. */
export const CREST = (x: number) => -16 + 3 * Math.sin(x * 0.05);
/** Chhaya Tal, seen from the south. `y` is where it stands this morning, `mark` where it stood in September. */
export const LAKE = { x: 36, z: -96, rx: 88, rz: 62, bed: 80, y: 90.4, mark: 93.4, area: { x0: -42, z0: -162, x1: 122, z1: -21 }, base: { x: 36, z: -96 } } as const;
/** Kharak gorge: x for every z. It begins where the moraine is lowest, and nobody lives below it. */
export const GORGE = (z: number) => 102 + 0.1 * Math.max(0, z) + 7 * Math.sin(z * 0.03);
/** How the lake comes down if it comes all at once: from the cut along the gorge, over its edge, and across the whole floor of the valley. Each stretch is reached so many seconds after the bank has gone. */
export const TORRENT = [{ z0: -56, z1: 40, at: 0 }, { z0: 40, z1: 110, at: 3 }, { z0: 110, z1: 180, at: 6 }, { z0: 180, z1: 278, at: 9 }, { z0: 278, z1: 320, at: 15 }, { z0: 320, z1: 372, at: 21 }] as const;
/** The room behind Door Four, as it was seen in Mission 03, measure for measure: only this time one comes in from the other end. */
export const DOOR = { x: -100, z: -22.3 } as const, WET = { x0: -111, z0: -38, x1: -91.6, z1: -15 } as const;
export const WHEEL_FOUR = { x: -97.5, z: -22.75 } as const, SHAFT = { x: -92.5, z: -26 } as const, HOOD = { x: -20, z: 67 } as const, BOX = { x: 85.4, z: -18.6 } as const;

/** The hut of the last man who was paid to look after the valves. */
export const ROOMS = { keeper: { x: -81, z: 17, yaw: PI / 2, W: 7.4, D: 5.6, up: 0.3 } } satisfies Record<string, House>;
export type RoomId = keyof typeof ROOMS;
/** A point given in the measure of a house: to its right and out of its front. */
export function on(id: RoomId, lx: number, lz: number) { const { x, z, yaw } = ROOMS[id], c = Math.cos(yaw), s = Math.sin(yaw); return { x: +(x + lx * c + lz * s).toFixed(3), z: +(z - lx * s + lz * c).toFixed(3) }; }
const box = (r: House, by: number) => ({ x: r.x, z: r.z, hx: r.D / 2 + by, hz: r.W / 2 + by });
export const FLOORS = Object.values(ROOMS).map((r) => ({ ...box(r, -0.3), up: r.up }));
export const ROOFS = Object.values(ROOMS).map((r) => ({ ...box(r, 0.4), up: 3.4 }));

/** Rooms in the hill: the headworks of 1979 behind their barred gate, and the wet side of Door Four, twenty-five minutes further in. */
export const TUNNELS: Chamber[] = [
  { id: 'adit_mouth', x0: -63.6, x1: -60.4, z0: -3.6, z1: 5.8, h: 3, rough: true, dado: null, wall: 'rock', floor: 'concrete', gaps: [{ side: 's', at: -62, w: 2.6, h: 2.7 }, { side: 'n', at: -62, w: 1.4, h: 2.25, leaf: { id: 'adit_gate', label: 'Old Gate', open: false, mat: 'steel' } }] },
  { id: 'adit', x0: -63.4, x1: -60.6, z0: -20, z1: -4.2, h: 2.7, rough: true, dado: null, wall: 'rock', floor: 'concrete', gaps: [{ side: 's', at: -62, w: 1.4, h: 2.25 }, { side: 'n', at: -62, w: 2.2, h: 2.4 }] },
  { id: 'valves', x0: -73, x1: -51, z0: -34.4, z1: -20.6, h: 4.4, wall: 'concrete', floor: 'concrete', gaps: [{ side: 's', at: -62, w: 2.2, h: 2.4 }, { side: 'e', at: -27, w: 1.6, h: 2.2 }, { side: 'w', at: -27, w: 1.2, h: 2.1 }] },
  { id: 'crew', x0: -80.2, x1: -73.4, z0: -31, z1: -23, h: 2.6, gaps: [{ side: 'e', at: -27, w: 1.2, h: 2.1 }] },
  { id: 'down', x0: -50.6, x1: -43.6, z0: -28.3, z1: -25.7, h: 2.3, rough: true, dado: null, wall: 'rock', floor: 'concrete', gaps: [{ side: 'w', at: -27, w: 1.6, h: 2.2 }] },
  { id: 'wet', x0: -104, x1: -96, z0: -30, z1: DOOR.z, h: 3.2, wall: 'concrete', dado: null, floor: 'concrete', gaps: [{ side: 's', at: -100, w: 2.1, h: 2.3, leaf: { id: 'door_four', label: 'Door Four', open: true, mat: 'steel', swing: 2.8 } }, { side: 'e', at: -26, w: 1.4 }, { side: 'w', at: -26, w: 2 }, { side: 'n', at: -100, w: 2.2, h: 2.2 }] },
  { id: 'dry', x0: -101.6, x1: -98.4, z0: -21.7, z1: -15.6, h: 3, dado: null, wall: 'concrete', floor: 'concrete', gaps: [{ side: 'n', at: -100, w: 2.1, h: 2.3 }] },
  { id: 'crawl', x0: -101.3, x1: -98.7, z0: -37.4, z1: -30.5, h: 2.4, rough: true, dado: null, wall: 'rock', floor: 'concrete', gaps: [{ side: 's', at: -100, w: 2.2, h: 2.2 }] },
  { id: 'shaft', x0: -95.6, x1: -91.9, z0: -27.6, z1: -24.4, h: 7, rough: true, dado: null, wall: 'rock', floor: 'concrete', gaps: [{ side: 'w', at: -26, w: 1.4 }] },
  { id: 'two', x0: -110.4, x1: -104.5, z0: -27.4, z1: -24.6, h: 2.6, rough: true, hung: 'n', dado: null, wall: 'rock', floor: 'concrete', gaps: [{ side: 'e', at: -26, w: 2 }] },
];
/** The lights far below, in the order in which one would lose them: the outpost and Sonapani, the junction, the streets of Devgarh by the river, and the upper town. */
export const TOWN = [{ id: 'town_1', x: 10, z: 262, r: 26, n: 26 }, { id: 'town_2', x: -34, z: 300, r: 30, n: 30 }, { id: 'town_3', x: 30, z: 338, r: 30, n: 30 }, { id: 'town_4', x: -14, z: 392, r: 38, n: 34 }] as const;

const put = (id: RoomId, model: string, lx: number, lz: number, p: Partial<PropDef> = {}): PropDef => ({ model, ...on(id, lx, lz), ...p, yaw: (p.yaw ?? 0) + ROOMS[id].yaw });
const desk = { scale: 0.85, half: [1, 0.4, 0.47] } as Partial<PropDef>, bench = { half: [0.58, 0.24, 0.24] } as Partial<PropDef>, crate = { half: [0.62, 0.23, 0.26] } as Partial<PropDef>, drum = { half: [0.3, 0.45, 0.3] } as Partial<PropDef>;
/** Seven lamps on a rail. The third from the left is Mohan Negi's. */
export const LAMPS = [0, 1, 2, 3, 4, 5, 6].map((i) => ({ x: +(-109.4 + i * 0.7).toFixed(2), z: -27.12 }));
export const PROPS_06: PropDef[] = [
  // --- the keeper's hut
  put('keeper', 'small_wooden_table_01', 0.4, -1.2, { scale: 1.7, half: [0.44, 0.25, 0.2] }), put('keeper', 'wooden_lantern_01', 0.1, -1.2, { y: 0.92, scale: 0.8 }), put('keeper', 'metal_jug', 0.8, -1.1, { y: 0.92, scale: 0.7 }), put('keeper', 'barrel_stove', -2.6, -1.8, { half: [0.3, 0.43, 0.3] }), put('keeper', 'painted_wooden_bench', 0.4, -2.2, bench), put('keeper', 'old_bed_frame', 2.9, -0.8, { half: [0.46, 0.3, 1] }), put('keeper', 'painted_wooden_cabinet', -2.4, 2.0, { half: [0.6, 0.58, 0.28], yaw: PI, scale: 0.9 }),
  // --- the yard
  { model: 'hand_truck', x: -69.4, z: 8.4, yaw: 2.4 }, { model: 'Barrel_01', x: -54.6, z: 8.6, ...drum }, { model: 'Barrel_01', x: -53.8, z: 9.2, ...drum }, { model: 'wooden_military_crate', x: -50.6, z: 12.4, yaw: 0.6, ...crate }, { model: 'old_tyre', x: -72.6, z: 27.4, yaw: 0.6 }, { model: 'dead_tree_trunk', x: -47.2, z: 29.4, yaw: 0.3, half: [1.5, 0.2, 0.2] }, { model: 'metal_jerrycan_green', x: -77.2, z: 11.6, yaw: 1 }, { model: 'stone_fire_pit', x: -62.6, z: 24.6, y: 0.04 },
  // --- crest: what an old man has carried up here in a rucksack
  { model: 'wooden_crate_02', x: 83.2, z: -17.4, yaw: 0.5, half: [0.26, 0.22, 0.58] }, { model: 'modified_thermos', x: 83.2, z: -17.4, y: 0.46 }, { model: 'vintage_flashlight', x: 85.6, z: -18.6, y: 0.62, yaw: 0.7 },
  // --- valve chamber
  { model: 'metal_office_desk', x: -55.6, z: -33.2, ...desk }, { model: 'binder_notebook', x: -55.0, z: -33.1, y: 0.68, yaw: 0.2, scale: 0.8 }, { model: 'wooden_lantern_01', x: -56.3, z: -33.3, y: 0.68, scale: 0.7 }, { model: 'wooden_stool_01', x: -55.5, z: -32 }, { model: 'painted_wooden_bench', x: -67.6, z: -21.2, ...bench }, { model: 'metal_toolbox', x: -70.6, z: -31.6, yaw: 0.4 }, { model: 'tool_cart', x: -52, z: -23, yaw: 0.2, half: [0.25, 0.45, 0.4] }, { model: 'steel_frame_shelves_01', x: -57.6, z: -21.2, yaw: PI, scale: 0.082 }, { model: 'Barrel_01', x: -72.2, z: -21.6, ...drum },
  // --- the room where the shift ate
  { model: 'small_wooden_table_01', x: -77.4, z: -27.4, scale: 1.9, half: [0.46, 0.27, 0.22] }, { model: 'painted_wooden_bench', x: -77.4, z: -28.6, ...bench }, { model: 'painted_wooden_bench', x: -77.4, z: -26.2, ...bench }, { model: 'metal_jug', x: -77.1, z: -27.4, y: 1.02, scale: 0.8 }, { model: 'russian_food_cans_01', x: -77.8, z: -27.3, y: 1.02 }, { model: 'barrel_stove', x: -79.6, z: -30.2, half: [0.3, 0.43, 0.3] }, { model: 'brass_pot_01', x: -79.6, z: -30.2, y: 0.86, scale: 1.1 },
  // --- the wet side
  ...LAMPS.map(({ x, z }, i): PropDef => ({ model: 'wooden_lantern_01', x, z, y: 1.42, scale: 0.72, yaw: 0.4 * Math.sin(i * 2.1), ...(i === 2 ? { of: 'mohan_lamp' } : {}) })),
  { model: 'metal_toolbox', x: -96.6, z: -23, yaw: 0.6 }, { model: 'picke_dirty_01', x: -103.5, z: -23, yaw: 1 }, { model: 'wooden_crate_02', x: -97, z: -29.4, yaw: 1.7, half: [0.26, 0.22, 0.58] },
];
