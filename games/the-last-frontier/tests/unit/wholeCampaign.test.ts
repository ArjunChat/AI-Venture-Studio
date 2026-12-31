import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { missionById } from '../../src/data/campaign/missions';
import { outcomeOf } from '../../src/data/campaign/rules';
import { advance, factsOf, nextMission } from '../../src/game/campaign/progress';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { finishedSave, Simulation } from '../../src/game/core/Simulation';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import { playCoda } from './codaRun';
import { type Plan4, playDevgarh } from './devgarhRun';
import { type Plan, playGhostSignal } from './ghostRun';
import { type Plan6, playHeadwall } from './headwallRun';
import { MissionRun } from './missionRun';
import { type Plan5, playSeedhi } from './seedhiRun';
import { type Plan3, playStation } from './stationRun';

/** Written by the released 0.5.0, long before there was a second mission. */
const OLD = JSON.parse(readFileSync(new URL('../fixtures/saves-0.5.0.json', import.meta.url), 'utf8')) as Record<string, SaveGame>, copy = (v: unknown) => parseSave(JSON.parse(JSON.stringify(v)))!;
interface Route { from?: string; two: Plan; three: Plan3; four: Plan4; five: Plan5; six: Plan6; ends: Partial<NonNullable<ReturnType<typeof outcomeOf>>>; as?: CharacterId; coda: string }
const ROUTES: [string, CharacterId, Route][] = [
  ['lets the lake down slowly', 'aditya', { from: '0.5.0-aditya-finished', two: { briefing: /frankly/ }, three: { way: 'tube', optional: true }, four: { optional: true, shelter: /school/, truth: /lake above/, guard: /cannot spare/ }, five: { show: /Show/, way: 'road', chain: 'round', works: 'certificate' }, six: { finale: 'release', optional: true }, ends: { ending: 'A', flood: false, people: 'safe' }, coda: 'coda_valley' }],
  ['holds the door that was shut in time', 'nandita', { two: { phone: /Bend Nine/, yard: /soldier/, optional: true }, three: { way: 'tube', optional: true }, four: { optional: true, shelter: /threshing/, guard: /Vikram/ }, five: { show: /Show/, way: 'gallery', works: 'crew' }, six: { finale: 'hold', optional: true }, ends: { ending: 'B', flood: false, people: 'safe' }, coda: 'coda_valley' }],
  ['shuts the door from the wrong side, and knows no way out', 'rohan', { from: '0.5.0-rohan-finished', two: { dar: /./ }, three: { way: 'bolt', stanzin: /Relieve/, pant: /arrest/, water: 'archive' }, four: { answer: /^Yes/, truth: /precaution/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'road', chain: 'round', works: 'crew', warn: /We cannot/ }, six: { finale: 'close', by: 'me' }, ends: { ending: 'C', flood: false, people: 'safe', door: 'lost' }, as: 'nandita', coda: 'coda_valley' }],
  ['leaves, and the valley empties', 'vikram', { from: '0.5.0-vikram-finished', two: { dar: /./ }, three: { way: 'tube', pant: /stay in this/ }, four: { shelter: /school/, truth: /precaution/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'road', chain: 'round', warn: /Switch/, works: 'certificate' }, six: { finale: 'leave' }, ends: { ending: 'C', flood: true, people: 'late' }, coda: 'coda_buried' }],
];
const PLAY = [['m02_ghost_signal', 'two', playGhostSignal], ['m03_forgotten_station', 'three', playStation], ['m04_lines_of_trust', 'four', playDevgarh], ['m05_point_of_no_return', 'five', playSeedhi], ['m06_the_last_frontier', 'six', playHeadwall]] as const;
/** Mission 01, for whoever has no old save of it. */
async function first(who: CharacterId) { const s = await Simulation.create(who, {}); s.story.apply({ decide: { first_question: 'kestrel', elder: 'patient', junction: 'unseen' } }); for (const e of [{ type: 'enter', location: 'fob' }, { type: 'talk', npc: 'officer' }, { type: 'inspect', object: 'briefing_table' }, { type: 'talk', npc: 'squad' }, { type: 'discover', location: 'village' }, { type: 'discover', location: 'forest' }, { type: 'enter', location: 'comms' }, { type: 'inspect', object: 'relay_console' }]) s.mission.handle(e as never); expect(s.mission.finished).toBe(true); const v = copy(s.serialize()); s.dispose(); return v; }

describe('the whole campaign, one save from beginning to end', () => {
  it.each(ROUTES)('%s', async (_, who, route) => {
    let save = route.from ? copy(OLD[route.from]) : await first(who); const starts: string[] = [];
    for (const [id, key, play] of PLAY) {
      const done = await finishedSave(save), next = nextMission(done.mission.missionId, done.world)!, was = JSON.stringify(done); expect(next.def.id).toBe(id); save = copy(advance(done, next)); expect(JSON.stringify(done), 'going on writes nothing into what is behind').toBe(was); starts.push(JSON.stringify(save));
      for (const [k, v] of Object.entries(done.world!.decisions)) expect(save.world!.decisions[k as never], `${k} is still decided in ${id}`).toBe(v);
      const r = await MissionRun.begin(next, who, save); (play as (r: MissionRun, p: unknown) => void)(r, route[key]); if (!r.completed) throw new Error(`${id} stopped at ${r.goal}`);
      save = copy(r.s.serialize()); r.s.dispose(); const again = await MissionRun.begin(next, who, copy(save)); expect(again.s.story.world.serialize(), `${id} loaded again`).toEqual(save.world); expect(again.s.serialize().campaign).toEqual(save.campaign); again.s.dispose();
    }
    const end = await finishedSave(save), o = outcomeOf(factsOf(end.world))!; expect(o).toMatchObject(route.ends); expect(end.campaign!.ending).toBe(o.ending); expect(end.campaign!.completed.map((m) => m.id)).toEqual(['m01_silent_valley', ...PLAY.map((p) => p[0])]); if (route.as) expect(end.campaign!.people[who]).toBe('lost');
    const coda = nextMission('m06_the_last_frontier', end.world)!; expect(coda.def.id).toBe(route.coda); expect(missionById(coda.def.id)).toBe(coda); const last = copy(advance(end, coda)); expect(last.characterId).toBe(route.as ?? who); const r = await MissionRun.begin(coda, last.characterId, last); playCoda(r); expect(r.completed).toBe(true); expect(nextMission(coda.def.id, r.s.serialize().world)).toBeNull(); r.s.dispose();
    // every chapter can be played again from its first minute, and what was decided there the first time is not in it yet
    starts.forEach((s, i) => { const v = JSON.parse(s) as SaveGame; expect(v.mission.missionId).toBe(PLAY[i][0]); expect(v.mission.index).toBe(0); expect(v.world!.decisions.finale).toBeUndefined(); });
  }, 170000);
});
