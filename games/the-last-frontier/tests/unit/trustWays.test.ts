import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { LINES_OF_TRUST } from '../../src/data/missions/mission04Package';
import { REST } from '../../src/data/missions/mission04Story';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import { HONEST, playDevgarh, startDevgarh } from './devgarhRun';
import { DT, run } from './helpers';
import type { MissionRun } from './missionRun';

let r: MissionRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const SAVES = JSON.parse(readFileSync(new URL('../fixtures/lines-of-trust-0.9.0.json', import.meta.url), 'utf8')) as Record<string, SaveGame>, load = async (n: string) => (r = await startDevgarh('rohan', undefined, parseSave(JSON.parse(JSON.stringify(SAVES[n])))!));
/** Fights the way a player does: aims at whoever can be seen and fires, until it is over or time is up. */
function fight(m: MissionRun, id: 'depot' | 'river_road', seconds: number) {
  const { s } = m, mine = LINES_OF_TRUST.encounters.find((e) => e.id === id)!.crew.map((c) => c.id); s.combat.health.get('player')!.health = 100; run(s, DT, { select: 'primary' } as never); run(s, 1);
  for (let t = 0; t < seconds && !s.story.decided(id); t++) {
    const p = s.player, eye = () => ({ x: p.pos.x, y: p.pos.y + p.eye, z: p.pos.z }), foes = s.combat.enemies.list.filter((e) => mine.includes(e.id) && e.active).sort((a, b) => Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) - Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z)), foe = foes.find((e) => s.combat.shots.clear(eye(), { x: e.pos.x, y: e.pos.y + 1.2, z: e.pos.z })) ?? foes[0]; if (!foe) { run(s, 1); continue; }
    s.combat.health.get('player')!.health = Math.max(60, s.combat.health.get('player')!.health);
    run(s, 0.5, { aim: true }, () => aim()); run(s, 0.5, { aim: true, fire: t % 2 === 0 }, () => aim());
    function aim() { const e = eye(); p.yaw = Math.atan2(e.x - foe!.pos.x, e.z - foe!.pos.z); p.pitch = Math.atan2(foe!.pos.y + 1.15 - e.y, Math.hypot(foe!.pos.x - e.x, foe!.pos.z - e.z)); }
  }
}
describe('Mission 04 the hard way', () => {
  it('lets both places be fought over, and the town remembers it', async () => {
    await load('m4_depot'); const { s } = r!, st = s.story; r!.go(20, 101); r!.go(29.5, 101.6); fight(r!, 'depot', 150); expect(st.decided('depot')).toBe('fought'); expect(st.did('depot_fought')).toBe(true);
    run(s, 14); r!.go(29.5, 109); r!.go(45.2, 118.6); r!.through([45.2, 116.8], [45.2, 114.6], [43.6, 113.1]); r!.use('depot_book'); run(s, 20); expect(r!.goal).toBe('m4_mill');
    playDevgarh(r!, { yard: 'gate' }, 'm4_road', 'm4_mill'); expect(r!.goal).toBe('m4_road'); r!.at('cut_call', /an order/); expect(st.decided('river_road')).toBeUndefined(); fight(r!, 'river_road', 150); expect(st.decided('river_road')).toBe('fought'); run(s, 14); expect(r!.goal, 'nobody is held up for good by a fight').toBe('m4_place');
    playDevgarh(r!, { guard: /Vikram/ }, undefined, 'm4_place'); expect(r!.completed).toBe(true); expect(LINES_OF_TRUST.epilogue!(st as never)).toHaveLength(3);
  }, 90000);
  it('has a man at the gate and a driver who can say no, and both ways stay open', async () => {
    r = await startDevgarh('aditya', { ...HONEST, decided: { ...HONEST.decided, junction: 'fought' } }); playDevgarh(r, { answer: /^No/, shelter: /threshing/ }, 'm4_depot'); r.go(14, 98); r.go(20, 102.5); r.at('yard_gate', /movement order/); expect(r.s.story.decided('depot'), 'there was no paper').toBeUndefined();
  }, 60000);
});
describe('things that come and go', () => {
  it('moves the lorries on only while nobody is looking at them, and lets people walk where they stood', async () => {
    await load('home_m4_place'); const { s } = r!; expect(s.parked.get('home_lorry1')).toBe(true); expect(s.level.nav.walkable(9.4, 58.6)).toBe(false); expect(s.parked.get('yard_lorry1')).toBe(false); expect(s.level.nav.walkable(32.6, 116)).toBe(true); r!.s.dispose();
    await load('m4_place'); const at = r!.s; expect(at.parked.get('home_lorry1')).toBe(false); expect(at.level.nav.walkable(9.4, 58.6)).toBe(true); expect(Math.hypot(REST.school.x - at.player.pos.x, REST.school.z - at.player.pos.z)).toBeLessThan(400);
  }, 30000);
});
