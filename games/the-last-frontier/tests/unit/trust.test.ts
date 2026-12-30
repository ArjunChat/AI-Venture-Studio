import { afterEach, describe, expect, it } from 'vitest';
import { LINES_OF_TRUST } from '../../src/data/missions/mission04Package';
import { stance } from '../../src/data/campaign/rules';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { MissionRun } from './missionRun';
import { HONEST, playDevgarh, startDevgarh, type Past, type Plan4 } from './devgarhRun';

let r: MissionRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const left = (x: MissionRun) => LINES_OF_TRUST.leave!(x.s.story as never);

describe('Mission 04 on foot', () => {
  const ways: [CharacterId, string, Plan4, Past, Record<string, string>, string][] = [
    ['aditya', 'in writing, by the gate, with a word to the drivers', { optional: true, yard: 'gate', road: 'talk', lepcha: /coming with us/, guard: /Rohan/ }, HONEST, { order: 'in_writing', shelter: 'school', truth: 'told', depot: 'talked', river_road: 'talked', lepcha: 'freed', guard: 'rohan' }, 'ally'],
    ['nandita', 'refuses, goes round by the river and round by the terraces', { answer: /^No/, shelter: /threshing/, truth: /precaution/, yard: 'river', road: 'terraces', guard: /cannot spare/ }, HONEST, { order: 'refused', shelter: 'ridge', truth: 'calmed', lepcha: 'left', guard: 'nobody' }, 'against'],
    ['rohan', 'obeys, and lets the Subedar go home with them', { answer: /^Yes/, yard: 'river', road: 'talk', call: /somebody here/, guard: /Vikram/, lepcha: /coming with us/ }, { decided: { junction: 'fought' } }, { order: 'obeyed', shelter: 'home', truth: 'told', lepcha: 'freed', guard: 'vikram' }, 'bound'],
    ['vikram', 'in writing without a proof, and speaks to the driver himself', { road: 'talk', call: /It is Rawat/, yard: 'river', power: true, shelter: /threshing/, guard: /Aditya/ }, { decided: { briefing: 'guarded' } }, { order: 'in_writing', shelter: 'ridge', guard: 'aditya' }, 'bound'],
  ];
  it.each(ways)('%s: %s', async (who, _how, plan, past, decided, sanyal) => {
    r = await startDevgarh(who, past); playDevgarh(r, plan); const st = r.s.story; expect(r.completed, `${r.goal}`).toBe(true); expect(r.done).toEqual(LINES_OF_TRUST.def.objectives.map((o) => o.id));
    for (const [k, v] of Object.entries(decided)) expect(st.decided(k as never), k).toBe(v); expect(stance(st)).toBe(sanyal); expect(st.has('added_load') && st.has('road_cut') && st.has('river_drop')).toBe(true);
    expect(st.decided('depot'), 'the yard has come to an end').toBeTruthy(); expect(st.decided('river_road'), 'so has the road').toBeTruthy(); expect(['fought'], 'nobody was shot').not.toContain(st.decided('depot'));
    const l = left(r); expect(l.villagers).toBe(decided.shelter); expect(l.evidence!.written_order).toBe(decided.order === 'in_writing' ? 'held' : undefined); expect(l.evidence!.lepcha_report).toBe(st.decided('lepcha') === 'freed' ? 'held' : undefined); expect(l.people).toEqual(decided.guard === 'nobody' ? undefined : { [decided.guard]: 'elsewhere' });
    if (plan.optional) for (const o of ['m4_message', 'm4_drivers', 'm4_list', 'm4_lepcha', 'depot', 'river_road']) expect(r.s.mission.optionalState(o), o).toBe('done');
  }, 60000);
});
describe('the people of Devgarh', () => {
  it('all stand where a person can stand', async () => {
    const { navOf } = await import('./missionRun'), nav = navOf(LINES_OF_TRUST), bad: string[] = [], check = (n: string, x: number, z: number) => { if (!nav.walkable(x, z)) bad.push(`${n} ${x},${z}`); };
    for (const c of LINES_OF_TRUST.cast) check(c.id, c.x, c.z); for (const [id, q] of Object.entries(LINES_OF_TRUST.routines)) { for (const s of q.stations) check(`${id} ${s.place}`, s.x, s.z); check(`${id} danger`, q.danger.x, q.danger.z); }
    for (const [id, l] of Object.entries(LINES_OF_TRUST.whereabouts!)) l.forEach((w, i) => w.at && check(`${id} later ${i}`, w.at.x, w.at.z));
    for (const e of LINES_OF_TRUST.encounters) { check(`${e.id} exit`, e.exit.x, e.exit.z); for (const c of e.crew) for (const q of [c.post, ...(c.route ?? [])]) check(c.id, q.x, q.z); }
    expect(bad).toEqual([]);
  });
});
