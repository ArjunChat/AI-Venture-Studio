import { INTERACT } from '../../app/gameConfig';

export interface InteractTarget { id: string; kind: 'npc' | 'object'; label: string; verb: string; x: number; y: number; z: number; range?: number }

/** Picks the target the player is close to and looking towards. */
export class InteractionManager {
  readonly targets: InteractTarget[] = [];
  current: InteractTarget | null = null;
  add(t: InteractTarget) { this.targets.push(t); }
  update(p: { x: number; y: number; z: number }, yaw: number) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let best: InteractTarget | null = null, score = -Infinity;
    for (const t of this.targets) {
      const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz), range = t.range ?? INTERACT.range;
      if (d > range || Math.abs(t.y - p.y) > 2.4) continue;
      const facing = d < 0.6 ? 1 : (dx * fx + dz * fz) / d;
      if (facing < INTERACT.facing) continue;
      const s = facing * 1.5 - d / range;
      if (s > score) { score = s; best = t; }
    }
    return (this.current = best);
  }
}
