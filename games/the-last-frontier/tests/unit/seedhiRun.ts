import { POINT_OF_NO_RETURN } from '../../src/data/missions/mission05Package';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { SaveGame } from '../../src/game/save/SaveManager';
import type { DecisionId } from '../../src/game/story/WorldState';
import type { Past } from './devgarhRun';
import { expect } from 'vitest';
import { run } from './helpers';
import { MissionRun } from './missionRun';

/** Everything went well: the door is shut, Sanyal has stood up, and the old line works. */
export const OPEN: Past = { decided: { briefing: 'open', dar: 'clinic', junction: 'unseen', stanzin: 'vouched', wounded: 'treated', elder: 'patient', station_entry: 'invited', pant: 'working', water: 'door', order: 'in_writing', shelter: 'school', truth: 'told', lepcha: 'freed', guard: 'nobody', depot: 'unseen', river_road: 'talked' }, did: ['word_kept', 'pant_heard', 'sarita_heard', 'list_found'], has: ['the_lake', 'seven_names', 'gallery_two', 'added_load', 'three_flashes'] };
/** Hardly anything did. */
export const NARROW: Past = { decided: { briefing: 'guarded', dar: 'sheltered', junction: 'passed', stanzin: 'relieved', wounded: 'left', elder: 'pressed', station_entry: 'forced', pant: 'arrested', water: 'left', order: 'obeyed', shelter: 'home', truth: 'calmed', lepcha: 'left', guard: 'vikram', depot: 'fought', river_road: 'fought' }, did: ['aimed_at_villager'], has: ['the_lake'] };
export async function startSeedhi(id: CharacterId, past: Past = OPEN, save?: SaveGame) {
  const r = await MissionRun.begin(POINT_OF_NO_RETURN, id, save), w = r.s.story.world; if (save) return r;
  for (const [k, v] of Object.entries(past.decided ?? {})) w.decisions.set(k as DecisionId, v as never); for (const e of past.did ?? []) r.s.story.happen(e); r.s.story.learn(past.has ?? []); run(r.s, 0.6); return r;
}
/** Round the western end of the fence, behind the backs of those at the gate. */
const BACK = [[-20, -30], [-20, -60], [-14, -92]] as const;
export interface Plan5 { show?: RegExp; way?: 'gallery' | 'stair' | 'road'; chain?: RegExp | 'round'; optional?: boolean; lamp?: boolean; gate?: RegExp; mouth?: RegExp | 'wait'; warn?: RegExp; works?: 'crew' | 'certificate' }
/** Sends whoever is free to a switch, by looking towards it, and waits in the snow until the lamp is out. */
export function darken(r: MissionRun, what: 'west_dark' | 'gate_dark' | 'mouth_dark', x: number, z: number) {
  const { s } = r, q = s.player.pos, d = { x: x - q.x, y: s.terrain.heightAt(x, z) - q.y, z: z - q.z }, l = Math.hypot(d.x, d.y, d.z); s.encounter.order('interact', { x: q.x, y: q.y + 1.1, z: q.z }, { x: d.x / l, y: d.y / l, z: d.z / l });
  for (let i = 0; i < 60 && !s.story.did(what); i++) run(s, 1, { crouch: true }); expect(s.story.did(what), what).toBe(true);
}
/** From the table in the shed to the clicks that do not stop. */
export function playSeedhi(r: MissionRun, p: Plan5 = {}, until?: string, from?: string) {
  let on = !from, off = false; const st = r.s.story, step = (id: string, f: () => void) => { if (id === from) on = true; if (id === until) off = true; if (on && !off) f(); };
  step('m5_shed', () => { if (p.show) r.at('pant', p.show); r.at('officer'); });
  step('m5_up', () => {
    if (p.way === 'gallery') { r.at('gauge_drive'); run(r.s, 1); r.at('gauge_book'); r.go(-6, -117.6); r.through([-6, -115.8], [-6, -112], [-6, -108]); }
    else if (p.way === 'stair') { r.go(-71, 63.6); r.at('stair_rungs'); run(r.s, 1); r.quiet = true; for (const [x, z] of [[-90, 36], [-99, 14], [-90, -12], [-66, -94]]) r.go(x, z); run(r.s, 2); }
    else if (p.chain === 'round' || !p.chain) { r.go(62, 100); r.quiet = true; for (const [x, z] of [[68, 88], [76, 82], [82, 76], [86, 68], [89, 60], [90, 52], [90, 43], [87, 35], [83, 27], [77, 20], [63, 8], [40, -8], ...BACK]) r.go(x, z); }
    else { r.go(60, 100); r.quiet = true; r.at('chain_call', p.chain); run(r.s, 30); r.go(36, -16); }
    if (p.gate) { r.go(36, -18); r.at('gate_call', p.gate); run(r.s, 30); }
    if (p.way === 'road' && p.chain instanceof RegExp && !p.gate) for (const [x, z] of BACK) r.go(x, z);
    if (p.optional && p.way === 'road' && st.decided('wounded') === 'treated') r.at('boy', /Do that/);
  });
  step('m5_find', () => {
    r.quiet = true; const { s } = r;
    if (p.lamp) { // somebody else sees to the lamp, and the man at the door goes to look at it
      r.go(-14, -97); r.go(-12.4, -82); darken(r, 'west_dark', -10, -94.6); run(s, 4, { crouch: true }); r.go(0.8, -83.4); r.through([-1.2, -83.4], [-3.4, -83.4]);
    } else if (st.decided('camp') === 'talked') { r.go(0.8, -83.4); r.through([-1.2, -83.4], [-3.4, -83.4]); } else { r.go(-14, -92); r.go(-10, -84.3); r.use('board_out'); }
    r.go(-4.5, -83.6, 0.4); r.at('meher'); if (p.optional) { r.at('core_boxes'); r.at('air_log'); } r.go(-6.3, -84.1, 0.4); r.use('board_in'); r.go(-13, -97); if (p.optional) r.at('snow_hole');
  });
  step('m5_load', () => { r.go(-2, -110.6); if (p.lamp) { darken(r, 'mouth_dark', 45, -109.6); run(r.s, 6, { crouch: true }); } r.go(18, -111.6); r.at('added_charge'); });
  step('m5_mouth', () => { if (p.mouth && p.mouth !== 'wait') { r.at('mouth_call', p.mouth); run(r.s, 20); } for (let i = 0; i < 100 && !st.did('wire_traced'); i++) run(r.s, 1); r.quiet = false; });
  step('m5_relay', () => { r.at('relay_set', p.warn ?? /Cut the wire\. We/); run(r.s, 6); });
  step('m5_works', () => { if (p.works === 'certificate') r.at('office_fire', /Go in/); else r.at('refuge_dig', /Everybody/); run(r.s, 2); });
  step('m5_suri', () => r.at('suri', /./));
  step('m5_gauge', () => r.at('officer'));
}
