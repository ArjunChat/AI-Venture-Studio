import type { Difficulty } from '../../data/combat/difficulty';
import { SQUAD, type OrderId, type SquadRole, type Trait } from '../../data/combat/squad';
import { clamp, damp, dampAngle, mulberry32, wrapAngle } from '../../utils/math';
import { findCover } from '../ai/Cover';
import type { EnemyBrain } from '../ai/EnemyBrain';
import type { NavGrid, Point } from '../ai/NavGrid';
import type { Sightable } from '../ai/Perception';
import { Walker, type GroundAt, type Neighbour } from '../ai/Walker';
import type { Ballistics } from '../combat/Ballistics';
import type { CombatEvent, Vec3 } from '../combat/events';
import { Firearm } from '../combat/Firearm';
import type { Vitals } from '../combat/Health';
import type { CharacterId } from '../characters/CharacterData';

export interface Leader { pos: Vec3; yaw: number; speed: number; crouched: boolean; vx: number; vz: number }
export interface SquadWorld {
  readonly nav: NavGrid; readonly shots: Ballistics; readonly ground: GroundAt; readonly rules: Difficulty; readonly leader: Leader;
  enemies(): readonly EnemyBrain[]; /** Shooting back is allowed. */ free(): boolean; emit(e: CombatEvent): void;
  shoot(by: SquadMember, gun: Firearm, at: Vec3, spread: number): void; /** Performs a delegated interaction. */ handle(target: string, by: SquadMember): void;
}
const STAND = 1.66, LOW = 1.06;
/** Metres behind the leader before somebody without a route is brought closer, and the seconds they must have been stuck. */
export const CATCH_UP = { distance: 14, after: 9 };

/** One companion. Orders set where they go; their role decides how they do it. */
export class SquadMember implements Sightable {
  readonly side = 'squad' as const; readonly walk: Walker; readonly gun: Firearm; readonly role: SquadRole; eye = STAND; crouched = false; aiming = 0; /** Trained to stay low and behind: harder to notice than the leader. */ readonly profile = 0.2;
  order: OrderId = 'follow'; private anchor: Point | null = null; private think = 0; private heading = 0; private watch: number; private act = 0; private pending: { order: OrderId; at: Point | null; face: number; target: string | null } | null = null; private job: { target: string; left: number } | null = null;
  private enemy: EnemyBrain | null = null; private burst = 0; private rest = 0; private stranded = 0; private readonly rnd: () => number; private spoken = 0; private downFor = 0; flinch = 0;
  /** Where the eyes and the weapon point. */ gaze: Vec3 | null = null;
  /** How often the catch-up fallback was needed. */ fallbacks = 0;
  constructor(readonly id: string, readonly who: CharacterId, readonly name: string, private readonly w: SquadWorld, readonly vitals: Vitals, at: Vec3, yaw: number) {
    this.role = SQUAD[who]; this.walk = new Walker(w.nav, w.ground, at.x, at.y, at.z, yaw); this.watch = yaw; this.heading = w.leader.yaw; this.gun = new Firearm(this.role.weapon, 1e6); this.rnd = mulberry32(who.charCodeAt(0) * 977);
  }
  get pos() { return this.walk.pos; } get yaw() { return this.walk.yaw; } get speed() { return this.walk.speed; } get standing() { return !this.vitals.down; } get down() { return this.vitals.down; }
  get busy() { return this.job !== null || this.pending !== null; }
  say(k: keyof SquadRole['lines']) { const l = this.role.lines[k]; this.w.emit({ type: 'bark', speaker: this.name, text: l[this.spoken++ % l.length] }); }

