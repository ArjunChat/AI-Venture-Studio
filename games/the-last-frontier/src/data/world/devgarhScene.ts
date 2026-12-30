import type { StructureBuilder } from '../../game/world/StructureBuilder';
import type { TerrainData } from '../../game/world/terrainData';
import { on } from './devgarhPlan';
import type { InteractableDef } from './interactables';
import type { NPCDef } from './npcs';

type S = Parameters<NonNullable<InteractableDef['gone']>>[0];
const day = (s: S) => !s.decided('truth'), place = (id: Parameters<typeof on>[0], x: number, z: number) => on(id, x, z);
/** Everything in Devgarh that Mission 04 lets the player look at or use. `y` is the height above the ground. */
export const OBJECTS_04: InteractableDef[] = [
  { id: 'sector_note', label: 'Notice from Sector', verb: 'Read', ...place('school', 0.6, 3.5), y: 1.6, range: 2.8 },
  { id: 'dinner_board', label: 'Dinner Board', verb: 'Read', ...place('school', -4.0, 3.5), y: 1.5, range: 2.6 },
  { id: 'shop_ledger', label: 'Karim Wani\'s Book', verb: 'Read', ...place('shop', -0.9, -0.35), y: 1.05, range: 2.4 },
  { id: 'clinic_register', label: 'Clinic Book', verb: 'Read', ...place('clinic', -2.8, -1.8), y: 1.05, range: 2.4 },
  { id: 'office_list', label: 'List on the Wall', verb: 'Read', ...place('block', -2.2, -2.9), y: 1.6, range: 3.2, exact: true },
  { id: 'bus_times', label: 'Departures', verb: 'Read', x: 14.2, z: 56.7, y: 1.5, range: 2.8 },
  { id: 'pier_mark', label: 'Painted Marks', verb: 'Read', x: 38, z: -82.65, y: 0.4, range: 3.4 },
  { id: 'yard_gate', label: 'Works Gate', verb: 'Call to', x: 24.4, z: 103.3, y: 1.3, range: 2.6, gone: (s) => day(s) || !!s.decided('depot') || s.did('book_read') },
  { id: 'yard_power', label: 'Generator', verb: 'Switch off', x: 21.6, z: 141.6, y: 0.6, range: 2.4, action: true, gone: (s) => day(s) || !!s.decided('depot') },
  { id: 'depot_book', label: 'Delivery Book', verb: 'Read', ...place('office', -2.2, -1.5), y: 1.05, range: 2.4, gone: day },
  { id: 'depot_boxes', label: 'Boxes for the Stove', verb: 'Look into', ...place('office', 1.9, 1.3), y: 0.6, range: 2.4, gone: day },
  { id: 'cold_sign', label: 'Cold Store', verb: 'Inspect', x: 45.2, z: 133.1, y: 1.5, range: 2.6, gone: day },
  { id: 'cold_empty', label: 'Folded Blanket', verb: 'Inspect', ...place('cold', 2.0, -0.4), y: 0.6, range: 2.4, gone: (s) => !(s.did('people_fetched') && s.decided('lepcha') === 'left') },
  { id: 'cut_call', label: 'Lorry in the Cut', verb: 'Call to', x: 12.4, z: -126.4, y: 1.3, range: 2.8, gone: (s) => !s.did('people_fetched') || !!s.decided('river_road') },
];
export const CAST_04: NPCDef[] = [
  { id: 'officer', label: '', x: -42.5, z: -1.6, yaw: 1.4, role: 'officer' }, { id: 'squad', label: '', x: -40.6, z: 8.4, yaw: -2.4, role: 'squad' }, { id: 'fourth', label: '', x: -38.8, z: 9.2, yaw: 1.0, role: 'fourth' },
  { id: 'sanyal', label: 'Lt Col Devika Sanyal', x: -44.5, z: -1.5, yaw: 2.2, model: 'sanyal', gender: 'f' },
  { id: 'elder', label: 'Dhanraj Negi', x: -41.2, z: 15.6, yaw: 1.4, model: 'elder', gender: 'm' }, { id: 'blankets', label: 'Woman with the Blankets', x: -48.6, z: 12.8, yaw: 1.4, model: 'sarita', gender: 'f', outfit: { uniform: 'maroon' } },
  { id: 'mender', label: 'Man with the Boots', x: -35.2, z: 11.8, yaw: 2.6, model: 'gonbo', gender: 'm', outfit: { headgear: 'topi', uniform: 'homespun' }, wrap: 0x4d5a52 }, { id: 'peeler', label: 'Woman with the Potatoes', x: -43.8, z: 18.2, yaw: 0.6, model: 'pema', gender: 'f', outfit: { uniform: 'umber' } }, { id: 'lad', label: 'Young Man with the Radio', x: -31.2, z: 8.6, yaw: 1.9, model: 'dar', gender: 'm', outfit: { uniform: 'maroon' } },
  { id: 'granny', label: 'Woman by the River', x: 31.2, z: -20.4, yaw: -1.5, model: 'pema', gender: 'f', outfit: { uniform: 'homespun' } }, { id: 'cart', label: 'Man with the Handcart', x: -4.4, z: -10.4, yaw: 1.2, model: 'gonbo', gender: 'm', wrap: 0x5d4a3c },
  { id: 'teaman', label: 'Man at the Tea Stall', x: 8.3, z: 13.2, yaw: 1.5, model: 'pant', gender: 'm', outfit: { headgear: 'topi', uniform: 'umber' }, wrap: 0x6a6f63 },
  { id: 'padma', label: 'Padma Dolkar', ...on('school', 3.2, -0.6), yaw: 2.6, model: 'padma', gender: 'f' }, { id: 'tara', label: 'Tara Negi', x: -10.7, z: -31.6, yaw: -1.2, model: 'tara', gender: 'f' }, { id: 'karim', label: 'Karim Wani', x: -11.4, z: -11.4, yaw: -1.5, model: 'karim', gender: 'm' },
  { id: 'balbir', label: 'Balbir Singh', x: 16.6, z: 60.8, yaw: 2.8, model: 'balbir', gender: 'm' }, { id: 'sentry', label: 'Naik Harpreet Sodhi', x: 11.4, z: 74.4, yaw: 3, model: 'sentry', gender: 'm' },
  { id: 'suri', label: 'Nikhil Suri', x: -12.9, z: 34.6, yaw: -1.5, model: 'suri', gender: 'm' }, { id: 'lepcha', label: 'Man in the Cold Store', x: 49.2, z: 134.6, yaw: 1.5, model: 'lepcha', gender: 'm' },
];
/** Small things that belong to the mission. None of them can be walked into. */
export function dressDevgarh(b: StructureBuilder, t: TerrainData) {
  const loose = { solid: false } as const, at = (n: string, x: number, z: number, yaw: number, fn: () => void, up = 0) => b.group(n, x, t.heightAt(x, z) + up, z, yaw, fn);
  const board = place('school', -4.0, 3.44); at('m4x_dinner', board.x, board.z, 0, () => { b.box('dark', [1.0, 0.7, 0.03], [0, 1.45, 0], loose); b.sign(['TODAY 41', 'LENTILS', 'NO GOAT IN THE HALL'], 0.92, 0.6, [0, 1.8, 0.02], 0, 'stencil'); });
  at('m4x_times', 14.2, 56.62, 0, () => { b.sign(['DEPARTURES', 'KUHASA  SUSPENDED', 'SONAPANI  TODAY 21:00'], 1.5, 0.72, [0, 1.75, 0.02], 0, 'board'); });
  at('m4x_call', 24.4, 103.7, 0, () => { b.box('steel', [0.3, 0.42, 0.12], [0, 1.1, 0.12], loose); b.sign(['ASK HERE'], 0.5, 0.16, [0, 1.72, 0.03], Math.PI, 'stencil'); });
  // what one man needs for two weeks
  const c = place('cold', 2.0, -0.4); at('m4x_blanket', c.x, c.z, -Math.PI / 2, () => { b.box('cloth_red', [0.42, 0.09, 0.62], [0, 0.46, 0.15], loose); b.box('white', [0.2, 0.02, 0.28], [0, 0.56, 0.1], { solid: false, r: [0, 0.2, 0] }); }, 0.3);
}
