import type { SlotId, WeaponId } from '../../data/combat/weapons';
import { clamp } from '../../utils/math';
import type { CombatEvent, WeaponCue } from './events';
import { Firearm } from './Firearm';

export interface WeaponInput { fire: boolean; aim: boolean; reload: boolean; inspect?: boolean; select: SlotId | 'holster' | null }
export interface CarryState { moving: number; sprinting: boolean; crouched: boolean; grounded: boolean; /** Something solid is right in front of the muzzle. */ blocked: boolean; /** The rules of the place, or a friend in the line of fire, forbid shooting. */ hold: boolean }
export interface LoadoutSave { primary: WeaponId; active: SlotId | null; rounds: Record<SlotId, [number, number]> }

/** Seconds spent looking over a weapon, and over empty hands. The mark is when the action is drawn back to check the chamber. */
export const INSPECT = { weapon: 4.8, hands: 3.4, check: 0.62 };

/** The player's two weapons: what is in hand, how far it is raised, and whether the trigger does anything. */
export class Arsenal {
  slots: Record<SlotId, Firearm>;
  /** The slot in hand, or null with both weapons slung. */ active: SlotId | null = null;
  private next: SlotId | null = null; private swap = 0; private swapFor = 1; private lowering = false;
  /** 0 slung, 1 fully in hand. */ raised = 0; /** 0 at the hip, 1 settled in the aim. */ aim = 0;
  /** How far a look over the weapon has come, 0 when nothing is being inspected. */ inspecting = 0;
  /** Seconds since the last shot. */ sinceShot = 99; private held = false;
  constructor(primary: WeaponId = 'rifle', private readonly emit: (e: CombatEvent) => void = () => {}) { this.slots = { primary: new Firearm(primary), secondary: new Firearm('sidearm') }; }

  get weapon(): Firearm | null { return this.active ? this.slots[this.active] : null; }
  get switching() { return this.swap > 0 || this.lowering; }
  /** Changes the primary weapon at a rack. */
  equip(id: WeaponId) { if (this.slots.primary.def.id === id) return; this.slots.primary = new Firearm(id); if (this.active === 'primary') { this.active = null; this.select('primary'); } }
  private cue(c: WeaponCue, w = this.weapon) { if (w) this.emit({ type: 'cue', cue: c, weapon: w.def.id }); }

  private inspect(i: WeaponInput, s: CarryState, dt: number) {
    const w = this.weapon, busy = i.fire || i.aim || i.reload || !!i.select || s.sprinting || !s.grounded || this.switching || (w?.reloading ?? 0) > 0 || this.sinceShot < 0.25; if (busy) { this.inspecting = 0; return; }
    if (this.inspecting === 0) { if (i.inspect) { this.inspecting = 1e-4; this.cue('draw'); } return; }
    const was = this.inspecting; this.inspecting += dt / (w ? INSPECT.weapon : INSPECT.hands); if (was < INSPECT.check && this.inspecting >= INSPECT.check) this.cue('action'); if (this.inspecting >= 1) this.inspecting = 0;
  }
  /** Pressing the key of the weapon in hand slings it. */
  select(to: SlotId | 'holster') {
    const want = to === 'holster' || (to === this.active && !this.lowering) ? null : to; if (want === this.active && !this.switching) return;
    this.weapon?.cancelReload(); this.next = want;
    if (this.active) { this.lowering = true; this.swapFor = 0.28; this.swap = this.swapFor * this.raised; this.cue('holster'); } else this.raise();
  }
  private raise() { this.lowering = false; this.active = this.next; this.next = null; if (!this.active) { this.raised = 0; this.swap = 0; return; } this.swapFor = this.slots[this.active].def.draw; this.swap = this.swapFor; this.raised = 0; this.cue('draw'); }

  /** One step. Returns the weapon if it fired. */
  update(i: WeaponInput, s: CarryState, dt: number): Firearm | null {
    if (i.select) this.select(i.select);
    this.sinceShot += dt;
    if (this.lowering) { this.swap -= dt; this.raised = clamp(this.swap / this.swapFor, 0, 1); if (this.swap <= 0) this.raise(); }
    else if (this.swap > 0) { this.swap = Math.max(0, this.swap - dt); this.raised = 1 - this.swap / this.swapFor; }
    this.inspect(i, s, dt); const w = this.weapon, press = i.fire && !this.held; this.held = i.fire;
    for (const f of Object.values(this.slots)) for (const c of f.update(dt)) if (f === w) this.cue(c, f);
    if (!w) { this.aim = 0; return null; }
    if (i.reload && !this.switching && w.startReload()) this.aim = Math.min(this.aim, 0.6);
    const steady = i.aim && !this.switching && !s.sprinting && !s.blocked && w.reloading === 0 && s.grounded, before = this.aim;
    this.aim = clamp(this.aim + (steady ? dt : -dt * 1.3) / w.def.aim, 0, 1); if (before < 0.01 && this.aim >= 0.01) this.cue('aim', w);
    if (this.switching || !i.fire || (!w.def.auto && !press)) return null;
    if (s.sprinting || s.blocked) return null;
    if (s.hold) { if (press) this.cue('blocked', w); return null; }
    if (w.empty && w.reloading === 0) { if (press) { this.cue('dry', w); w.startReload(); } return null; }
    if (!w.fire()) return null;
    this.sinceShot = 0; return w;
  }
  refill() { const before = this.slots.primary.reserve + this.slots.secondary.reserve + this.slots.primary.rounds + this.slots.secondary.rounds; this.slots.primary.refill(); this.slots.secondary.refill(); return before !== this.slots.primary.reserve + this.slots.secondary.reserve + this.slots.primary.rounds + this.slots.secondary.rounds; }
  serialize(): LoadoutSave { const p = this.slots.primary, q = this.slots.secondary; return { primary: p.def.id, active: this.lowering ? this.next : this.active, rounds: { primary: [p.rounds, p.reserve], secondary: [q.rounds, q.reserve] } }; }
  restore(s: LoadoutSave) {
    this.slots.primary = new Firearm(s.primary); this.slots.primary.load(...s.rounds.primary); this.slots.secondary = new Firearm('sidearm'); this.slots.secondary.load(...s.rounds.secondary);
    this.active = s.active; this.raised = s.active ? 1 : 0; this.swap = 0; this.lowering = false; this.next = null; this.aim = this.inspecting = 0;
  }
}
