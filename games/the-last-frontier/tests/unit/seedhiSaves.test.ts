import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { POINT_OF_NO_RETURN } from '../../src/data/missions/mission05Package';
import { finishedSave } from '../../src/game/core/Simulation';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import { run } from './helpers';
import { fightOver, type MissionRun } from './missionRun';
import { OPEN, playSeedhi, startSeedhi } from './seedhiRun';

let r: MissionRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const SAVES = JSON.parse(readFileSync(new URL('../fixtures/point-of-no-return-0.10.0.json', import.meta.url), 'utf8')) as Record<string, SaveGame>, copy = (v: unknown) => parseSave(JSON.parse(JSON.stringify(v)))!, load = async (n: string) => (r = await startSeedhi('rohan', undefined, copy(SAVES[n])));

describe('Mission 05 saved and loaded', () => {
  it.each(POINT_OF_NO_RETURN.def.objectives.map((o, i) => [o.id, i] as const))('can be saved at %s and played on from there', async (id, i) => {
    await load(id); expect(r!.goal).toBe(id); const next = POINT_OF_NO_RETURN.def.objectives[i + 1]?.id; playSeedhi(r!, { way: 'road', chain: 'round', lamp: true }, next, id); run(r!.s, 1); expect(r!.goal).toBe(next ?? null); expect(r!.completed).toBe(!next);
    const back = copy(r!.s.serialize()), again = await startSeedhi('rohan', undefined, back); expect(again.goal).toBe(r!.goal); expect(again.s.story.world.serialize()).toEqual(r!.s.story.world.serialize()); expect([...again.s.parked], 'the snow lies where it fell').toEqual([...r!.s.parked]);
    for (const n of ['meher', 'arvind', 'suri', 'officer']) if (!again.s.combat.squad.get(n)) { const a = again.s.people.get(n)!, b = r!.s.people.get(n)!; expect(a.absent, n).toBe(b.absent); } again.s.dispose();
  }, 60000);
  it.each([['finished', undefined], ['home_finished', 'held'], ['ridge_finished', undefined]] as const)('carries %s into the campaign, once', async (name, certificate) => {
    const a = await finishedSave(copy(SAVES[name])), c = a.campaign!; expect(c.evidence.certificate).toBe(certificate); expect(c.completed.map((m) => m.id)).toContain('m05_point_of_no_return'); expect(c.completed).toHaveLength(5); expect((await finishedSave(copy(a))).campaign).toEqual(c);
  });
  it('knows who stayed with the people of Sonapani, and does not bring them up', async () => {
    await load('m5_find'); const { s } = r!; expect(s.story.decided('guard')).toBe('vikram'); expect(s.combat.squad.members.map((m) => m.who)).toEqual(['aditya']); expect(s.people.get('squad')!.absent).toBe(true);
  });
});
describe('Mission 05 the hard way', () => {
  it('lets the tunnel be held against them, and the wire is followed all the same', async () => {
    await load('m5_find'); playSeedhi(r!, {}, 'm5_mouth', 'm5_find'); const { s } = r!; r!.go(26, -122); fightOver(r!, POINT_OF_NO_RETURN, 'mouth', 60); expect(['fought', 'seen', 'unseen']).toContain(s.story.decided('mouth') ?? 'unseen');
    for (let i = 0; i < 100 && !s.story.did('wire_traced'); i++) run(s, 1); expect(s.story.did('wire_traced')).toBe(true); for (let i = 0; i < 60 && s.combat.contact; i++) run(s, 1); playSeedhi(r!, { warn: /Switch/ }, 'm5_suri', 'm5_relay'); expect(r!.goal).toBe('m5_suri');
  }, 90000);
  it('lets the camp be fought over, and goes on', async () => {
    await load('m5_find'); const { s } = r!; r!.go(-2, -104); r!.go(2, -98); fightOver(r!, POINT_OF_NO_RETURN, 'camp', 150); expect(s.story.decided('camp')).toBe('fought'); expect(s.story.did('camp_fought')).toBe(true); run(s, 14); playSeedhi(r!, { mouth: 'wait' }, undefined, 'm5_find'); expect(r!.completed).toBe(true);
  }, 90000);
  it('tells the guards at the tunnel what stands in the firing plan', async () => {
    r = await startSeedhi('vikram', { ...OPEN, has: [...OPEN.has!, 'firing_plan'], decided: { ...OPEN.decided, order: 'refused' } }); playSeedhi(r, { way: 'gallery', lamp: true, mouth: /four and six/ }, 'm5_relay'); expect(r.s.story.decided('mouth')).toBe('talked'); expect(r.s.story.did('shift_told')).toBe(true); expect(r.goal).toBe('m5_relay');
  }, 60000);
  it('leaves nobody a line that was never kept, and nobody a wall they cannot climb', async () => {
    r = await startSeedhi('nandita', { ...OPEN, decided: { ...OPEN.decided, stanzin: 'relieved', pant: 'arrested', order: 'obeyed', water: 'left' } }); const { s } = r, gone = (id: string) => s.interaction.get(id)!.disabled; playSeedhi(r, {}, 'm5_up');
    expect(gone('gauge_drive')).toBe(true); expect(gone('stair_rungs')).toBe(true); expect(gone('ice_wall')).toBe(false); expect(s.people.get('pant')!.absent).toBe(true); expect(s.people.get('sarita')!.absent).toBe(true); expect(s.mission.optionalState('lookout')).toBe('hidden'); expect(s.mission.optionalState('m5_drawing')).toBe('hidden');
  });
});
