import type { StructureBuilder } from '../../game/world/StructureBuilder';
import type { TerrainData } from '../../game/world/terrainData';
import { galleryOpen, stairOpen } from '../campaign/rules';
import type { InteractableDef } from './interactables';
import type { NPCDef } from './npcs';
import { on } from './seedhiPlan';

type S = Parameters<NonNullable<InteractableDef['gone']>>[0];
const early = (s: S) => !s.did('shed_left'), up = (s: S) => s.did('works_reached'), snow = (s: S) => s.did('snow_down');
/** Everything on the mountain that Mission 05 lets the player look at or use. `y` is the height above the ground. */
export const OBJECTS_05: InteractableDef[] = [
  { id: 'shed_map', label: 'Map on the Table', verb: 'Look at', ...on('shed', -0.8, -0.5), y: 1.05, range: 2.6 },
  { id: 'gauge_drive', label: 'Lorry', verb: 'Drive back to Dhruva with', x: 27.6, z: 150.1, y: 1.3, range: 3, action: true, gone: (s) => early(s) || up(s) || !galleryOpen(s) },
  { id: 'gauge_return', label: 'Way back to Dhruva', verb: 'Take', x: -30.2, z: -124.6, y: 1.3, range: 2.4, action: true, gone: up },
  { id: 'gauge_book', label: 'Measuring Book', verb: 'Read', x: -29.6, z: -121, y: 1, range: 2.4 },
  { id: 'chain_call', label: 'Your Torch', verb: 'Use', x: 62.6, z: 94, y: 1.2, range: 3, gone: (s) => early(s) || !!s.decided('chain') || up(s) },
  { id: 'gate_call', label: 'Works Gate', verb: 'Call out to', x: 36, z: -28, y: 1.3, range: 3, gone: (s) => early(s) || !!s.decided('camp') || snow(s) },
  { id: 'ice_wall', label: 'Wall of Ice', verb: 'Inspect', x: -74, z: 58.6, y: 1.3, range: 2.8, gone: (s) => !early(s) && stairOpen(s) },
  { id: 'stair_rungs', label: 'Iron Rungs', verb: 'Climb', x: -74, z: 58.6, y: 1.3, range: 2.8, action: true, gone: (s) => early(s) || !stairOpen(s) },
  { id: 'stair_top', label: 'Iron Rungs', verb: 'Climb down', x: -74, z: 53.4, y: 0.4, range: 2.6, action: true, gone: (s) => !s.did('stair_climbed') || up(s) },
  { id: 'flood_west', label: 'Lamp Switch, West', verb: 'Switch off', x: -10, z: -94.6, y: 1.3, range: 2.4, action: true, gone: (s) => s.did('west_dark') || snow(s) },
  { id: 'flood_gate', label: 'Lamp Switch, Gate', verb: 'Switch off', x: 55.4, z: -50.6, y: 1.3, range: 2.4, action: true, gone: (s) => s.did('gate_dark') || snow(s) },
  { id: 'flood_mouth', label: 'Lamp Switch, Tunnel', verb: 'Switch off', x: 45, z: -109.6, y: 1.3, range: 2.4, action: true, gone: (s) => s.did('mouth_dark') || snow(s) },
  { id: 'core_boxes', label: 'Core Samples', verb: 'Inspect', ...on('core', -1.2, -2.45), y: 1.1, range: 2.6 },
  { id: 'air_log', label: 'Lt Bhandari\'s Air Book', verb: 'Read', ...on('core', 1.5, -1.8), y: 1, range: 2.4 },
  { id: 'board_out', label: 'Loose Board', verb: 'Climb in through', x: -8.7, z: -84.15, y: 0.8, range: 2.4, action: true, gone: (s) => snow(s) },
  { id: 'board_in', label: 'Loose Board', verb: 'Climb out through', x: -7.6, z: -84.15, y: 0.7, range: 2.2, action: true, gone: (s) => snow(s) },
  { id: 'snow_hole', label: 'Round Hole in the Snow', verb: 'Inspect', x: -10.4, z: -106.4, y: 0.3, range: 3 },
  { id: 'firing_plan', label: 'Firing Plan', verb: 'Read', ...on('office', 0.9, -1.3), y: 1, range: 2.4, gone: snow },
  { id: 'cert_frame', label: 'Two Frames on the Wall', verb: 'Look at', ...on('office', 0.4, -2.55), y: 1.6, range: 3.2, exact: true, gone: snow },
  { id: 'added_charge', label: 'Load against the Rock', verb: 'Inspect', x: 33.4, z: -133.4, y: 0.7, range: 2.8 },
  { id: 'mouth_call', label: 'Tunnel Mouth', verb: 'Call out from', x: 25.2, z: -118.2, y: 1.3, range: 2.8, gone: (s) => !s.did('charge_seen') || !!s.decided('mouth') || s.did('wire_traced') },
  { id: 'relay_set', label: 'Relay Set', verb: 'Decide at', ...on('relay', -0.8, -1.8), y: 1, range: 2.6, gone: (s) => !s.did('wire_traced') || !!s.decided('warning') },
  { id: 'refuge_dig', label: 'Buried Refuge', verb: 'Dig at', x: 40.6, z: -104.4, y: 0.9, range: 3.6, gone: (s) => !snow(s) || !!s.decided('works') },
  { id: 'office_fire', label: 'Burning Office', verb: 'Go into', ...on('office', 0.4, 4.2), y: 1.3, range: 3.4, gone: (s) => !snow(s) || !!s.decided('works') },
];
export const CAST_05: NPCDef[] = [
  { id: 'officer', label: '', ...on('shed', -1.2, -1.7), yaw: -Math.PI / 2, role: 'officer' }, { id: 'squad', label: '', ...on('shed', 2.6, 1.0), yaw: 2.4, role: 'squad' }, { id: 'fourth', label: '', ...on('shed', -3.0, 1.2), yaw: 0.6, role: 'fourth' },
  { id: 'pant', label: 'Ishwar Pant', ...on('shed', 0.4, -0.9), yaw: 3, model: 'pant', gender: 'm' }, { id: 'sarita', label: 'Sarita Negi', ...on('shed', 2.9, -1.8), yaw: 1.9, model: 'sarita', gender: 'f' }, { id: 'lepcha', label: 'Capt Joseph Lepcha', ...on('shed', -4.3, -2.2), yaw: 0.4, model: 'lepcha', gender: 'm' },
  { id: 'meher', label: 'Lt Meher Bhandari', ...on('core', -0.9, -0.7), yaw: 1.2, model: 'meher', gender: 'f' }, { id: 'arvind', label: 'Lt Arvind Sethi', ...on('core', 2.4, 0.9), yaw: 1.9, model: 'arvind', gender: 'm' },
  { id: 'suri', label: 'Nikhil Suri', ...on('office', -0.9, 0.4), yaw: -1.4, model: 'suri', gender: 'm' },
  { id: 'boy', label: 'Young Guard', x: 55.6, z: -43.6, yaw: 2.9, model: 'aditya', gender: 'm', outfit: { uniform: 'slate', vest: 'none', belt: 'plain', headgear: 'beanie', hair: 'crop', facialHair: 'clean', boots: 'black', gloves: 'half', scarf: 'on' }, wrap: 0x2f3438 },
  { id: 'cook', label: 'Cook', ...on('mess', -1.6, -1.4), yaw: 0.6, model: 'gonbo', gender: 'm', outfit: { uniform: 'umber', vest: 'none', headgear: 'topi' }, wrap: 0x6a5a48 }, { id: 'miner', label: 'Man off Shift', ...on('mess', 2.2, -0.8), yaw: 1.4, model: 'dar', gender: 'm', outfit: { uniform: 'homespun', vest: 'none', headgear: 'beanie' } },
  { id: 'sleeper', label: 'Man on the Bunk', ...on('bunk', 2.4, 0.3), yaw: 0.8, model: 'balbir', gender: 'm', outfit: { uniform: 'umber', vest: 'none', headgear: 'none' } },
  { id: 'foreman', label: 'Foreman of the Night Shift', x: 37.4, z: -99.6, yaw: 0.4, model: 'gonbo', gender: 'm', outfit: { uniform: 'slate', vest: 'none', headgear: 'cap' }, wrap: 0x4d5a52 },
];
/** Small things that belong to the mission. None of them can be walked into. */
export function dressSeedhi(b: StructureBuilder, t: TerrainData) {
  const loose = { solid: false } as const, at = (n: string, x: number, z: number, yaw: number, fn: () => void, up = 0) => b.group(n, x, t.heightAt(x, z) + up, z, yaw, fn);
  // two frames, one date
  const f = on('office', 0.4, -2.72); at('m5x_frames@office_lamp', f.x, f.z, -Math.PI / 2, () => { for (const [x, w] of [[-0.4, 0.5], [0.4, 0.62]]) b.box('planks', [w + 0.08, 0.5, 0.03], [x, 1.45, 0], loose); b.sign(['CERTIFICATE', 'PLUG, GALLERY ONE', 'INSPECTED 11.11.2011'], 0.5, 0.42, [-0.4, 1.7, 0.02], 0, 'stencil'); b.sign(['GRAND OPENING', 'S. SURI, CHAIRMAN', '11.11.2011'], 0.62, 0.42, [0.4, 1.7, 0.02], 0, 'board'); }, 0.3);
  // the head of an old shaft: the snow around it has melted into a ring
  at('m5x_hole', -10.4, -106.4, 0, () => { b.cyl('dark', 0.62, 0.62, 0.03, [0, 0.05, 0], 20, loose); for (let i = 0; i < 12; i++) { const a = i * 0.524; b.box('ice', [0.42, 0.16 + (i % 3) * 0.05, 0.3], [Math.cos(a) * 0.82, 0.02, Math.sin(a) * 0.82], { solid: false, r: [0, -a, 0] }); } b.bar('steel', [-0.22, 0.12, -0.5], [0.22, 0.12, -0.5], 0.016); });
  // a board that two lieutenants have loosened, and hung back so that it looks shut
  for (const [x, side] of [[-8.36, -1], [-7.92, 1]]) at('m5x_board', x, -84.15, 0, () => { b.box('planks', [0.04, 1.0, 0.62], [0, 0.42, 0], { solid: false, r: [0.07 * side, 0, 0] }); b.box('dark', [0.02, 0.92, 0.7], [-0.02 * side, 0.4, 0], loose); });
  // where Nikhil Suri sits down in the end
  at('m5x_crate', 46.6, -76, 0.6, () => b.box('planks', [0.8, 0.44, 0.5], [0, 0, 0], loose));
  // the switches stand where the light ends, so that whoever mends a lamp is not blinded by it
  for (const [x, z] of [[-10, -94.72], [55.4, -50.72], [45, -109.72]]) at('m5x_switch', x, z, 0, () => { b.cyl('bark', 0.07, 0.09, 1.7, [0, -0.1, -0.12], 8, loose); b.box('olive', [0.24, 0.34, 0.12], [0, 1.15, 0], loose); b.box('cloth_red', [0.05, 0.1, 0.05], [0, 1.28, 0.08], loose); });
}
