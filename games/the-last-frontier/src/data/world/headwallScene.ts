import type { StructureBuilder } from '../../game/world/StructureBuilder';
import type { TerrainData } from '../../game/world/terrainData';
import { pantThere, wayOut } from '../campaign/rules';
import type { InteractableDef } from './interactables';
import type { NPCDef } from './npcs';
import { BOX, FL, HOOD, on, SHAFT, WHEEL_FOUR } from './headwallPlan';
import { rests, windsHere } from '../missions/finale';

type S = Parameters<NonNullable<InteractableDef['gone']>>[0];
const f = (s: S) => s.decided('finale'), wheel = (i: 1 | 2 | 3): InteractableDef => ({ id: `valve_wheel_${i}`, label: `Valve ${i}`, verb: 'Turn', x: [-68.4, -64.4, -60.4][i - 1], z: -28.7, y: 1.5, range: 2.6, action: true, gone: (s) => f(s) !== 'hold' || s.did((['valve_1', 'valve_2', 'valve_3'] as const)[i - 1]) || (i > 1 && !s.did((['valve_1', 'valve_2'] as const)[i - 2])) || rests(s) });
/** Everything at the headwall that Mission 06 lets the player look at or use. `y` is the height above the ground. */
export const OBJECTS_06: InteractableDef[] = [
  { id: 'lake_mark', label: 'Measuring Staff', verb: 'Read', x: 22, z: -37, y: 1.6, range: 4 },
  { id: 'crest_bench', label: 'School Bench', verb: 'Look at', x: 6, z: -12.9, y: 0.5, range: 2.4 },
  { id: 'cut_box', label: 'Wooden Box', verb: 'Look at', ...BOX, y: 0.7, range: 2.6, gone: (s) => s.did('dam_gone') || f(s) === 'release' || !pantThere(s) },
  { id: 'cut_hands', label: 'Ishwar Pant\'s Box', verb: 'Stand at', ...BOX, y: 0.7, range: 2.8, gone: (s) => s.did('dam_gone') || f(s) !== 'release' },
  { id: 'keeper_rules', label: 'Keeper\'s Notes', verb: 'Read', ...on('keeper', -0.4, -2.3), y: 1.6, range: 2.8, exact: true },
  { id: 'gate_lock', label: 'Padlock', verb: 'Open', x: -61.6, z: -3.5, y: 1.1, range: 2.4, action: true, gone: (s) => s.did('gate_opened') },
  { id: 'lake_gauge', label: 'Lake Gauge', verb: 'Listen to', x: -54.4, z: -34.0, y: 1.3, range: 2.8 },
  { id: 'head_phone', label: 'Old Telephone', verb: 'Lift', x: -51.25, z: -30.6, y: 1.5, range: 2.6 },
  { id: 'crew_hooks', label: 'Seven Hooks', verb: 'Look at', x: -77.4, z: -30.7, y: 1.5, range: 3.2 },
  wheel(1), wheel(2), wheel(3),
  { id: 'gallery_down', label: 'Gallery One', verb: 'Walk down', x: -44.4, z: -27, y: 1.2, range: 2.4, action: true, gone: (s) => s.did('four_shut') || (!!f(s) && f(s) !== 'close') || s.did('door_handed') },
  { id: 'gallery_up', label: 'Way back to the Valves', verb: 'Take', x: -100, z: -36.8, y: 1.2, range: 2.4, action: true, gone: (s) => s.did('door_13') || s.did('four_shut') },
  { id: 'door_look', label: 'Door Four', verb: 'Inspect', x: -100, z: -22.7, y: 1.3, range: 3, gone: (s) => s.did('four_shut') },
  { id: 'gallery_two', label: 'Gallery Two', verb: 'Look into', x: -109.4, z: -25.6, y: 1.1, range: 2.8 },
  { id: 'mohan_lamp', label: 'Third Lamp', verb: 'Look at', x: -108, z: -27.05, y: 1.5, range: 2.2, exact: true, gone: (s) => !!s.decided('lamp') },
  { id: 'shaft_look', label: 'Rungs in the Wall', verb: 'Look at', x: -95.8, z: SHAFT.z, y: 1.4, range: 3, gone: (s) => s.did('four_shut') },
  { id: 'wheel_four', label: 'Wheel of Door Four', verb: 'Wind', x: WHEEL_FOUR.x, z: WHEEL_FOUR.z - 0.2, y: 1.35, range: 2.4, action: true, gone: (s) => !windsHere(s) || s.did('four_shut') || rests(s) },
  { id: 'shaft_climb', label: 'Rungs', verb: 'Climb', ...SHAFT, y: 1.4, range: 3, action: true, gone: (s) => !windsHere(s) || !s.did('four_shut') || wayOut(s) === 'unknown' },
  { id: 'door_knock', label: 'Door Four', verb: 'Knock on', x: -100, z: -22.7, y: 1.3, range: 3, action: true, gone: (s) => !windsHere(s) || !s.did('four_shut') || wayOut(s) !== 'unknown' || s.did('door_knock') },
  { id: 'iron_hood', label: 'Iron Hood', verb: 'Look at', x: HOOD.x, z: HOOD.z - 0.9, y: 0.7, range: 2.8 },
];
const P = Math.PI;
export const CAST_06: NPCDef[] = [
  { id: 'officer', label: '', x: -60.8, z: 23.6, yaw: 2.2, role: 'officer' }, { id: 'squad', label: '', x: 30, z: -13.6, yaw: 0.4, role: 'squad' }, { id: 'fourth', label: '', x: 26.2, z: -13.8, yaw: -0.4, role: 'fourth' },
  { id: 'meher', label: 'Lt Meher Bhandari', x: -64.4, z: 23.4, yaw: -1.6, model: 'meher', gender: 'f' }, { id: 'arvind', label: 'Lt Arvind Sethi', x: 23.8, z: -34.6, yaw: 0.5, model: 'arvind', gender: 'm' },
  { id: 'pant', label: 'Ishwar Pant', x: 84.0, z: -17.2, yaw: -1.8, model: 'pant', gender: 'm' }, { id: 'sarita', label: 'Sarita Negi', x: 19.8, z: -33.8, yaw: 0.2, model: 'sarita', gender: 'f' }, { id: 'lepcha', label: 'Capt Joseph Lepcha', x: -61.6, z: 26.4, yaw: 0.3, model: 'lepcha', gender: 'm' },
];
/** Small things that belong to the mission. */
export function dressHeadwall(b: StructureBuilder, t: TerrainData) {
  const loose = { solid: false } as const;
  // the padlock is new; the hasp is not
  b.group('m6x_lock@gate_shut', -61.6, FL, -3.86, 0, () => { b.box('steel', [0.14, 0.03, 0.05], [0, 1.16, 0], loose); b.box('lamp', [0.075, 0.09, 0.035], [0, 1.04, 0.03], loose); });
  // where somebody has sat and waited for a line to be reached
  b.group('m6x_seat', 24.8, t.heightAt(24.8, -34.4), -34.4, 0.4, () => b.box('planks', [0.6, 0.4, 0.36], [0, 0, 0], loose));
  // a hand on the wall over the door, in chalk
  b.group('m6x_chalk', -100, FL, -22.36, P, () => b.sign(['T I M B S J A'], 0.7, 0.16, [0, 2.52, 0.02], 0, 'tag'));
}
