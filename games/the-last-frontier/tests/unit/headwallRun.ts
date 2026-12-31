import { THE_LAST_FRONTIER } from '../../src/data/missions/mission06Package';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { SaveGame } from '../../src/game/save/SaveManager';
import type { DecisionId } from '../../src/game/story/WorldState';
import type { Past } from './devgarhRun';
import { expect } from 'vitest';
import { run } from './helpers';
import { MissionRun } from './missionRun';
import { OPEN } from './seedhiRun';

const after = (p: Past, decided: Past['decided'], has: Past['has'] = []): Past => ({ decided: { ...p.decided, ...decided }, did: [...(p.did ?? []), 'suri_done', 'no_gap'], has: [...(p.has ?? []), 'lake_seen', ...has] });
/** The door holds, Pant knows what lies under his cut, and everybody has been told. */
export const BEST = after(OPEN, { drawing: 'shown', way_up: 'road', warning: 'line', works: 'crew', shelter: 'ridge' });
/** The relay was opened, and the door has jumped. */
export const SPRUNG = after(OPEN, { drawing: 'shown', way_up: 'road', warning: 'opened', works: 'certificate' });
/** Nobody has told anybody anything. */
export const WORST = after({ decided: { ...OPEN.decided, briefing: 'guarded', stanzin: 'relieved', pant: 'arrested', water: 'archive', order: 'obeyed', shelter: 'home', truth: 'calmed', lepcha: 'left', guard: 'nobody' }, did: [], has: ['the_lake'] }, { way_up: 'road', warning: 'silent', works: 'crew' });
export async function startHeadwall(id: CharacterId, past: Past = BEST, save?: SaveGame) {
  const r = await MissionRun.begin(THE_LAST_FRONTIER, id, save), w = r.s.story.world; if (save) return r;
  for (const [k, v] of Object.entries(past.decided ?? {})) w.decisions.set(k as DecisionId, v as never); for (const e of past.did ?? []) r.s.story.happen(e); r.s.story.learn(past.has ?? []); (r.s as unknown as { arrange(now: boolean): void }).arrange(true); run(r.s, 0.6); return r;
}
export interface Plan6 { finale: 'release' | 'hold' | 'close' | 'leave'; by?: 'me' | RegExp; optional?: boolean; lamp?: RegExp; press?: RegExp }
/** From the crest at night to the crest in the morning. */
export function playHeadwall(r: MissionRun, p: Plan6, until?: string, from?: string) {
  let on = !from, off = false; const { s } = r, st = s.story, step = (id: string, f: () => void) => { if (id === from) on = true; if (id === until) off = true; if (on && !off) f(); }, wait = (what: Parameters<typeof st.did>[0], n = 60) => { for (let i = 0; i < n && !st.did(what); i++) run(s, 1); expect(st.did(what), what).toBe(true); };
  step('m6_lake', () => { r.at('lake_mark'); if (p.optional) r.at('crest_bench'); });
  step('m6_gate', () => { if (p.optional) r.at('keeper_rules'); r.at('gate_lock'); });
  step('m6_door', () => { r.at('gallery_down'); run(s, 1); r.at('door_look'); if (p.optional) { r.at('gallery_two'); r.at('shaft_look'); r.at('mohan_lamp', p.lamp ?? /Take it/); } r.at('gallery_up'); });
  step('m6_facts', () => { if (p.optional) { r.at('head_phone', ...(st.did('sarita_heard') && st.decided('pant') !== 'arrested' ? [/Yes/] : [])); r.at('crew_hooks'); } r.at('meher'); });
  step('m6_say', () => {
    if (p.optional) for (const id of ['squad', 'fourth'] as const) if (st.cast[id] !== st.decided('guard')) for (let i = 0; i < 6 && !st.world.topics.has(`t6_bye_${st.cast[id]}`); i++) { const m = s.combat.squad.get(id)!; r.go(m.pos.x, m.pos.z, 1.5); r.squad(); }
    r.at('officer', ...{ release: [/let the lake out/, /Do it/], hold: [/keep the door/, /hold it/], leave: [/We leave/, /^We leave\.$/], close: [/winds Door Four/, p.by instanceof RegExp ? p.by : /I will do it/] }[p.finale]);
  });
  step('m6_act', () => {
    if (p.finale === 'hold') for (const i of [1, 2, 3]) { run(s, 7); r.at(`valve_wheel_${i}`); }
    if (p.finale === 'release') r.at('cut_hands', p.press ?? /your lake/);
    if (p.finale === 'leave') { r.at('head_phone', /my name/); r.go(6, -13.4); }
    if (p.finale === 'close') {
      r.at('gallery_down'); run(s, 1);
      if (p.by instanceof RegExp) r.at(st.decided('door_by') === st.cast.squad ? 'squad' : 'fourth', /./);
      else { for (let i = 0; i < 4; i++) { r.at('wheel_four'); run(s, 7); } wait('four_shut'); if (s.interaction.get('door_knock')!.disabled) r.at('shaft_climb'); else r.at('door_knock'); }
    }
    wait('water_done');
  });
  step('m6_dawn', () => { run(s, 2); if (!st.did('dawn_seen')) r.at('officer'); });
}
