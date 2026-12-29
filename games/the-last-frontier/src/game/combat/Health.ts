import type { Zone } from '../../data/combat/weapons';
import type { CombatEvent, Vec3 } from './events';

export interface Recovery { delay: number; rate: number }
/** One person's condition. Nobody dies on screen: at zero a person is incapacitated. */
export class Vitals {
  health: number; down = false; sinceHurt = 99;
  constructor(public max: number, public recovery: Recovery | null = null) { this.health = max; }
  get fraction() { return this.health / this.max; }
}

/** The only place where health changes, for the player, the squad and enemies. */
export class HealthSystem {
  private readonly all = new Map<string, Vitals>();
  constructor(private readonly emit: (e: CombatEvent) => void) {}
  add(id: string, max: number, recovery: Recovery | null = null) { const v = new Vitals(max, recovery); this.all.set(id, v); return v; }
  get(id: string) { return this.all.get(id); }
  remove(id: string) { this.all.delete(id); }
  /** `floor` keeps accidents, such as a long fall, from ending the mission. */
  hurt(id: string, amount: number, info: { zone?: Zone; by?: string; from?: Vec3; floor?: number } = {}) {
    const v = this.all.get(id); if (!v || v.down || !(amount > 0)) return false;
    v.health = Math.max(info.floor ?? 0, v.health - amount); v.sinceHurt = 0; this.emit({ type: 'hurt', id, amount, zone: info.zone ?? null, by: info.by ?? null, from: info.from ?? null });
    if (v.health <= 0) { v.down = true; this.emit({ type: 'down', id, by: info.by ?? null }); return true; }
    return false;
  }
  revive(id: string, share = 0.45, by: string | null = null) { const v = this.all.get(id); if (!v?.down) return false; v.down = false; v.health = v.max * share; v.sinceHurt = 0; this.emit({ type: 'up', id, by }); return true; }
  update(dt: number) { for (const v of this.all.values()) { v.sinceHurt += dt; if (v.recovery && !v.down && v.health < v.max && v.sinceHurt > v.recovery.delay) v.health = Math.min(v.max, v.health + v.recovery.rate * dt); } }
}
