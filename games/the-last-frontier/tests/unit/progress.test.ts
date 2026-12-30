import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { openDB } from 'idb';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addMission, CAMPAIGN, CAMPAIGN_LENGTH } from '../../src/data/campaign/missions';
import { band, PEOPLE, settle } from '../../src/data/story/people';
import { advance, nextMission } from '../../src/game/campaign/progress';
import { finishedSave, Simulation } from '../../src/game/core/Simulation';
import { parseSave, SaveManager, type SaveGame } from '../../src/game/save/SaveManager';
import { run, walkTo } from './helpers';
import { SECOND } from './secondMission';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8')) as Record<string, SaveGame>;
const NOW = read('saves-0.5.0.json'), OLD = read('old-saves.json'), done = Object.entries({ ...NOW, ...OLD }).filter(([, s]) => s.mission.finished), M1 = 'm01_silent_valley';
let sim: Simulation | null = null, remove = () => {}; beforeEach(() => { remove = addMission(SECOND, M1); }); afterEach(() => { sim?.dispose(); sim = null; remove(); });
const json = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe('the next mission', () => {
  it('follows in order and ends with what is built', () => { expect(nextMission(M1)).toBe(SECOND); expect(nextMission('test_mission')?.def.id).toBe('m02_ghost_signal'); expect(nextMission('nowhere')).toBeNull(); remove(); expect(nextMission(M1)?.def.id).toBe('m02_ghost_signal'); CAMPAIGN.forEach((m, i) => expect(nextMission(m.def.id), `after ${m.def.id}`).toBe(CAMPAIGN[i + 1] ?? null)); expect(CAMPAIGN.map((m) => m.def.code)).toEqual(CAMPAIGN.map((_, i) => `MISSION 0${i + 1}`)); expect(CAMPAIGN_LENGTH).toBe(6); remove = () => {}; });
  it.each(done.map(([n]) => n))('begins from %s with every fact and none of the old place', async (name) => {
    const old = await finishedSave(parseSave({ ...NOW, ...OLD }[name])!), before = json(old), s = advance(old, SECOND, 5); expect(json(old), 'the finished save is not touched').toEqual(before);
    expect(parseSave(json(s)), 'it is a sound save').toEqual(json(s)); expect(s.mission).toEqual({ missionId: 'test_mission', index: 0, finished: false }); expect(s.campaign.mission).toBe('test_mission'); expect(s.campaign.completed).toEqual(old.campaign.completed); expect(s.campaign.completed.map((c) => c.id)).toEqual([M1]); expect(s.campaign.evidence.kestrel_recording).toBeDefined();
    for (const k of ['events', 'intel', 'topics', 'decisions', 'places', 'outcomes', 'status', 'talks', 'bonds'] as const) expect(s.world![k], k).toEqual(old.world![k]);
    for (const p of PEOPLE.filter((p) => old.world!.minds[p])) { const a = old.world!.minds[p], b = s.world!.minds[p]; expect(b.memories).toEqual(a.memories); expect(band(b.trust), `${p} does not change their mind overnight`).toBe(band(a.trust)); expect(b.mood).toBe('neutral'); }
    expect([s.playSeconds, s.characterId, s.customization]).toEqual([old.playSeconds, old.characterId, old.customization]); expect(s.discovered).toEqual([]); expect(s.doors).toBeUndefined(); expect(s.combat!.enemies).toEqual({});
    sim = await Simulation.create(s.characterId, {}, s); run(sim, 0.3); expect(sim.pkg).toBe(SECOND); expect(sim.player.pos.y, 'on the ground of the new level').toBeCloseTo(50, 0); expect(sim.player.health).toBe(100); expect(sim.campaign.finished(M1)).toBe(true); expect([...sim.story.world.intel]).toEqual(old.world!.intel); expect(Object.fromEntries(sim.story.world.decisions)).toEqual(old.world!.decisions); expect(sim.combat.squad.active).toBe(true);
  });
  it('can be finished, and then both are done', async () => {
    const s = (sim = await Simulation.create('rohan', {}, advance(await finishedSave(parseSave(NOW['0.5.0-rohan-finished'])!), SECOND))); expect(walkTo(s, 0, -58, 2)).toBe(true); run(s, 0.3); const g = parseSave(json(s.serialize()))!;
    expect(g.campaign.completed.map((c) => c.id)).toEqual([M1, 'test_mission']); expect(g.campaign.completed[1].at).toBeGreaterThan(g.campaign.completed[0].at); expect(g.campaign.evidence.kestrel_recording, 'what the first mission proved is still there').toBeDefined();
  });
  it('may ask what happened and begin differently', async () => {
    const from = await finishedSave(parseSave(NOW['0.5.0-aditya-finished'])!), seen: unknown[] = [], pkg = { ...SECOND, enter: (c: Parameters<NonNullable<typeof SECOND.enter>>[0]) => { seen.push(c.finished(M1), c.has('kestrel_message'), c.decided('recording'), c.proof('kestrel_recording'), c.did('relay_reached'), c.place('relay'), c.said('nothing'), c.villagers); return { spawn: { x: 10, z: 40, yaw: 1 } }; } };
    expect(advance(from, pkg).player).toMatchObject({ x: 10, z: 40, yaw: 1 }); expect(seen).toEqual([true, true, from.world!.decisions.recording, from.campaign.evidence.kestrel_recording, true, 'reached', false, 'devgarh']);
  });
  it('is not reached from an unfinished one', () => expect(() => advance(parseSave(NOW['0.5.0-aditya-survey'])!, SECOND)).toThrow());
  it('keeps trust in its band for every value', () => { for (let t = -100; t <= 100; t += 0.5) expect(band(settle(t)), `${t}`).toBe(band(t)); expect(settle(100)).toBeCloseTo(92); });
});

