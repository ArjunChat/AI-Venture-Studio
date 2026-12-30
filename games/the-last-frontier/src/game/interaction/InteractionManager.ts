import { INTERACT } from '../../app/gameConfig';

export interface InteractTarget {
  id: string; kind: 'npc' | 'object' | 'action' | 'door'; label: string; verb: string; x: number; /** Ground under it. */ y: number; z: number; /** Of the part one looks at, above the ground. */ height?: number;
  range?: number; disabled?: boolean; /** Gives way to every other target nearby. */ soft?: boolean; /** Has to be looked at squarely. */ narrow?: boolean; /** Small, and part of something larger that can be used too: only the thing itself counts, not its direction. */ exact?: boolean;
}
export interface Looker { x: number; /** Feet. */ y: number; z: number; eye: number; yaw: number; pitch: number }

/** Picks what the player is close to and looking at. */
export class InteractionManager {
  readonly targets: InteractTarget[] = [];
  current: InteractTarget | null = null;
  add(t: InteractTarget) { this.targets.push(t); }
  get(id: string) { return this.targets.find((t) => t.id === id); }
  /** `open` says whether nothing solid stands between the eye and a target. */
  update(p: Looker, open: (t: InteractTarget) => boolean = () => true) {
    const cp = Math.cos(p.pitch), fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), fy = Math.sin(p.pitch), found: { t: InteractTarget; s: number }[] = [];
    for (const t of this.targets) {
      if (t.disabled) continue;
      const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz), range = t.range ?? INTERACT.range;
      if (d > range || Math.abs(t.y - p.y) > 2.4) continue;
      const facing = d < 0.6 ? 1 : (dx * fx + dz * fz) / d;
      if (facing < (t.narrow ? INTERACT.squarely : INTERACT.facing)) continue;
      const dy = t.y + (t.height ?? 1) - p.y - p.eye, look = (dx * fx * cp + dz * fz * cp + dy * fy) / (Math.hypot(d, dy) || 1);
      if (t.exact && look < 0.99) continue;
      found.push({ t, s: facing + look * 0.9 - d / range - (t.soft ? 9 : 0) });
    }
    found.sort((a, b) => b.s - a.s); return (this.current = found.find((f) => open(f.t))?.t ?? null);
  }
}
