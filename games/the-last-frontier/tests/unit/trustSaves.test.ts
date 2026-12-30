import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { LINES_OF_TRUST } from '../../src/data/missions/mission04Package';
import { finishedSave } from '../../src/game/core/Simulation';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import { playDevgarh, startDevgarh } from './devgarhRun';
import type { MissionRun } from './missionRun';
import { run } from './helpers';

let r: MissionRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const SAVES = JSON.parse(readFileSync(new URL('../fixtures/lines-of-trust-0.9.0.json', import.meta.url), 'utf8')) as Record<string, SaveGame>, copy = (v: unknown) => parseSave(JSON.parse(JSON.stringify(v)))!;

describe('Mission 04 saved and loaded', () => {
  it.each(LINES_OF_TRUST.def.objectives.map((o, i) => [o.id, i] as const))('can be saved at %s and played on from there', async (id, i) => {
    r = await startDevgarh('rohan', undefined, copy(SAVES[id])); expect(r.goal).toBe(id); const next = LINES_OF_TRUST.def.objectives[i + 1]?.id; playDevgarh(r, { yard: 'gate', road: 'talk', call: r.s.story.did('balbir_heard') ? /cousin/ : /somebody here/, guard: /Aditya|Vikram/ }, next, id); run(r.s, 1); expect(r.goal).toBe(next ?? null); expect(r.completed).toBe(!next);
    const back = copy(r.s.serialize()), again = await startDevgarh('rohan', undefined, back); expect(again.goal).toBe(r.goal); expect(again.s.story.world.serialize()).toEqual(r.s.story.world.serialize()); expect([...again.s.parked], 'the same lorries stand where they stood').toEqual([...r.s.parked]); again.s.dispose();
  }, 60000);
  it.each([['finished', 'school', 'held', 'held'], ['ridge_finished', 'ridge', undefined, undefined], ['home_finished', 'home', undefined, undefined]] as const)('carries %s into the campaign, once', async (name, where, order, report) => {
    const a = await finishedSave(copy(SAVES[name])), c = a.campaign!; expect(c.villagers).toBe(where); expect(c.evidence.written_order).toBe(order); expect(c.evidence.lepcha_report).toBe(report); expect(c.completed.map((m) => m.id)).toContain('m04_lines_of_trust'); expect(c.completed).toHaveLength(4); expect((await finishedSave(copy(a))).campaign).toEqual(c);
  });
});