describe('evidence', () => {
  it('follows from what was found and what was said about it', async () => {
    const f = SILENT.leave!, facts = (intel: string[], topics: string[] = [], recording?: string) => f({ has: (i) => intel.includes(i), did: () => false, decided: ((d: string) => (d === 'recording' ? recording : undefined)) as never, place: () => undefined, said: (t) => topics.includes(t) }).evidence;
    expect(facts([])).toEqual({}); expect(facts(['calendar'])).toEqual({ junction_list: 'held' }); expect(facts(['calendar'], ['told_calendar'])).toEqual({ junction_list: 'given' });
    expect(facts(['kestrel_message'])).toEqual({ kestrel_recording: 'held' }); for (const [d, v] of [['officer', 'given'], ['squad', 'given'], ['nobody', 'held']]) expect(facts(['kestrel_message'], [], d)).toEqual({ kestrel_recording: v });
  });
  it('is written into the save as it is found and survives being loaded', async () => { const s = (sim = await Simulation.create('nandita')); expect(s.serialize().campaign.evidence).toEqual({}); s.story.inspected('junction_ledger'); const g = parseSave(json(s.serialize()))!; expect(g.campaign.evidence).toEqual({ junction_list: 'held' }); const r = await Simulation.create('nandita', {}, g); expect(r.serialize().campaign).toEqual(g.campaign); r.dispose(); });
});
const SILENT = CAMPAIGN[0];

describe('what is stored', () => {
  const all = async (name: string) => { const db = await openDB(name, 1), keys = (await db.getAllKeys('kv')) as string[]; return Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await db.get('kv', k)]))); };
  const base = parseSave(NOW['0.5.0-aditya-finished'])!, mark = (s: SaveGame): SaveGame => ({ ...s, replay: true });
  it('at the beginning of a mission is one step', async () => {
    const m = new SaveManager('p1'), from = await finishedSave(base), next = advance(from, SECOND); await m.begin(from); await m.begin(next, from); const a = await all('p1');
    expect(Object.keys(a).sort()).toEqual(['before', 'checkpoint', `start:${M1}`, 'save', 'start:test_mission'].sort()); expect(a.save).toEqual(a.checkpoint); expect(a.before).toEqual(from); expect(await m.loadStart('test_mission')).toEqual(json(next)); expect(await m.loadStart('elsewhere')).toBeNull();
  });
  it('of a last campaign goes when a new one begins, and settings stay', async () => {
    const m = new SaveManager('p2'); await m.saveSettings({ a: 1 }); await m.begin(advance(await finishedSave(base), SECOND), base); await m.begin(mark(base)); await m.finishReplay(mark(base)); await m.begin(base); expect(Object.keys(await all('p2')).sort()).toEqual(['checkpoint', 'save', 'settings', `start:${M1}`].sort());
  });
  it('of a replay never touches the campaign', async () => {
    const m = new SaveManager('p3'); await m.begin(base); const before = await all('p3'), r = mark(parseSave(NOW['0.5.0-aditya-survey'])!);
    await m.begin(r); await m.saveGame(r); await m.saveCheckpoint(r); await m.finishReplay(mark(base)); const after = await all('p3'); for (const k of Object.keys(before)) expect(after[k], k).toEqual(before[k]);
    expect((await m.loadGame())!.replay).toBeUndefined(); expect((await m.loadCheckpoint())!.replay).toBeUndefined(); expect((await m.loadReplay())!.replay).toBe(true); expect((await m.loadCheckpoint(true))!.replay).toBe(true); expect(Object.keys(await m.loadReplays())).toEqual([M1]);
    await m.dropReplay(); expect(await m.loadReplay()).toBeNull(); expect(Object.keys(await m.loadReplays()), 'the result stays').toEqual([M1]); expect((await m.recover()).save).toEqual(await m.loadGame());
  });
  it('in the wrong place is not believed', async () => { const m = new SaveManager('p4'); await m.loadGame(); const db = await openDB('p4', 1); await db.put('kv', mark(base), 'save'); await db.put('kv', base, 'replay'); await db.put('kv', { x: base, [M1]: base }, 'replay_done'); expect(await m.loadGame()).toBeNull(); expect(await m.loadReplay()).toBeNull(); expect(await m.loadReplays()).toEqual({}); expect(await m.finishReplay(base)).toBe(false); });
  it('falls back to the beginning of the mission when nothing else can be read', async () => { const m = new SaveManager('p5'), next = advance(await finishedSave(base), SECOND); await m.begin(base); await m.begin(next, base); const db = await openDB('p5', 1); await db.put('kv', { version: 2 }, 'save'); await db.put('kv', { version: 2 }, 'checkpoint'); expect(await m.recover()).toEqual({ save: json(next), trouble: 'damaged' }); });
});

it('a replay is marked from its first step and stays marked when it is loaded', async () => {
  const s = (sim = await Simulation.create('vikram', {}, undefined, undefined, 'regular', undefined, true)); run(s, 0.2); const g = parseSave(json(s.serialize()))!; expect(g.replay).toBe(true); const r = await Simulation.create('vikram', {}, g); expect(r.serialize().replay).toBe(true); r.dispose();
  const c = await Simulation.create('vikram'); expect('replay' in c.serialize()).toBe(false); c.dispose();
});
