import { expect } from 'vitest';
import type { Vec2 } from '../../src/data/world/layout';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { Simulation } from '../../src/game/core/Simulation';
import { face, makeSim, run, walkTo } from './helpers';

/** Plays Mission 01 start to finish on foot: real physics, real collision, no teleporting. `keep` gets the finished game before it is closed. */
export async function playMission(id: CharacterId, keep?: (s: Simulation) => void) {
  const done: string[] = []; let completed = false;
  const s = await makeSim(id, { onObjectiveComplete: (o) => done.push(o.id), onMissionComplete: () => { completed = true; } });
  const go = (...pts: Vec2[]) => pts.forEach(([x, z]) => expect(walkTo(s, x, z), `reach ${x},${z} (stopped at ${s.player.pos.x.toFixed(1)},${s.player.pos.z.toFixed(1)})`).toBe(true));
  const use = (target: string, x: number, z: number) => { run(s, 0.4); face(s, x, z); const i = s.beginInteraction(); expect(i?.target.id).toBe(target); expect(i!.lines.length).toBeGreaterThan(0); s.endInteraction(i!.target); };
  go([1, 124], [0, 100], [0, 88]); expect(done).toEqual(['enter_fob']);
  go([0, 66], [-8.6, 65]); use('officer', -10.5, 64.5);
  go([-9, 62], [-12.5, 62], [-15.5, 62], [-18.2, 62]); use('briefing_table', -20, 62);
  go([-13, 62], [-6, 58], [-5, 45], [-9.2, 42.6]); use('squad', -11, 42);
  go([0, 40], [0, 24], [-6, 0], [-24, -24], [-38, -34], [-50.2, -40]); use('elder', -51.5, -38.5);
  go([-38, -32], [-56, -14], [-84, 6], [-104, 32], [-117, 50]); expect(done).toContain('explore');
  go([-104, 32], [-84, 6], [-56, -14], [-31, -36], [-32, -48], [-26, -76], [2, -98], [40, -110], [76, -106], [92, -103]); expect(done).toContain('locate_comms');
  go([100, -103.5], [103.4, -105], [104.2, -105]); expect(walkTo(s, 104.8, -105, 0.2)).toBe(true); run(s, 0.4); face(s, 106.2, -105); const door = s.interaction.current!; expect([door?.id, door?.verb]).toEqual(['door_relay', 'Open']); expect(s.useDoor(door)).toBe(true); run(s, 1.2); // the bunker is shut
  go([107.5, -105], [110.8, -106.5], [113.2, -106.9]); use('relay_console', 113.4, -108.5);
  expect(done).toEqual(['enter_fob', 'speak_officer', 'visit_briefing', 'speak_squad', 'explore', 'locate_comms', 'complete']);
  expect(completed).toBe(true); const secs = s.playSeconds; keep?.(s); s.dispose(); return secs;
}
