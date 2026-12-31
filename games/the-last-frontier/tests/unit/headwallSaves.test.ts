import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { THE_LAST_FRONTIER } from '../../src/data/missions/mission06Package';
import { outcomeOf } from '../../src/data/campaign/rules';
import { factsOf } from '../../src/game/campaign/progress';
import { finishedSave } from '../../src/game/core/Simulation';
import type { SaveGame } from '../../src/game/save/SaveManager';
import { copy, playCoda, startCoda } from './codaRun';
import { playHeadwall, startHeadwall, type Plan6 } from './headwallRun';
import { run } from './helpers';
import type { MissionRun } from './missionRun';

let r: MissionRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const SAVES = JSON.parse(readFileSync(new URL('../fixtures/the-last-frontier-0.11.0.json', import.meta.url), 'utf8')) as Record<string, SaveGame>, ids = THE_LAST_FRONTIER.def.objectives.map((o) => o.id), load = async (n: string) => { const s = copy(SAVES[n]); return (r = await startHeadwall(s.characterId, undefined, s)); };

describe('Mission 06 saved and loaded', () => {
  it.each(ids.map((id, i) => [id, i] as const))('can be saved at %s and played on from there', async (id, i) => {
    await load(id); expect(r!.goal).toBe(id); const next = ids[i + 1]; playHeadwall(r!, { finale: 'release', optional: true }, next, id); run(r!.s, 1); expect(r!.goal).toBe(next ?? null); expect(r!.completed).toBe(!next);
    const back = copy(r!.s.serialize()), again = await startHeadwall(back.characterId, undefined, back); expect(again.goal).toBe(r!.goal); expect(again.s.story.world.serialize()).toEqual(r!.s.story.world.serialize()); expect([...again.s.parked]).toEqual([...r!.s.parked]); again.s.dispose();
  }, 60000);
  it.each([['hold_', { finale: 'hold' }, 'B'], ['close_', { finale: 'close', by: 'me' }, 'C'], ['lost_', { finale: 'close', by: 'me' }, 'C'], ['leave_', { finale: 'leave' }, 'C']] as [string, Plan6, string][])('ends the same from a save made in the last hour: %s', async (tag, plan, ending) => {
    await load(`${tag}m6_act`); playHeadwall(r!, plan, undefined, 'm6_act'); expect(r!.completed).toBe(true); const end = (await finishedSave(copy(r!.s.serialize()))), was = copy(SAVES[`${tag}finished`]); expect(end.campaign!.ending).toBe(ending); expect(outcomeOf(factsOf(end.world))).toEqual(outcomeOf(factsOf(was.world))); expect(end.campaign!.people).toEqual(was.campaign!.people);
  }, 60000);
  it('keeps the water moving if it is saved while the lake comes down', async () => {
    await load('leave_m6_act'); const { s } = r!; r!.at('head_phone', /my name/); for (let i = 0; i < 90 && !s.story.did('dam_gone'); i++) { if (i === 3) r!.go(6, -13.4); run(s, 1); } expect(s.story.did('dam_gone')).toBe(true); expect(s.story.did('water_done')).toBe(false);
    const back = copy(s.serialize()), again = await startHeadwall(back.characterId, undefined, back); run(again.s, 45); expect(again.s.story.did('lake_lost')).toBe(true); expect(again.goal).toBe('m6_dawn'); again.s.dispose();
  }, 60000);
  it.each(['coda', 'hold_coda', 'close_coda', 'lost_coda', 'leave_coda'])('goes on into the morning after: %s', async (name) => {
    const s = copy(SAVES[name]); r = await startCoda(s); playCoda(r, true, 'coda_village'); const back = copy(r.s.serialize()); r.s.dispose(); r = await startCoda(back); expect(r.goal).toBe('coda_village'); playCoda(r, true, undefined, 'coda_village'); expect(r.completed).toBe(true); expect(r.s.serialize().campaign!.ending).toBe(s.campaign!.ending);
  }, 60000);
});
