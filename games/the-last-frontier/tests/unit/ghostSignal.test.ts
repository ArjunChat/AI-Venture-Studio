import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { MISSION_02 } from '../../src/data/missions/mission02';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { parseSave } from '../../src/game/save/SaveManager';
import { GhostRun, playGhostSignal } from './ghostRun';
import { run } from './helpers';

const ALL = MISSION_02.objectives.map((o) => o.id), WHO: CharacterId[] = ['aditya', 'nandita', 'rohan', 'vikram'];
let r: GhostRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const save = (g: GhostRun) => parseSave(JSON.parse(JSON.stringify(g.s.serialize())))!;

describe('Mission 02 on foot', () => {
  it.each(WHO)('%s can play it from the road head to the headwall without a shot', async (id) => {
    r = await GhostRun.start(id); const falls: number[] = [], hurt = r.s.player.onFall; r.s.player.onFall = (n) => { falls.push(n); hurt(n); }; playGhostSignal(r); expect(falls, 'nobody is hurt by standing in a doorway').toEqual([]); expect(r.done).toEqual(ALL); expect(r.completed).toBe(true); expect(r.s.story.decided('yard')).toBe('unseen'); expect(r.s.story.decided('searchers')).toBe('passed'); expect(r.s.story.did('gunfire')).toBe(false); expect(r.s.story.did('first_shot')).toBe(true); expect(r.said.join(' ')).not.toMatch(/undefined|null|\[object/);
    expect(r.s.combat.enemies.list.every((e) => e.state !== 'incapacitated')).toBe(true);
  }, 60_000);
  it('the searchers can be sent home by telephone, and then the men at the door believe you', async () => {
    r = await GhostRun.start('nandita'); playGhostSignal(r, { phone: /Bend Nine/, yard: /soldier/, optional: true, briefing: /guardedly/, sent: /Keep it/ }); expect(r.done).toEqual(ALL);
    const s = r.s.story; expect([s.decided('searchers'), s.decided('yard'), s.decided('briefing'), s.decided('dar')]).toEqual(['talked', 'talked', 'guarded', 'clinic']); for (const o of ['searchers', 'yard', 'm2_water', 'm2_stores']) expect(r.s.mission.optionalState(o), o).toBe('done');
    const c = save(r).campaign; expect(c.evidence).toMatchObject({ long_tape: 'held', camp_set: 'held', search_sheet: 'held', gauge_paper: 'held', waybills: 'held' }); expect(c.completed.map((m) => m.id)).toEqual(['m02_ghost_signal']);
  }, 60_000);
  it('a wrong word on the telephone wakes them, and the recording sent early puts one more man at the door', async () => {
    r = await GhostRun.start('aditya'); playGhostSignal(r, { phone: /Thandi/, sent: /Send it now/ }, 'm2_settlement'); expect(r.s.story.decided('searchers')).toBeUndefined(); const lead = r.s.combat.enemies.get('search_lead')!; expect(lead.awareness).toBeGreaterThan(0.3); expect(lead.known).not.toBeNull();
    expect(r.s.combat.enemies.list.filter((e) => e.group === 'yard' || e.id === 'yard_driver').length === 0 || r.s.combat.enemies.get('yard_driver')).toBeTruthy(); expect(r.s.story.decided('sent')).toBe('now');
  }, 60_000);
  it('the men at the door believe a paper, not a claim', async () => {
    const at = JSON.parse(readFileSync(new URL('../fixtures/ghost-signal-0.7.0.json', import.meta.url), 'utf8')).m2_survivor;
    for (const sheet of [false, true]) {
      r = await GhostRun.start('rohan', at); r.s.player.teleport(-25.6, -78.2); r.quiet = true; run(r.s, 1); if (sheet) r.s.story.learn(['search_sheet']); r.use('yard_wall', /soldier/); run(r.s, 6); const men = r.s.combat.enemies.list.filter((e) => e.id.startsWith('yard'));
      expect(r.s.story.decided('yard')).toBe(sheet ? 'talked' : undefined); expect(men.every((e) => e.state === (sheet ? 'retreating' : e.state))).toBe(true); expect(men.some((e) => e.state === 'patrol')).toBe(false); if (!sheet) { expect(men.some((e) => e.known)).toBe(true); r.s.dispose(); }
    }
  }, 60_000);
  it('the herders\' bell draws somebody away from the ford', async () => {
    r = await GhostRun.start('rohan'); playGhostSignal(r, {}, 'm2_settlement'); const at = () => Object.fromEntries(r!.s.combat.enemies.list.map((e) => [e.id, [e.pos.x, e.pos.z]])), before = at(); r.go(60, 18); r.go(0, 16); r.at('bridge_bell'); const near = () => Math.min(...r!.s.combat.enemies.list.filter((e) => e.group === 'searchers').map((e) => Math.hypot(e.pos.x + 10, e.pos.z + 8))), was = near(); for (let i = 0; i < 3600; i++) r.s.fixedUpdate({ x: 0, z: 0, sprint: false, jump: false, crouch: true }, 1 / 60); expect(near(), JSON.stringify([before, at()])).toBeLessThan(was - 8);
  }, 60_000);
});
