import { LINES_OF_TRUST } from '../../src/data/missions/mission04Package';
import { REST } from '../../src/data/missions/mission04Story';
import type { IntelId } from '../../src/data/story/intel';
import type { StoryEventId } from '../../src/data/story/people';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { SaveGame } from '../../src/game/save/SaveManager';
import type { DecisionId } from '../../src/game/story/WorldState';
import { run } from './helpers';
import { MissionRun } from './missionRun';

/** What earlier missions may have left behind. */
export interface Past { decided?: Partial<Record<DecisionId, string>>; did?: StoryEventId[]; has?: IntelId[] }
export const HONEST: Past = { decided: { briefing: 'open', dar: 'clinic', junction: 'unseen', stanzin: 'vouched', station_entry: 'invited', pant: 'working', water: 'door' }, did: ['pant_heard', 'sarita_heard', 'joshi_heard'], has: ['the_lake', 'seven_names', 'gallery_two', 'hearth'] };
export async function startDevgarh(id: CharacterId, past: Past = HONEST, save?: SaveGame) {
  const r = await MissionRun.begin(LINES_OF_TRUST, id, save), w = r.s.story.world; if (save) return r;
  for (const [k, v] of Object.entries(past.decided ?? {})) w.decisions.set(k as DecisionId, v as never); for (const e of past.did ?? []) r.s.story.happen(e); r.s.story.learn(past.has ?? []); return r;
}
export interface Plan4 { answer?: RegExp; shelter?: RegExp; truth?: RegExp; guard?: RegExp; optional?: boolean; lepcha?: RegExp; /** How each of the two is dealt with. */ yard?: 'gate' | 'river'; power?: boolean; gate?: RegExp; road?: 'talk' | 'terraces'; call?: RegExp }
/** From the tea to the missing road. */
export function playDevgarh(r: MissionRun, p: Plan4 = {}, until?: string, from?: string) {
  let on = !from, off = false; const st = r.s.story, step = (id: string, f: () => void) => { if (id === from) on = true; if (id === until) off = true; if (on && !off) f(); };
  step('m4_tea', () => r.at('sanyal', /door|lake/));
  step('m4_people', () => r.at('elder', /not answered/));
  step('m4_town', () => {
    if (p.optional) for (let i = 0; i < 4 && !st.world.topics.has('t4_message' as never); i++) r.at('elder');
    r.at('sector_note'); r.at('shop_ledger');
    if (p.optional) { r.at('granny'); r.at('clinic_register'); for (let i = 0; i < 4 && !st.did('coat_told'); i++) { r.at('tara'); run(r.s, 1); }; if (r.s.player.pos.x < -7 && r.s.player.pos.x > -13 && Math.abs(r.s.player.pos.z + 34) < 4) r.through([-9.6, -32.4], [-8.2, -32.8], [-6, -32.8]); r.at('office_list'); r.at('suri', /./); r.at('balbir', /./); }
    r.at('bus_times');
  });
  step('m4_order', () => r.at('sanyal', p.answer ?? /in writing/));
  step('m4_tell', () => r.at('elder', ...(st.decided('order') === 'obeyed' ? [] : [p.shelter ?? /school/]), p.truth ?? /lake above/));
  step('m4_depot', () => {
    if (p.yard === 'gate') { r.go(14, 98); r.go(20, 102.5); r.at('yard_gate', p.gate ?? /colonel/); run(r.s, 45); r.go(29.5, 109); } else { r.go(14, 92); r.quiet = true; if (p.power) { r.go(14, 138.5); r.at('yard_power'); r.go(14, 138.5); } for (const [x, z] of [[14, 148], [52, 148]]) r.go(x, z); }
    const river = p.yard !== 'gate';
    if (p.lepcha) { if (river) { r.go(52.8, 141); r.go(47, 140); } r.go(43.9, 135.1); r.through([45.6, 135.1], [46.9, 135.1]); r.use('lepcha', p.lepcha); r.through([45.6, 135.1], [43.9, 135.1]); if (river) { r.go(47, 140); r.go(52.8, 141); } }
    if (river) { r.go(52.6, 128); r.go(52, 118); r.go(49.8, 113.4); r.through([47.9, 113.4], [46.2, 113.1], [43.6, 112.9]); } else { r.go(45.2, 118.6); r.through([45.2, 116.8], [45.2, 114.6], [43.6, 113.1]); } r.use('depot_book'); r.quiet = false; run(r.s, 45);
  });
  step('m4_mill', () => { if (p.yard !== 'gate') r.through([46.2, 113.1], [47.9, 113.4], [49.8, 113.4]); else r.through([45.2, 114.6], [45.2, 116.8], [45.2, 118.6]); r.at('elder'); });
  step('m4_road', () => {
    if (p.road === 'terraces') { r.go(-44, -78); run(r.s, 8); } else { r.at('cut_call', p.call ?? /cousin/); run(r.s, 12); }
  });
  step('m4_place', () => { const at = REST[st.decided('shelter') as keyof typeof REST]; r.go(at.x, at.z, 3); run(r.s, 1); r.at('elder', p.guard ?? /Rohan|Vikram|Aditya/); });
  step('m4_river', () => { if (st.decided('shelter') === 'school') { r.go(-35.4, 1.4); r.through([-35.4, 3.2], [-35.4, 5.4]); } r.at('pier_mark'); run(r.s, 8); });
  step('m4_call', () => { run(r.s, 2); r.at('officer'); });
}
