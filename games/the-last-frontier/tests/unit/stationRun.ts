import { FORGOTTEN_STATION } from '../../src/data/missions/mission03Package';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { SaveGame } from '../../src/game/save/SaveManager';
import { run } from './helpers';
import { MissionRun } from './missionRun';

export type StationRun = MissionRun;
export const StationRun = { start: (id: CharacterId, save?: SaveGame) => MissionRun.begin(FORGOTTEN_STATION, id, save) };
export interface Plan3 { stanzin?: RegExp; way?: 'tube' | 'shaft' | 'bolt'; pant?: RegExp; water?: 'door' | 'archive'; up?: 'gallery' | 'shaft'; optional?: boolean; page?: RegExp }
/** From the cold fire to the telephone. */
export function playStation(r: MissionRun, p: Plan3 = {}, until?: string, from?: string) {
  let on = !from, off = false;
  const step = (id: string, f: () => void) => { if (id === from) on = true; if (id === until) off = true; if (on && !off) f(); };
  step('m3_brief', () => { r.go(0.4, 106); r.use('officer', /./, p.stanzin ?? /Give me the pen/); });
  step('m3_trail', () => { r.at('sign_prints'); r.at('sign_splice'); });
  step('m3_enter', () => {
    const way = p.way ?? 'tube';
    if (way === 'shaft') { r.at('shaft_head'); run(r.s, 1); return; }
    r.at('milestone'); r.at(way === 'tube' ? 'door_tube' : 'door_bolt', way === 'tube' ? /Cold Stair/ : /Break it/); r.go(0, 1.2); r.through([0, -4]);
  });
  step('m3_quarters', () => { for (const id of ['listen_chart', 'bunk_calendars', 'bunk_beds', 'type_machine']) r.at(id); if (p.optional) { r.at('type_manual'); r.at('old_phone'); } });
  step('m3_sentry', () => { r.at('joshi', /./); });
  step('m3_pant', () => { if (p.optional) { r.at('sarita', /./); } r.at('pant', /./, /./); if (p.optional) { r.at('wall_plan'); r.at('gallery_lamp'); r.at('gallery_leaves'); r.at('tape_marks'); } });
  step('m3_warnings', () => { for (const id of ['file_one', 'file_two']) r.at(id); r.at('file_three', p.page ?? /initials|aloud|ask him/); if (p.optional) { r.go(-0.8, -83.6); r.at('door_names'); r.at('draw_register'); r.at('plan_chest', /Mess accounts/); } });
  step('m3_decide', () => { r.at('pant', p.pant ?? /go on working/); run(r.s, 12); });
  step('m3_water', () => { if (p.water === 'archive') r.at('box_originals', /Carry the archive/); else r.at('door_wheel', /Wind the door/); });
  step('m3_carry', () => { if (p.water === 'archive') { r.at('box_ledger'); r.at('box_drawing'); r.go(0, -58); } else if (p.up === 'shaft') { r.at('shaft_foot'); run(r.s, 1); } else r.go(-23.4, -56); run(r.s, 1); });
  step('m3_out', () => { if (!(p.water !== 'archive' && p.up === 'shaft')) r.go(0, 4); run(r.s, 1); });
  step('m3_call', () => { run(r.s, 2); r.at('officer', /./); });
}