  give(order: OrderId, at: Point | null, face: number, target: string | null, delay: number) { this.pending = { order, at, face, target }; this.act = delay; }
  private begin() {
    const p = this.pending!; this.pending = null; this.order = p.order === 'regroup' ? 'follow' : p.order; this.job = null; this.watch = p.face; this.stranded = 0; this.walk.lost = false; this.anchor = null;
    if (p.order === 'hold') { this.walk.stop(); this.anchor = { x: this.pos.x, z: this.pos.z }; }
    else if ((p.order === 'move' || p.order === 'interact') && p.at) { if (this.walk.go(p.at.x, p.at.z, p.order === 'move' ? 0.4 : 1.1)) { this.anchor = p.at; if (p.target) this.job = { target: p.target, left: 1.6 }; } else { this.say('cannot'); this.order = 'follow'; } }
    else if (p.order === 'cover') this.takeCover();
  }
  private takeCover() {
    const near = this.w.enemies().filter((e) => e.active).sort((a, b) => this.walk.distanceTo(a.pos) - this.walk.distanceTo(b.pos))[0], L = this.w.leader, from = near && this.walk.distanceTo(near.pos) < 90 ? near.pos : { x: this.pos.x - Math.sin(this.watch) * 30, y: this.pos.y, z: this.pos.z - Math.cos(this.watch) * 30 };
    const c = findCover(this.w.nav, this.w.shots, this.w.ground, this.pos, from, { reach: 14, keepOff: 5 }); this.watch = Math.atan2(this.pos.x - from.x, this.pos.z - from.z);
    if (c && this.walk.go(c.x, c.z, 0.35)) this.anchor = c; else { this.anchor = { x: this.pos.x, z: this.pos.z }; if (Math.hypot(L.pos.x - this.pos.x, L.pos.z - this.pos.z) < 40) this.walk.stop(); }
  }
  private follow(dt: number, urgent: boolean) {
    const L = this.w.leader; if (L.speed > 0.8) this.heading = dampAngle(this.heading, Math.atan2(-L.vx, -L.vz), 3, dt); if ((this.think -= dt) > 0) return; this.think = 0.25;
    const [r, b] = this.role.slot, s = Math.sin(this.heading), c = Math.cos(this.heading); let x = L.pos.x + r * c + b * s, z = L.pos.z - r * s + b * c;
    if (!this.w.nav.walkable(x, z) || !this.w.nav.straight(L.pos.x, L.pos.z, x, z)) { const q = this.w.nav.nearest(L.pos.x + b * s, L.pos.z + b * c, 3) ?? { x: L.pos.x, z: L.pos.z }; x = q.x; z = q.z; } // narrow place: fall in behind
    const d = Math.hypot(x - this.pos.x, z - this.pos.z); if (d > (L.speed > 0.8 || urgent || this.walk.moving ? 0.6 : 2.4)) this.walk.go(x, z, 0.5);
  }
  /** Documented fallback: only while following, only without a route, only out of sight and away from the player. */
  private catchUp(dt: number) {
    const L = this.w.leader, d = Math.hypot(L.pos.x - this.pos.x, L.pos.z - this.pos.z); this.stranded = this.walk.lost && d > CATCH_UP.distance ? this.stranded + dt : Math.max(0, this.stranded - dt); if (this.stranded < CATCH_UP.after) return;
    for (const back of [11, 8, 14, 6]) for (const turn of [0, 0.5, -0.5, 1, -1]) { const a = L.yaw + turn, q = this.w.nav.nearest(L.pos.x + Math.sin(a) * back, L.pos.z + Math.cos(a) * back, 2); if (!q || !this.w.nav.path(q.x, q.z, L.pos.x, L.pos.z)) continue; this.walk.place(q.x, q.z, this.w.ground(q.x, q.z, 1e3)); this.stranded = 0; this.fallbacks++; return; }
  }

  update(dt: number, others: readonly Neighbour[], enemyNear: boolean) {
    this.flinch = Math.max(0, this.flinch - dt * 3);
    if (this.down) { this.downFor += dt; this.walk.stop(); this.walk.update(dt, 0, null, []); this.eye = damp(this.eye, 0.35, 5, dt); this.aiming = 0; this.enemy = null; this.gaze = null; return; }
    this.downFor = 0; const L = this.w.leader; this.gun.update(dt); if (this.pending && (this.act -= dt) <= 0) this.begin();
    let speed = 1.5; const following = this.order === 'follow';
    if (following) { const d = Math.hypot(L.pos.x - this.pos.x, L.pos.z - this.pos.z); this.follow(dt, d > 6); speed = d > 9 ? 5.7 : d > 4.5 ? Math.max(3.4, L.speed + 1) : Math.max(1.3, L.speed + 0.35); this.catchUp(dt); this.crouched = L.crouched && d < 16; }
    else { speed = enemyNear ? 3.8 : 3; if (!this.walk.moving && this.anchor && this.walk.distanceTo(this.anchor) > 1.6) this.walk.go(this.anchor.x, this.anchor.z, 0.5); this.crouched = !this.walk.moving && (this.order === 'cover' || L.crouched || enemyNear); }
    if (this.job && !this.walk.moving) { if (this.walk.lost) { this.job = null; this.say('cannot'); this.order = 'follow'; } else if ((this.job.left -= dt) <= 0) { const t = this.job.target; this.job = null; this.w.handle(t, this); this.order = 'follow'; } }
    this.fight(dt); const e = this.enemy, face = e ? Math.atan2(this.pos.x - e.pos.x, this.pos.z - e.pos.z) : !following && !this.walk.moving ? this.watch : null; this.gaze = e ? { x: e.pos.x, y: e.pos.y + e.eye * 0.7, z: e.pos.z } : null;
    if (e && this.crouched && this.burst > 0) this.crouched = false; // rises to shoot
    this.aiming = damp(this.aiming, e ? 1 : enemyNear ? 0.45 : 0, 6, dt); this.eye = damp(this.eye, this.crouched ? LOW : STAND, 8, dt);
    this.walk.update(dt, this.crouched ? Math.min(speed, L.crouched ? 1.9 : 2.4) : speed, face, others);
  }
  private sight = 0;
  private fight(dt: number) {
    if ((this.sight -= dt) <= 0) {
      this.sight = 0.2; this.enemy = null; if (this.w.free()) { let bd = 65; const head = { x: this.pos.x, y: this.pos.y + STAND, z: this.pos.z };
        for (const e of this.w.enemies()) { if (!e.active || e.state === 'retreating') continue; const d = this.walk.distanceTo(e.pos); if (d < bd && this.w.shots.clear(head, { x: e.pos.x, y: e.pos.y + e.eye * 0.8, z: e.pos.z })) { bd = d; this.enemy = e; } } }
    }
    this.rest -= dt; const e = this.enemy; if (this.gun.empty) this.gun.startReload(); if (!e || this.rest > 0 || this.gun.reloading) return;
    if (this.burst <= 0) this.burst = this.gun.def.auto ? 2 + Math.floor(this.rnd() * 3) : 1;
    if (Math.abs(wrapAngle(Math.atan2(this.pos.x - e.pos.x, this.pos.z - e.pos.z) - this.yaw)) > 0.4) return;
    if (this.gun.fire()) { this.w.shoot(this, this.gun, { x: e.pos.x, y: e.pos.y + e.eye * 0.66, z: e.pos.z }, 2.6 * this.role.aim * (this.speed > 0.5 ? 1.7 : 1)); if (--this.burst <= 0) this.rest = this.role.rest * (0.8 + this.rnd() * 0.5); }
  }
  /** Seconds this person has been down. */ get waiting() { return this.downFor; }
}

