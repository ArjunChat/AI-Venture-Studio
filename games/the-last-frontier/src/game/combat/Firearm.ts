import { WEAPONS, type WeaponDef, type WeaponId } from '../../data/combat/weapons';
import { clamp } from '../../utils/math';
import type { WeaponCue } from './events';

/** One weapon's working parts: rounds, rate of fire, reloading and spread. Used by the player, the squad and enemies alike. */
export class Firearm {
  readonly def: WeaponDef; rounds: number; reserve: number;
  /** Extra spread from recent shots, degrees. */ bloom = 0;
  /** 0 when not reloading, otherwise progress up to 1. */ reloading = 0;
  private cooldown = 0; private reloadFor = 1; private cues: WeaponCue[] = [];
  constructor(id: WeaponId, reserve?: number) { this.def = WEAPONS[id]; this.rounds = this.def.magazine; this.reserve = reserve ?? this.def.reserve; }

  get ready() { return this.cooldown < 1e-6 && this.reloading === 0; }
  get canReload() { return this.reloading === 0 && this.rounds < this.def.magazine && this.reserve > 0; }
  /** Reloading from empty, so the action still has to be worked. */ get dry() { return this.reloading > 0 && this.reloadFor === this.def.reloadEmpty; }
  get empty() { return this.rounds === 0; }
  /** Takes one round if the weapon can fire now. */
  fire() {
    if (!this.ready || this.rounds <= 0) return false;
    this.rounds--; this.cooldown = 60 / this.def.roundsPerMinute; this.bloom = Math.min(this.def.spread.max, this.bloom + this.def.spread.perShot); return true;
  }
  startReload() { if (!this.canReload) return false; this.reloadFor = this.rounds ? this.def.reload : this.def.reloadEmpty; this.reloading = 1e-6; return true; }
  cancelReload() { this.reloading = 0; }
  /** Advances timers and returns the moments that make a sound. The magazine counts as loaded once it seats, so a late interruption keeps the rounds. */
  update(dt: number): readonly WeaponCue[] {
    this.cues.length = 0; this.cooldown = Math.max(0, this.cooldown - dt);
    this.bloom = Math.max(0, this.bloom - this.def.spread.recover * dt);
    if (this.reloading > 0) {
      const before = this.reloading, now = (this.reloading += dt / this.reloadFor), pass = (t: number) => before < t && now >= t, dry = this.reloadFor === this.def.reloadEmpty && this.def.reload !== this.def.reloadEmpty;
      if (pass(0.22)) this.cues.push('magOut');
      if (pass(0.68)) { const n = Math.min(this.def.magazine - this.rounds, this.reserve); this.rounds += n; this.reserve -= n; this.cues.push('magIn'); }
      if (dry && pass(0.88)) this.cues.push('action');
      if (now >= 1) { this.reloading = 0; this.cues.push('reloaded'); }
    }
    return this.cues;
  }
  /** Cone half-angle in degrees. `aim` runs from 0 at the hip to 1 when settled. */
  spread(aim: number, moving: number, crouched: boolean) { const s = this.def.spread; return (s.hip + (s.aim - s.hip) * clamp(aim, 0, 1) + s.moving * moving * (1 - aim * 0.55) + this.bloom * (1 - aim * 0.4)) * (crouched ? 0.8 : 1); }
  damageAt(d: number) { const { from, to, min } = this.def.falloff; return this.def.damage * (1 - (1 - min) * clamp((d - from) / (to - from), 0, 1)); }
  refill() { this.rounds = this.def.magazine; this.reserve = this.def.reserve; }
  load(rounds: number, reserve: number) { this.rounds = clamp(Math.floor(rounds), 0, this.def.magazine); this.reserve = clamp(Math.floor(reserve), 0, this.def.reserve); }
}
