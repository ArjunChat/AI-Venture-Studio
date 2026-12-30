import type { StructureBuilder } from '../../game/world/StructureBuilder';
import type { TerrainData } from '../../game/world/terrainData';
import type { InteractableDef } from './interactables';
import { STREAM } from './kuhasaPlan';
import type { NPCDef } from './npcs';

const loose = { solid: false } as const;
/** Everything in Kuhasa Meadow that Mission 02 lets the player look at or use. `y` is the height of the part one looks at, above the ground. */
export const OBJECTS_02: InteractableDef[] = [
  { id: 'road_board', label: 'Notice Board', verb: 'Read', x: -67.2, z: 150.5, y: 1.5, range: 3 },
  { id: 'trail_cairn', label: 'Cairn', verb: 'Inspect', x: -91.4, z: 103.2, y: 0.95, range: 2.6 }, { id: 'trail_stone', label: 'Survey Stone', verb: 'Read', x: -87.4, z: 101.4, y: 0.4, range: 2.4 }, { id: 'trail_prints', label: 'Boot Prints', verb: 'Inspect', x: -89.2, z: 106.4, y: 0.05, range: 2.6 },
  { id: 'camp_beds', label: 'Bedrolls', verb: 'Inspect', x: -37.8, z: 37.8, y: 0.2, range: 3 }, { id: 'camp_fire', label: 'Cooking Place', verb: 'Inspect', x: -40.2, z: 44.4, y: 0.2, range: 2.6 }, { id: 'camp_tent', label: 'Fallen Tent', verb: 'Inspect', x: -42.6, z: 54, y: 0.35, range: 3 },
  { id: 'camp_batteries', label: 'Batteries', verb: 'Inspect', x: -44.2, z: 39.2, y: 0.15, range: 2.4 }, { id: 'camp_aerial', label: 'Aerial', verb: 'Inspect', x: -50.4, z: 42.4, y: 0.1, range: 3 }, { id: 'camp_rations', label: 'Ration Crate', verb: 'Search', x: -32.6, z: 44.2, y: 0.4, range: 2.6 }, { id: 'camp_radio', label: 'Field Radio', verb: 'Take', x: -46.4, z: 41.2, y: 0.7, range: 2.4, gone: (s) => s.has('set_off') },
  { id: 'relay_rack', label: 'Gauge Rack', verb: 'Inspect', x: 107.05, z: 4.6, y: 1.65, range: 2.4 }, { id: 'relay_log', label: 'Maintenance Log', verb: 'Read', x: 106.05, z: 4.45, y: 1.0, range: 2.2, exact: true }, { id: 'relay_recorder', label: 'Tape Recorder', verb: 'Play', x: 105.4, z: 4.4, y: 1.1, range: 2.2, exact: true }, { id: 'relay_phone', label: 'Field Telephone', verb: 'Lift', x: 103.3, z: 7.5, y: 1.25, range: 2.2 },
  { id: 'relay_cable', label: 'Armoured Cable', verb: 'Inspect', x: 99.4, z: 0.4, y: 0.15, range: 2.6 }, { id: 'relay_mast', label: 'Mast', verb: 'Inspect', x: 112, z: 12, y: 1.4, range: 3 },
  ...([['gauge_w', -82.6, 0.7], ['gauge_b', -7.8, 0.8], ['gauge_e', 59.8, 0.8]] as const).map(([id, x, dz]) => ({ id, label: 'Water Gauge', verb: 'Read', x, z: STREAM(x) + dz, y: 1.1, range: 3 })),
  { id: 'bridge_bell', label: 'Herders\' Bell', verb: 'Ring', x: -10.46, z: STREAM(-12) + 15.9, y: 1.45, range: 2.4, action: true },
  { id: 'halt_sheet', label: 'Sheet on the Crate', verb: 'Read', x: 36.4, z: -35.4, y: 0.5, range: 2.2 },
  { id: 'yard_wall', label: 'Men at the Health Post', verb: 'Call to', x: -25.7, z: -79.5, y: 0.8, range: 2.6, gone: (s) => !!s.decided('yard') }, { id: 'clinic_generator', label: 'Generator', verb: 'Switch off', x: -9.4, z: -107.5, y: 0.4, range: 2.2, action: true },
  { id: 'clinic_radio', label: 'Health Post Radio', verb: 'Use', x: -25.35, z: -106.35, y: 1.15, range: 2.4 }, { id: 'clinic_book', label: 'Day Book', verb: 'Read', x: -25.85, z: -106.0, y: 1.02, range: 2.2, exact: true },
  { id: 'shed_waybill', label: 'Waybills', verb: 'Read', x: 63.2, z: -119.6, y: 0.6, range: 2.4 }, { id: 'shed_crates', label: 'Crates', verb: 'Inspect', x: 60.4, z: -121.0, y: 0.7, range: 2.6 },
  { id: 'hide_glasses', label: 'Binoculars', verb: 'Look through', x: -117.1, z: -57.4, y: 0.95, range: 2.2 },
];
/** Who is up there this morning. yaw follows the player convention: 0 faces north (-Z). */
export const CAST_02: NPCDef[] = [
  { id: 'officer', label: '', x: -55.6, z: 163.2, yaw: 0.6, role: 'officer' }, { id: 'squad', label: '', x: -62.6, z: 163.6, yaw: -0.9, role: 'squad' }, { id: 'fourth', label: '', x: -64.6, z: 161.8, yaw: -2.4, role: 'fourth' },
  { id: 'karan', label: 'Wounded Man', x: -18.9, z: -105.75, yaw: Math.PI, model: 'karan', gender: 'm', seat: 0.94 },
  { id: 'pema', label: 'Pema Lhamo', x: -20.1, z: -103.4, yaw: -0.7, model: 'pema', gender: 'f' },
  { id: 'gonbo', label: 'Gonbo', x: -32.9, z: -92.9, yaw: -1.1, model: 'gonbo', gender: 'm' },
  { id: 'dar', label: 'Man in the Lookout', x: -121.4, z: -57.6, yaw: -1.6, model: 'dar', gender: 'm' },
];
/** Small things that belong to the mission and not to the ground. None of them can be walked into. */
export function dressKuhasa(b: StructureBuilder, t: TerrainData) {
  const at = (n: string, x: number, z: number, yaw: number, fn: () => void, up = 0) => b.group(n, x, t.heightAt(x, z) + up, z, yaw, fn);
  at('m2x_label', -91.4, 103.2, 0.3, () => { b.bar('rope', [0.35, 0.98, 0.42], [0.42, 0.86, 0.5], 0.006, 3); b.sign(['K  UP  5'], 0.2, 0.1, [0.42, 0.82, 0.52], 0.5, 'tag'); });
  // prints in the damp earth: heel and sole, three abreast
  at('m2x_prints', -89.2, 106.4, 0.15, () => { for (let i = 0; i < 9; i++) for (const k of [-0.75, 0, 0.75]) { const s = i % 2 ? 0.11 : -0.11, z = 1.7 - i * 0.42 + k * 0.3; b.box('clay', [0.1, 0.008, 0.15], [k + s, 0.012, z - 0.06], loose); b.box('clay', [0.075, 0.008, 0.07], [k + s, 0.012, z + 0.09], loose); } });
  at('m2x_phone', 103.3, 7.5, Math.PI, () => { b.box('dark', [0.2, 0.09, 0.15], [0, 0, 0.02], loose); b.bar('dark', [-0.11, 0.13, 0.02], [0.11, 0.13, 0.02], 0.018, 6); for (const x of [-0.1, 0.1]) b.cyl('dark', 0.03, 0.03, 0.045, [x, 0.085, 0.02], 8); }, 1.36);
}
