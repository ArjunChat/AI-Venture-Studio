import 'fake-indexeddb/auto';
import { expect } from 'vitest';
import { FIRST_MISSION, missionById } from '../../src/data/campaign/missions';
import { outcomeOf, type Outcome } from '../../src/data/campaign/rules';
import { advance, factsOf, nextMission } from '../../src/game/campaign/progress';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { finishedSave, Simulation } from '../../src/game/core/Simulation';
import { SaveManager, type SaveGame } from '../../src/game/save/SaveManager';
import { playCoda } from './codaRun';
import { type Plan4, playDevgarh } from './devgarhRun';
import { type Plan, playGhostSignal } from './ghostRun';
import { type Plan6, playHeadwall } from './headwallRun';
import { run } from './helpers';
import { MissionRun } from './missionRun';
import { playMission } from './playMission';
import { type Plan5, playSeedhi } from './seedhiRun';
import { type Plan3, playStation } from './stationRun';

export interface Campaign { two?: Plan; three?: Plan3; four?: Plan4; five?: Plan5; six: Plan6; /** Another way to end it, tried in a replay. */ instead: Plan6['finale']; ends: Partial<Outcome>; coda: 'coda_valley' | 'coda_buried' }
const PLAY = [['m02_ghost_signal', 'two', playGhostSignal], ['m03_forgotten_station', 'three', playStation], ['m04_lines_of_trust', 'four', playDevgarh], ['m05_point_of_no_return', 'five', playSeedhi], ['m06_the_last_frontier', 'six', playHeadwall]] as const;
/** When it was written is the only thing in which two copies of one moment may differ. */
const same = (s: SaveGame | null) => ({ ...s, savedAt: 0 });

/**
 * One campaign from the first step of Mission 01 to the last word of the epilogue, kept in a real store.
 * At every boundary the game is closed and opened again. At the end every mission is replayed on the side, and the campaign must not have moved.
 */
export async function playCampaign(who: CharacterId, name: string, c: Campaign) {
  const store = `matrix-${who}-${name}`; let keep = new SaveManager(store); const reopen = () => { keep = new SaveManager(store); };
  const fresh = await Simulation.create(who); await keep.begin(fresh.serialize()); fresh.dispose();
  let first: SaveGame | null = null; await playMission(who, (s) => { first = s.serialize(); }); await keep.saveGame(first!);
  let proof: Record<string, unknown> = {}, known: string[] = [];
  /** Closes the finished mission, opens it again and goes on, as the button at the end does. */
  const on = async (id: string) => {
    const end = await keep.loadGame(); reopen(); const again = await keep.loadGame(); expect(again, `${id}: the end is there after closing the game`).toEqual(end); expect(again!.mission.finished).toBe(true);
    const done = await finishedSave(again!), next = nextMission(done.mission.missionId, done.world)!; expect(next.def.id).toBe(id); const save = advance(done, next); await keep.begin(save, done);
    reopen(); const begun = (await keep.loadGame())!; expect(begun.mission).toMatchObject({ missionId: id, index: 0, finished: false }); expect(await keep.loadStart(id)).toEqual(begun); expect(await keep.loadCheckpoint()).toEqual(begun);
    for (const [k, v] of Object.entries(done.world!.decisions)) expect(begun.world!.decisions[k as never], `${k} is still decided in ${id}`).toBe(v);
    for (const k of Object.keys(proof)) expect(begun.campaign.evidence[k as never], `evidence ${k} is still accounted for in ${id}`).toBeDefined(); for (const k of known) expect(begun.world!.intel, `${k} is still known in ${id}`).toContain(k); proof = begun.campaign.evidence; known = begun.world!.intel;
    return { next, save: begun };
  };
  for (const [id, key, play] of PLAY) {
    const { next, save } = await on(id), r = await MissionRun.begin(next, who, save); expect(r.s.campaign.serialize(), `${id} begins as it was saved`).toEqual(save.campaign); (play as (r: MissionRun, p: unknown) => void)(r, c[key] ?? {}); if (!r.completed) throw new Error(`${id} stopped at ${r.goal}`); await keep.saveGame(r.s.serialize()); r.s.dispose();
  }
  const end = await finishedSave((await keep.loadGame())!), o = outcomeOf(factsOf(end.world))!; expect(o).toMatchObject(c.ends); expect(end.campaign.ending).toBe(o.ending); expect(end.campaign.completed.map((m) => m.id)).toEqual([FIRST_MISSION.def.id, ...PLAY.map((p) => p[0])]);
  if (c.six.finale === 'close' && c.six.by === 'me') expect(end.campaign.people[who]).toBe({ walked: first!.campaign.people[who], hurt: 'hurt', lost: 'lost' }[o.door!]);
  const last = await on(c.coda), r = await MissionRun.begin(last.next, last.save.characterId, last.save); expect(last.save.characterId === who).toBe(o.door !== 'lost'); playCoda(r); expect(r.completed).toBe(true); await keep.saveGame(r.s.serialize()); r.s.dispose(); reopen(); const over = (await keep.loadGame())!; expect(nextMission(c.coda, over.world)).toBeNull(); expect(over.campaign.ending).toBe(o.ending);

  // --- replays ---
  const ids = [FIRST_MISSION.def.id, ...PLAY.map((p) => p[0]), c.coda], campaign = async () => ({ save: same(await keep.loadGame()), checkpoint: same(await keep.loadCheckpoint()), starts: await Promise.all(ids.map((i) => keep.loadStart(i))) }), before = await campaign(); expect(before.starts.every(Boolean)).toBe(true);
  for (const id of ids) {
    const from = (await keep.loadStart(id))!, pkg = missionById(id)!; expect(from.world?.decisions.finale !== undefined, `${id} begins without what was decided in it`).toBe(id === c.coda);
    const s = await Simulation.create(from.characterId, {}, from, undefined, 'regular', undefined, true); expect(s.pkg).toBe(pkg); run(s, 2); s.story.apply({ decide: { junction: 'passed' } }); const v = s.serialize(); expect(v.replay).toBe(true); await keep.begin(v); await keep.saveGame(v); await keep.saveCheckpoint(v); s.dispose();
    reopen(); expect((await keep.loadReplay())!.mission.missionId).toBe(id); expect(await campaign(), `a replay of ${id} leaves the campaign alone`).toEqual(before);
  }
  const six = (await keep.loadStart('m06_the_last_frontier'))!, q = await MissionRun.begin(missionById('m06_the_last_frontier')!, who, { ...six, replay: true }); playHeadwall(q, { finale: c.instead }); expect(q.completed).toBe(true); const other = q.s.serialize(); q.s.dispose();
  await keep.saveGame(other); expect(await keep.finishReplay(other)).toBe(true); expect((await keep.loadReplays()).m06_the_last_frontier.world!.decisions.finale).toBe(c.instead); expect(await campaign(), 'another ending in a replay leaves the campaign its own').toEqual(before);
}
