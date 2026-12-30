import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { MISSION_02 } from '../../src/data/missions/mission02';
import { GHOST_SIGNAL } from '../../src/data/missions/mission02Package';
import { advance, factsOf } from '../../src/game/campaign/progress';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { finishedSave } from '../../src/game/core/Simulation';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import { GhostRun, playGhostSignal, type Plan } from './ghostRun';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8')) as Record<string, SaveGame>;
const SAVES = { ...read('saves-0.5.0.json'), ...read('old-saves.json') }, ALL = MISSION_02.objectives.map((o) => o.id);
let r: GhostRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const save = (g: GhostRun) => parseSave(JSON.parse(JSON.stringify(g.s.serialize())))!;

describe('what is decided in Mission 02', () => {
  const upTo = async (id: CharacterId, plan: Plan, from?: SaveGame) => { r = await GhostRun.start(id, from); playGhostSignal(r, plan); expect(r.done.filter((d) => ALL.includes(d))).toEqual(ALL); return r.s; };
  it('a frank report opens Sector\'s own book, a guarded one does not', async () => {
    const open = await upTo('vikram', { briefing: /frankly/ }), a = { trust: open.story.world.minds.sanyal.trust, intel: [...open.story.world.intel], text: GHOST_SIGNAL.epilogue!(factsOf(open.serialize().world)) }; r!.s.dispose();
    const shut = await upTo('vikram', { briefing: /guardedly/ }), b = { trust: shut.story.world.minds.sanyal.trust, intel: [...shut.story.world.intel], text: GHOST_SIGNAL.epilogue!(factsOf(shut.serialize().world)) };
    expect(a.trust).toBeGreaterThan(b.trust); const only = a.intel.filter((i) => !b.intel.includes(i)); expect(only.length, 'she tells more to whoever tells her').toBeGreaterThan(0); expect(a.text[0]).not.toBe(b.text[0]);
  }, 60_000);
  it('calling in the witness brings the shot forward and puts Sector on his trail', async () => {
    const s = await upTo('aditya', { dar: /Call it in/ }); expect(s.story.decided('dar')).toBe('called'); expect(s.story.world.minds.sanyal.memories.some((m) => m.event === 'dar_called')).toBe(true); expect(s.story.world.minds.dar.trust).toBeLessThan(0); expect(s.serialize().campaign.completed).toHaveLength(1);
  }, 60_000);
  it('he can only stay hidden with a village that trusts the squad', async () => {
    r = await GhostRun.start('aditya'); expect(() => playGhostSignal(r!, { dar: /stays with us/ })).toThrow(/stays with us/); r.s.dispose(); r = null;
    const kept = Object.values(SAVES).find((s) => s.mission.finished && s.world?.decisions.elder === 'promised' && !s.world.events.includes('aimed_at_elder'))!; expect(kept, 'a finished campaign in which Dhanraj was promised something').toBeDefined();
    const from = advance(await finishedSave(parseSave(kept)!), GHOST_SIGNAL), s = await upTo(from.characterId, { dar: /stays with us/ }, from); expect(s.story.decided('dar')).toBe('sheltered'); expect(s.story.world.minds.sanyal.memories.some((m) => m.event.startsWith('dar_')), 'nobody has told her').toBe(false);
  }, 60_000);
});

describe('saves of Mission 02', () => {
  it('can be made and loaded before every objective', async () => {
    let from: SaveGame | undefined; const plan: Plan = { phone: /Bend Nine/, yard: /soldier/, optional: true };
    for (let i = 1; i <= ALL.length; i++) {
      r = await GhostRun.start('rohan', from); expect(r.goal).toBe(ALL[i - 1]); if (from) { const again = save(r); expect([again.world, again.campaign, again.mission, again.discovered]).toEqual([from.world, from.campaign, from.mission, from.discovered]); }
      const only = r.goal!; r.done.length = 0; playGhostSignal(r, plan, ALL[i] ?? 'end', only); expect(r.done, only).toContain(only); from = save(r); expect(from.mission.index).toBe(Math.min(i, ALL.length - 1)); r.s.dispose(); r = null;
    }
    expect(from!.mission.finished).toBe(true); expect(from!.campaign.completed).toHaveLength(1);
  }, 90_000);
  it.each(Object.keys(SAVES).filter((n) => SAVES[n].mission.finished))('follows on from %s', async (name) => {
    const old = await finishedSave(parseSave(SAVES[name])!), from = advance(old, GHOST_SIGNAL); expect(parseSave(JSON.parse(JSON.stringify(from)))).toEqual(JSON.parse(JSON.stringify(from)));
    r = await GhostRun.start(from.characterId, from); expect(r.goal).toBe('m2_brief'); expect(r.s.pkg).toBe(GHOST_SIGNAL); playGhostSignal(r, {}, 'm2_trail'); const s = save(r); expect(s.world!.intel).toEqual(expect.arrayContaining(old.world!.intel)); expect(s.world!.decisions).toMatchObject(old.world!.decisions); expect(s.campaign.completed).toEqual(old.campaign.completed); expect(s.campaign.evidence).toMatchObject(old.campaign.evidence);
  }, 30_000);
});
