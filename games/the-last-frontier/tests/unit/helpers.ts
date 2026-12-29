import { PHYSICS } from '../../src/app/gameConfig';
import { Simulation, type SimulationEvents } from '../../src/game/core/Simulation';
import { NO_INTENT, type MoveIntent } from '../../src/game/player/PlayerState';
import type { CharacterId } from '../../src/game/characters/CharacterData';

export const DT = PHYSICS.step;
export const makeSim = (id: CharacterId = 'aditya', ev: SimulationEvents = {}) => Simulation.create(id, ev);
export const run = (s: Simulation, seconds: number, intent: Partial<MoveIntent> = {}, each?: () => void) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) { s.fixedUpdate({ ...NO_INTENT, ...intent }, DT); each?.(); }
};
/** Walks to a point using the same inputs a player has: turn, then hold W. Returns false if it never arrives. */
export function walkTo(s: Simulation, x: number, z: number, within = 1, limit = 60) {
  const p = s.player;
  let best = Infinity, stuck = 0;
  for (let t = 0; t < limit / DT; t++) {
    const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
    if (d < within) return true;
    p.yaw = Math.atan2(-dx, -dz);
    if (d < best - 0.02) { best = d; stuck = 0; } else stuck++;
    s.fixedUpdate({ x: stuck > 40 ? (Math.floor(stuck / 50) % 2 ? 1 : -1) : 0, z: -1, sprint: d > 6, jump: stuck > 40 && stuck % 45 === 0, crouch: false }, DT);
  }
  return false;
}
export const face = (s: Simulation, x: number, z: number) => { s.player.yaw = Math.atan2(-(x - s.player.pos.x), -(z - s.player.pos.z)); run(s, 0.05); };
