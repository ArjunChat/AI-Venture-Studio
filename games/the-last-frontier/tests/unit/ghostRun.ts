import { GHOST_SIGNAL } from '../../src/data/missions/mission02Package';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { SaveGame } from '../../src/game/save/SaveManager';
import { run } from './helpers';
import { MissionRun } from './missionRun';

export type GhostRun = MissionRun;
export const GhostRun = { start: (id: CharacterId, save?: SaveGame) => MissionRun.begin(GHOST_SIGNAL, id, save) };
export interface Plan { view?: RegExp; sent?: RegExp; phone?: RegExp; /** Which way over the ravine. */ cross?: 'ford' | 'bell' | 'west'; yard?: RegExp; karan?: RegExp; briefing?: RegExp; battery?: RegExp; dar?: RegExp; optional?: boolean }
/** From the road head to the headwall. */
export function playGhostSignal(r: GhostRun, p: Plan = {}, until?: string, from?: string) {
  let on = !from;
  const step = (id: string, f: () => void) => { if (id === from) on = true; if (!on) return; if (until === id || r.done.includes('stop')) { r.done.push('stop'); return; } f(); };
  step('m2_brief', () => { r.go(-56.5, 165); r.use('officer', /struck/); });
  step('m2_trail', () => r.go(-90.2, 104.6)); step('m2_signs', () => { r.at('trail_cairn'); r.at('trail_stone'); });
  step('m2_camp', () => r.go(-41, 47.6)); step('m2_search', () => { for (const id of ['camp_fire', 'camp_beds', 'camp_batteries', 'camp_aerial']) r.at(id); });
  step('m2_set', () => r.at('camp_radio')); step('m2_judge', () => { r.go(-41, 48); r.squad(p.view ?? /by themselves/); });
  step('m2_relay', () => r.go(97, 7)); step('m2_source', () => { r.at('relay_cable'); r.at('relay_rack'); r.at('relay_log'); });
  step('m2_tape', () => { r.at('relay_recorder', p.sent ?? /Keep it/); if (p.phone) r.at('relay_phone', p.phone); });
  step('m2_settlement', () => { if (p.phone) { run(r.s, 60); if (p.optional) r.at('gauge_e'); r.at('halt_sheet'); } if (p.optional) r.at('shed_waybill'); if (p.cross === 'bell') { r.at('bridge_bell'); run(r.s, 14); r.go(60, 6); } if (!p.phone && (p.cross ?? 'west') === 'west') { r.go(-84, 6); r.go(-86, -24); } if (p.yard) { r.quiet = true; r.go(-34, -66); r.at('yard_wall', p.yard); r.quiet = false; run(r.s, 45); } r.go(-64, -76); r.quiet = true; r.go(-63, -114); r.go(-44, -117.4); r.go(-32, -117.6); r.go(-22, -116.6); r.quiet = false; });
  step('m2_survivor', () => {
    r.quiet = true; r.go(-23.6, -110); r.through([-23.4, -106], [-22.6, -102.8], [-20.6, -102.8], [-20.1, -104.2]); r.quiet = false; run(r.s, 1); r.use('karan', p.karan ?? /Lie still/);
  });
  step('m2_report', () => { r.through([-20.4, -102.8], [-22.8, -102.8], [-24.6, -105.1]); r.use('clinic_radio', p.briefing ?? /frankly/); });
  step('m2_hide', () => { r.through([-23.5, -102], [-23.5, -98.8]); r.go(-119.6, -58); }); step('m2_dar', () => r.use('dar', p.battery ?? /Take the battery/, p.dar ?? /health post/));
  step('m2_dawn', () => r.at('hide_glasses'));
}
