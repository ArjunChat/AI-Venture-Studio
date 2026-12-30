import { readFileSync } from 'node:fs';
import { run } from './helpers';
import { afterEach, describe, expect, it } from 'vitest';
import { FORGOTTEN_STATION } from '../../src/data/missions/mission03Package';
import { finishedSave } from '../../src/game/core/Simulation';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import { playStation, StationRun } from './stationRun';

let r: StationRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const SAVES = JSON.parse(readFileSync(new URL('../fixtures/forgotten-station-0.8.0.json', import.meta.url), 'utf8')) as Record<string, SaveGame>, copy = (v: unknown) => parseSave(JSON.parse(JSON.stringify(v)))!;

describe('Mission 03 saved and loaded', () => {
  it.each(FORGOTTEN_STATION.def.objectives.map((o, i) => [o.id, i] as const))('can be saved at %s and played on from there', async (id, i) => {
    r = await StationRun.start('rohan', copy(SAVES[id])); expect(r.goal).toBe(id); const next = FORGOTTEN_STATION.def.objectives[i + 1]?.id; playStation(r, {}, next, id); run(r.s, 1); expect(r.goal).toBe(next ?? null); expect(r.completed).toBe(!next);
    const back = copy(r.s.serialize()), again = await StationRun.start('rohan', back); expect(again.goal).toBe(r.goal); expect([...again.s.water.values()].map((v) => +v.toFixed(1))).toEqual([...r.s.water.values()].map((v) => +v.toFixed(1))); expect(again.s.story.world.serialize()).toEqual(r.s.story.world.serialize()); again.s.dispose();
  }, 60000);
  it('carries what was decided into the campaign, once', async () => { const a = await finishedSave(copy(SAVES.finished)), b = await finishedSave(copy(SAVES.archive_finished)); expect(a.campaign?.evidence.three_warnings).toBe('lost'); expect(b.campaign?.evidence.three_warnings).toBe('held'); expect(b.campaign?.completed.map((c) => c.id)).toContain('m03_forgotten_station'); expect((await finishedSave(copy(b))).campaign).toEqual(b.campaign); });
});
