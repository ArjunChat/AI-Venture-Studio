import 'fake-indexeddb/auto';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { openDB } from 'idb';
import { afterEach, describe, expect, it } from 'vitest';
import { CAMPAIGN } from '../../src/data/campaign/missions';
import { SILENT_VALLEY } from '../../src/data/levels/silentValley';
import type { MissionPackage } from '../../src/game/missions/MissionPackage';
import { getLayout, getNav, Simulation } from '../../src/game/core/Simulation';
import { forgetLevel, levelOf } from '../../src/game/world/Level';
import { migrate } from '../../src/game/save/migrate';
import { parseSave, SAVE_VERSION, SaveManager, type SaveGame } from '../../src/game/save/SaveManager';
import { getTerrain } from '../../src/game/world/terrainData';
import { face, makeSim, run, walkTo } from './helpers';
import { EAST, SECOND } from './secondMission';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8'));
const text = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 24), bytes = (a: ArrayBufferView) => createHash('sha256').update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)).digest('hex').slice(0, 24);
type Raw = SaveGame & { version: number }; const NOW = read('saves-0.5.0.json') as Record<string, Raw>, OLD = read('old-saves.json') as Record<string, Raw>;
let sim: Simulation | null = null; afterEach(() => { sim?.dispose(); sim = null; });

describe('the Silent Valley as a level', () => {
  it('has exactly the ground, buildings and paths of version 0.5.0', () => {
    const t = getTerrain(), l = getLayout(), was = read('silent-valley-0.5.0.json');
    expect({ heights: bytes(t.heights), road: bytes(t.road), dirt: bytes(t.dirt), forest: bytes(t.forest), roads: text(t.roads), colliders: text(l.colliders), n: l.colliders.length, trees: text(l.trees), rocks: text(l.rocks), props: text(l.props), wires: text(l.wires), coils: text(l.coils), prints: text(l.footprints), doors: text(l.builder.doors), signs: text(l.builder.signs), geo: text(l.builder.geometries().map((g) => [g.cluster, g.mat, bytes(g.geometry.getAttribute('position').array as Float32Array)])), nav: bytes(getNav().blocked) })
      .toEqual(Object.fromEntries(Object.entries(was).filter(([k]) => k !== 'far')));
  });
  it('is worked out once, and again after it was let go', () => { const a = levelOf(SECOND.level); expect(levelOf(SECOND.level)).toBe(a); forgetLevel(SECOND.level); expect(levelOf(SECOND.level)).not.toBe(a); expect(levelOf(SILENT_VALLEY).terrain).toBe(getTerrain()); });
});

describe('a mission that has nothing to do with the Silent Valley', () => {
  const start = async () => (sim = await Simulation.create('rohan', {}, undefined, undefined, 'regular', SECOND));
  it('runs on its own ground, with its own people and limits', async () => {
    const s = await start(); run(s, 0.5); expect(s.level.def.name).toBe('Test Plateau'); expect([...s.people.keys()]).toEqual(['squad', 'fourth']); expect(s.player.pos.x).toBeCloseTo(0, 1); expect(s.player.pos.z).toBeCloseTo(60, 1); expect(s.player.pos.y).toBeCloseTo(50, 0);
    expect(s.combat.squad.active, 'the companions are there from the start').toBe(true); expect(s.story.gathering).toBe(false);
    s.player.teleport(0, 68); s.player.yaw = Math.PI; run(s, 4, { z: -1, sprint: true }); expect(s.player.pos.z, 'the edge of this level, not of the valley').toBeLessThan(73);
  });
  it('keeps two groups of opponents apart', async () => {
    const s = await start(); run(s, 0.2); expect(s.combat.enemies.list.map((e) => e.id)).toEqual(['west_man', 'east_man']);
    s.player.teleport(40, 10); run(s, 0.3); expect(s.narrative.flags.has('east_noticed')).toBe(true); expect(s.narrative.flags.has('west_noticed')).toBe(false);
    s.combat.health.hurt('east_man', 1); s.combat.emit({ type: 'hurt', id: 'east_man', amount: 1 } as never); s.encounter.update(0.02); expect(s.encounter.was(EAST, 'fought')).toBe(true); expect([...s.narrative.flags].some((f) => f.startsWith('west') || f.startsWith('junction'))).toBe(false);
    s.mission.handle({ type: 'inspect', object: 'east_list' }); expect(s.encounter.outcomeOf(EAST)).toBe('fought'); expect(s.encounter.summary().map((o) => o.id)).toEqual(['east']);
  });
  it('can be walked to its end, and saved and loaded with the campaign', async () => {
    (CAMPAIGN as MissionPackage[]).push(SECOND);
    try {
      const s = await start(); expect(walkTo(s, 0, -58, 2)).toBe(true); run(s, 0.3); expect(s.mission.finished).toBe(true); expect(s.campaign.finished('test_mission')).toBe(true);
      const g = parseSave(JSON.parse(JSON.stringify(s.serialize())))!; expect(g.campaign.mission).toBe('test_mission'); const r = await Simulation.create('rohan', {}, g); expect(r.pkg).toBe(SECOND); expect(r.mission.finished).toBe(true); r.dispose();
      expect(parseSave({ ...g, player: { ...g.player, x: 120 } }), 'inside the valley, but outside this level').toBeNull();
    } finally { (CAMPAIGN as MissionPackage[]).pop(); }
    expect(parseSave({ ...sim!.serialize() }), 'a mission this version does not know').toBeNull();
  });
});

