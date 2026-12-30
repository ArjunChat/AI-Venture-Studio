import type { StructureBuilder } from '../../game/world/StructureBuilder';
import type { TerrainData } from '../../game/world/terrainData';
import type { InteractableDef } from './interactables';
import type { NPCDef } from './npcs';
import { CHEST } from './stationPlan';

const loose = { solid: false } as const, soaked = (s: { decided(k: 'water'): unknown }) => s.decided('water') === 'door';
/** Everything in and around Station Dhruva that Mission 03 lets the player look at or use. `y` is the height above the floor. */
export const OBJECTS_03: InteractableDef[] = [
  { id: 'sign_prints', label: 'Swept Ground', verb: 'Inspect', x: 5.2, z: 86, y: 0.05, range: 2.8 }, { id: 'sign_splice', label: 'Splice in the Tree', verb: 'Inspect', x: 11.8, z: 63.4, y: 1.5, range: 2.8 }, { id: 'sign_pole', label: 'Old Pole', verb: 'Inspect', x: 18, z: 14, y: 1.4, range: 3 }, { id: 'milestone', label: 'Milestone', verb: 'Read', x: -4.6, z: 27.4, y: 0.4, range: 2.6 },
  { id: 'door_tube', label: 'Speaking Tube', verb: 'Speak into', x: 1.36, z: 0.35, y: 1.5, range: 2.2, exact: true, gone: (s) => !!s.decided('station_entry') }, { id: 'door_bolt', label: 'Door Bolt', verb: 'Inspect', x: -1.36, z: 0.5, y: 1.15, range: 2.2, exact: true, gone: (s) => !!s.decided('station_entry') },
  { id: 'shaft_head', label: 'Steel Hood', verb: 'Climb down', x: 55.4, z: -37.4, y: 0.9, range: 2.8, action: true }, { id: 'shaft_foot', label: 'Rungs in the Rock', verb: 'Climb up', x: 7.5, z: -90, y: 1.4, range: 2.4, action: true },
  { id: 'listen_chart', label: 'Chart of Calls', verb: 'Read', x: 7.4, z: -20.1, y: 1.6, range: 3 }, { id: 'listen_keys', label: 'Switchboard', verb: 'Inspect', x: 12.4, z: -22.2, y: 1.2, range: 2.6 }, { id: 'old_phone', label: 'Field Telephone', verb: 'Lift', x: 4.2, z: -20.7, y: 1.1, range: 2.4 },
  { id: 'bunk_calendars', label: 'Calendars', verb: 'Read', x: -9.6, z: -20.1, y: 1.6, range: 3.2 }, { id: 'bunk_beds', label: 'Beds', verb: 'Inspect', x: -11.2, z: -29.4, y: 0.6, range: 3.2 },
  { id: 'type_machine', label: 'Typewriter', verb: 'Inspect', x: -9.7, z: -37.1, y: 0.95, range: 2.6 }, { id: 'type_manual', label: 'Relay Manual', verb: 'Read', x: -10.9, z: -37.5, y: 1.6, range: 3.2, exact: true },
  { id: 'plant_board', label: 'Switch Panel', verb: 'Read', x: 10.5, z: -56.4, y: 1.5, range: 2.6 }, { id: 'wall_plan', label: 'Plan on the Wall', verb: 'Study', x: -24.8, z: -54.6, y: 1.6, range: 2.8 }, { id: 'float_wall', label: 'Float Gauges', verb: 'Read', x: -20.4, z: -48.4, y: 1.5, range: 2.8 },
  { id: 'file_one', label: 'First Warning', verb: 'Read', x: 6.75, z: -75.3, y: 0.8, range: 2.2, exact: true, gone: soaked }, { id: 'file_two', label: 'Second Warning', verb: 'Read', x: 7.25, z: -75.3, y: 0.8, range: 2.2, exact: true, gone: soaked }, { id: 'file_three', label: 'Third Warning', verb: 'Read', x: 7.72, z: -75.3, y: 0.8, range: 2.2, exact: true, gone: soaked },
  { id: 'draw_register', label: 'Drawing Register', verb: 'Read', x: CHEST.x - 0.5, z: CHEST.z + 0.25, y: 1.1, range: 2.2, exact: true, gone: (s) => !!s.decided('water') }, { id: 'plan_chest', label: 'Plan Chest', verb: 'Open a drawer', x: CHEST.x + 0.3, z: CHEST.z - 0.1, y: 0.6, range: 2.4, gone: (s) => s.did('chest_opened') || !!s.decided('water') },
  { id: 'box_originals', label: 'Crate of Originals', verb: 'Look into', x: 4, z: -79, y: 0.45, range: 2.6, gone: (s) => s.decided('water') === 'archive' }, { id: 'box_ledger', label: 'Third Box', verb: 'Lift', x: 5.7, z: -79, y: 0.35, range: 2.6, action: true, gone: (s) => s.decided('water') !== 'archive' || s.did('box_ledger') }, { id: 'box_drawing', label: 'Drawer Marked Mess Accounts', verb: 'Pull out', x: CHEST.x, z: CHEST.z, y: 0.6, range: 2.4, action: true, gone: (s) => s.decided('water') !== 'archive' || s.did('box_drawing') },
  { id: 'door_names', label: 'Names on the Wall', verb: 'Read', x: -1.55, z: -85.8, y: 1.4, range: 2.8 }, { id: 'tape_marks', label: 'Chalk Marks', verb: 'Read', x: 1.9, z: -78, y: 1.4, range: 2.6 },
  { id: 'door_wheel', label: 'Wheel of Door Four', verb: 'Take hold of', x: 2.5, z: -87.05, y: 1.35, range: 1.6, gone: (s) => !!s.decided('water') }, { id: 'door_sign', label: 'Plate Beside the Door', verb: 'Read', x: 2.8, z: -86.45, y: 2.1, range: 3, exact: true }, { id: 'saral_bars', label: 'Barred Gate', verb: 'Inspect', x: 0, z: -94.1, y: 1.4, range: 2.8 },
  { id: 'gallery_leaves', label: 'Dry Leaves', verb: 'Inspect', x: -7.4, z: -90.1, y: 0.05, range: 2.6 }, { id: 'gallery_lamp', label: 'Oil Lamp', verb: 'Watch', x: -20.9, z: -86, y: 1.55, range: 2.6 },
];
export const CAST_03: NPCDef[] = [
  { id: 'officer', label: '', x: 1.2, z: 104.2, yaw: 2.6, role: 'officer' }, { id: 'squad', label: '', x: -4.4, z: 103.6, yaw: -2.2, role: 'squad' }, { id: 'fourth', label: '', x: -5.8, z: 101.2, yaw: -1.2, role: 'fourth' },
  { id: 'joshi', label: 'Man in the Bed', x: -9.6, z: -49.9, yaw: Math.PI, model: 'joshi', gender: 'm', seat: 0.74 },
  { id: 'sarita', label: 'Sarita Negi', x: -7.4, z: -46.4, yaw: 0.9, model: 'sarita', gender: 'f' },
  { id: 'pant', label: 'Ishwar Pant', x: -21.6, z: -50.6, yaw: Math.PI, model: 'pant', gender: 'm' },
];
/** Small things that belong to the mission. None of them can be walked into. */
export function dressStation(b: StructureBuilder, t: TerrainData) {
  const at = (n: string, x: number, z: number, yaw: number, fn: () => void, up = 0) => b.group(n, x, t.heightAt(x, z) + up, z, yaw, fn);
  // broad strokes of a branch over other people's prints
  at('m3x_sweep', 5.2, 86, 0.5, () => { for (let i = 0; i < 16; i++) b.box('clay', [0.016, 0.006, 1.2 + (i % 4) * 0.25], [-0.7 + i * 0.095, 0.02, Math.sin(i * 2.3) * 0.3], { solid: false, r: [0, Math.sin(i) * 0.12, 0] }); for (let i = 0; i < 4; i++) { b.box('clay', [0.1, 0.008, 0.16], [0.95 + (i % 2) * 0.2, 0.02, 0.9 - i * 0.55], loose); } });
  at('m3x_splice', 11.8, 63.4, 0, () => { b.cyl('bark', 0.17, 0.26, 7, [0, -0.3, 0], 9); b.bar('dark', [0.2, 0, 0.1], [0.19, 1.5, 0.12], 0.014, 5); b.cyl('steel', 0.035, 0.035, 0.24, [0.19, 1.42, 0.12], 8); for (let i = 0; i < 5; i++) b.cyl('cloth_white', 0.038, 0.038, 0.014, [0.19, 1.44 + i * 0.045, 0.12], 8, { r: [0.25, 0, 0.2] }); b.bar('dark', [0.19, 1.66, 0.12], [0.1, 6, 0.1], 0.012, 4); });
  at('m3x_mile', -4.6, 27.4, 0.5, () => { b.box('stone', [0.42, 0.75, 0.24], [0, -0.12, 0], loose); b.cyl('stone', 0.21, 0.21, 0.24, [0, 0.63, -0.12], 14, { r: [Math.PI / 2, 0, 0] }); b.sign(['THANDI SEEDHI', '9 KM'], 0.36, 0.34, [0, 0.42, 0.125], 0, 'stone'); });
  at('m3x_vehicle_set', 3.4, 12.8, 0.4, () => { b.box('fieldgreen', [0.5, 0.36, 0.34], [0, 0.44, 0], loose); b.box('planks', [0.7, 0.44, 0.44], [0, 0, 0], loose); b.box('screen', [0.18, 0.05, 0.01], [-0.08, 0.68, 0.176], loose); b.bar('steel', [0.2, 0.8, -0.1], [0.24, 2.6, -0.14], 0.008, 4); });
}
