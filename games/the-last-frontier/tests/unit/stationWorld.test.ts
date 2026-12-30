import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import { run } from './helpers';
import { playStation, StationRun } from './stationRun';

let r: StationRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const SAVES = JSON.parse(readFileSync(new URL('../fixtures/forgotten-station-0.8.0.json', import.meta.url), 'utf8')) as Record<string, SaveGame>, copy = (v: unknown) => parseSave(JSON.parse(JSON.stringify(v)))!;

describe('the station itself', () => {
  it('stays shut until somebody is let in, comes in from above, or breaks it', async () => {
    r = await StationRun.start('aditya'); playStation(r, {}, 'm3_enter'); const { s } = r; const door = () => s.doors.get('door_station')!; expect(door().isOpen).toBe(false); expect(door().target.disabled).toBe(true); expect(s.level.nav.path(0, 6, 0, -10)).toBeNull();
    r.at('door_tube', /That is an order/); expect(r.goal).toBe('m3_enter'); r.at('door_bolt', /Leave it/); expect(s.story.decided('station_entry')).toBeUndefined(); r.at('milestone'); r.at('door_tube', /Cold Stair/); run(s, 1.5); expect(door().isOpen).toBe(true); expect(s.level.nav.path(0, 6, 0, -10)).not.toBeNull();
  }, 30000);
  it('leads down the shaft and back up, and brings the squad along', async () => {
    r = await StationRun.start('nandita'); playStation(r, { way: 'shaft' }, 'm3_quarters'); const { s } = r, near = () => s.combat.squad.members.map((m) => Math.hypot(m.pos.x - s.player.pos.x, m.pos.z - s.player.pos.z)); expect(s.player.pos.y).toBeLessThan(49); run(s, 3); for (const d of near()) expect(d).toBeLessThan(9);
    r.at('shaft_foot'); run(s, 2); expect(s.player.pos.y).toBeGreaterThan(53); expect(r.goal).toBe('m3_quarters'); for (const d of near()) expect(d).toBeLessThan(12); expect(s.doors.get('door_station')!.isOpen).toBe(true);
  }, 30000);
  it('floods slowly enough to walk out of, whichever way is chosen, and nobody can drown in it', async () => {
    for (const water of ['door', 'archive'] as const) {
      r = await StationRun.start('rohan', copy(SAVES.m3_water)); const { s } = r; playStation(r, { water }, 'm3_carry', 'm3_water'); run(s, 400); expect(s.player.health ?? 100).toBeGreaterThan(0); // waits far too long
      expect(s.player.pos.y, 'still on the floor').toBeLessThan(49.5); if (water === 'archive') { r.go(0, -56); } else r.go(-21, -52); run(s, 2); expect(s.story.did('water_settled')).toBe(true); r.go(0, 4); run(s, 1); expect(r.goal).toBe('m3_call'); r.s.dispose(); r = null;
    }
  }, 60000);
  it('keeps the shot until the player has decided about Pant', async () => { r = await StationRun.start('rohan', copy(SAVES.m3_decide)); run(r.s, 120); expect(r.s.story.did('second_shot')).toBe(false); expect(Math.max(...r.s.water.values())).toBeLessThan(0.05); }, 30000);
});