describe('saves from 0.5.0', () => {
  it('cover all four characters', () => expect(new Set(Object.values(NOW).map((s) => s.characterId)).size).toBe(4));
  it.each(Object.keys(NOW))('%s continues where it was, keeps every fact and can be finished', async (name) => {
    const raw = NOW[name], before = JSON.stringify(raw), save = parseSave(raw)!; expect(save.version).toBe(2); expect(JSON.stringify(raw), 'the old save is not touched').toBe(before);
    expect(save.player).toEqual({ ...raw.player, health: Math.max(1, raw.player.health) }); for (const k of ['world', 'combat', 'mission', 'flags', 'discovered', 'doors', 'customization', 'playSeconds'] as const) expect(save[k], k).toEqual(raw[k]);
    expect(save.campaign.completed).toEqual(raw.mission.finished ? [{ id: 'm01_silent_valley', at: raw.playSeconds }] : []);
    const s = (sim = await Simulation.create(save.characterId, {}, save)); expect(s.story.serialize()).toEqual(raw.world); expect(s.campaign.finished('m01_silent_valley')).toBe(raw.mission.finished); if (raw.mission.finished) return;
    s.player.teleport(104, -103); run(s, 0.3); s.player.teleport(113.2, -106.9); run(s, 0.4); face(s, 113.4, -108.5); expect(s.combat.contact).toBe(false); const i = s.beginInteraction()!; expect(i.target.id).toBe('relay_console'); for (const l of i.lines) s.hear(l, i.target); s.endInteraction(i.target); run(s, 1); expect(s.mission.finished).toBe(true); expect(s.campaign.finished('m01_silent_valley')).toBe(true);
  });
  it('become version 2 the same way as all sixteen older ones', () => { for (const raw of [...Object.values(NOW), ...Object.values(OLD)]) { const s = parseSave(raw)!; expect(s.campaign.mission).toBe('m01_silent_valley'); expect(s.campaign.villagers).toBe('devgarh'); expect(Object.values(s.campaign.people)).toEqual(['with_us', 'with_us', 'with_us', 'with_us']); expect(parseSave(JSON.parse(JSON.stringify(s)))).toEqual(s); } });
});

describe('the second save format', () => {
  it('refuses what it does not know', () => { expect(migrate({ version: SAVE_VERSION + 1 })).toBeNull(); expect(migrate({ version: 0 })).toBeNull(); expect(migrate({})).toBeNull(); expect(parseSave({ ...NOW['0.5.0-aditya-survey'], mission: { missionId: 'elsewhere', index: 0, finished: false } })).toBeNull(); });
  it('repairs a damaged campaign instead of losing the game', async () => {
    const good = parseSave(NOW['0.5.0-aditya-finished'])!, bad = parseSave({ ...good, campaign: { mission: 'x', completed: [{ id: 'nowhere' }, 7], people: { rohan: 'flying', vikram: 'hurt' }, villagers: 3, evidence: { list: 'held', other: 'eaten' }, ending: 'Z' } })!;
    expect(bad.campaign).toEqual({ ...good.campaign, people: { ...good.campaign.people, vikram: 'hurt' }, evidence: { list: 'held' } }); expect(parseSave({ ...good, campaign: undefined })!.campaign).toEqual(good.campaign);
  });
  it('remembers every conversation of a long campaign', () => { const good = parseSave(NOW['0.5.0-vikram-finished'])!, topics = Array.from({ length: 1500 }, (_, i) => `m04_topic_${i}`); expect(parseSave({ ...good, world: { ...good.world!, topics } })!.world!.topics).toEqual(topics); });
});

describe('what happens to the old file', () => {
  const store = async (name: string, o: Record<string, unknown>) => { const m = new SaveManager(name); await m.loadGame(); const db = await openDB(name, 1); for (const [k, v] of Object.entries(o)) await db.put('kv', v, k); return { m, get: (k: string) => db.get('kv', k) }; }, old = NOW['0.5.0-aditya-survey'], broken = { version: 1, characterId: 'nobody', player: 'broken' };
  it('is kept untouched, once, before anything is written over it', async () => {
    const { m, get } = await store('f1', { save: old }), r = await m.recover(); expect(r.trouble).toBeNull(); expect(await get('backup_v1')).toEqual(old); expect(await get('save'), 'reading changes nothing').toEqual(old);
    await m.saveGame(r.save!); expect((await get('save')).version).toBe(2); await m.recover(); expect(await get('backup_v1')).toEqual(old);
    const other = NOW['0.5.0-rohan-survey']; const db = await openDB('f1', 1); await db.put('kv', other, 'save'); await m.recover(); expect(await get('backup_v1'), 'the first one stays').toEqual(old);
  });
  it('gives way to the checkpoint when it is damaged, and is set aside', async () => { const { m, get } = await store('f2', { save: broken, checkpoint: old }), r = await m.recover(); expect(r.trouble).toBe('damaged'); expect(r.save).toEqual(parseSave(old)); expect(await get('unreadable')).toEqual(broken); });
  it('is reported when there is nothing to fall back on', async () => { const { m } = await store('f3', { save: broken }); expect(await m.recover()).toEqual({ save: null, trouble: 'damaged' }); });
  it('from a newer game is not mistaken for damage', async () => { const next = { ...old, version: 3 }, { m, get } = await store('f4', { save: next, checkpoint: old }); expect(await m.recover()).toEqual({ save: null, trouble: 'newer' }); expect(await get('unreadable')).toEqual(next); });
  it('is no trouble when there is none', async () => { expect(await new SaveManager('f5').recover()).toEqual({ save: null, trouble: null }); });
});

it('a new game starts a new campaign', async () => { const s = (sim = await makeSim('nandita')); expect(s.serialize().campaign).toEqual({ mission: 'm01_silent_valley', completed: [], evidence: {}, people: { aditya: 'with_us', nandita: 'with_us', rohan: 'with_us', vikram: 'with_us' }, villagers: 'devgarh', ending: null }); });