export interface SquadSave { order: OrderId; members: { id: string; x: number; z: number; health: number }[] }
/** The companions as a unit: who is in it, what they were told and what their experience adds. */
export class Squad {
  readonly members: SquadMember[] = []; order: OrderId = 'follow'; private quietFor = 0; private warned = 0; private hadContact = false; private resupplied = false;
  constructor(readonly world: SquadWorld, private readonly own: Trait) {}
  get active() { return this.members.length > 0; }
  has(t: Trait) { return this.own === t || this.members.some((m) => !m.down && m.role.trait === t); }
  get(id: string) { return this.members.find((m) => m.id === id); }
  join(m: SquadMember) { this.members.push(m); }

  command(order: OrderId, at: Point | null = null, target: string | null = null): boolean {
    const fit = this.members.filter((m) => !m.down), L = this.world.leader; if (!fit.length) return false; const quick = this.has('coordinate') ? 0.5 : 1;
    if (order === 'move' && !at) { this.world.emit({ type: 'order', order, ok: false }); return false; }
    if (order === 'interact') { // one goes, the others stay as they are
      if (!at || !target) { this.world.emit({ type: 'order', order, ok: false }); return false; } const m = [...fit].sort((a, b) => a.walk.distanceTo(at) - b.walk.distanceTo(at))[0]; m.give(order, at, m.yaw, target, m.role.answer * quick); m.say('interact'); this.world.emit({ type: 'order', order, ok: true }); return true;
    }
    this.order = order === 'regroup' ? 'follow' : order; const back = Math.atan2(this.members[0].pos.x - (at?.x ?? 0), this.members[0].pos.z - (at?.z ?? 0));
    fit.forEach((m, i) => { const side = (i - (fit.length - 1) / 2) * 2.4, p = at && order === 'move' ? this.world.nav.nearest(at.x + Math.cos(back) * side, at.z - Math.sin(back) * side, 3) ?? at : null; m.give(order, p, L.yaw, null, m.role.answer * quick * (order === 'regroup' ? 0.4 : 1) + i * 0.15); });
    fit[Math.floor((this.quietFor * 7) % fit.length)].say(order); this.world.emit({ type: 'order', order, ok: true }); return true;
  }
  update(dt: number, others: readonly Neighbour[], contact: boolean, awareness: number) {
    if (!this.members.length) return; const L = this.world.leader; this.quietFor += dt; this.warned -= dt;
    if (contact && !this.hadContact) { this.hadContact = true; this.members.find((m) => !m.down)?.say('contact'); } else if (!contact && this.hadContact) { this.hadContact = false; this.members.find((m) => !m.down)?.say('clear'); }
    if (!contact && awareness > 0.3 && awareness < 0.95 && this.warned <= 0) { const m = this.members.find((x) => x.role.trait === 'guide' && !x.down); if (m) { m.say('trait'); this.warned = 14; } }
    for (const m of this.members) {
      const near: Neighbour[] = [{ x: L.pos.x, z: L.pos.z, radius: 0.55 }]; for (const o of this.members) if (o !== m) near.push({ x: o.pos.x, z: o.pos.z, radius: 0.7 }); for (const o of others) if (Math.abs(o.x - m.pos.x) < 2 && Math.abs(o.z - m.pos.z) < 2) near.push(o);
      m.update(dt, near, contact);
    }
  }
  /** The support role shares ammunition once per mission. */
  resupply(need: boolean) { if (!need || this.resupplied) return false; const m = this.members.find((x) => x.role.trait === 'support' && !x.down && Math.hypot(x.pos.x - this.world.leader.pos.x, x.pos.z - this.world.leader.pos.z) < 6); if (!m) return false; this.resupplied = true; m.say('trait'); return true; }
  serialize(): SquadSave { return { order: this.order, members: this.members.map((m) => ({ id: m.id, x: m.pos.x, z: m.pos.z, health: clamp(m.vitals.fraction, 0, 1) })) }; }
}
