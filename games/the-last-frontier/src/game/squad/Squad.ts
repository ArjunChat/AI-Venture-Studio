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

export interface Leader { /** Looking over the sights right now. */ raised: boolean; pos: Vec3; yaw: number; speed: number; crouched: boolean; vx: number; vz: number }
export interface SquadWorld {
  readonly nav: NavGrid; readonly shots: Ballistics; readonly ground: GroundAt; readonly rules: Difficulty; readonly leader: Leader;
  enemies(): readonly EnemyBrain[]; /** Shooting back is allowed. */ free(): boolean; emit(e: CombatEvent): void;
  shoot(by: SquadMember, gun: Firearm, at: Vec3, spread: number): void; /** Performs a delegated interaction. */ handle(target: string, by: SquadMember): void; /** Doorways, which nobody may stand in. */ doorways(): readonly Point[]; /** Helps somebody up. */ aid(id: string, by: string): void;
}
const STAND = 1.66, LOW = 1.06;
/** Metres behind the leader before somebody without a route is brought closer, and the seconds they must have been stuck. */
export const CATCH_UP = { distance: 14, after: 9 };
/** Judgement the companions use without orders. `line` is half the width kept free in front of a raised weapon. */
export const SENSE = { doorway: 1.35, line: 0.95, lineLength: 24, shelterReach: 9, shelterFor: 7, leaveShelter: 15, aidAfter: 2.5, aidReach: 34, aidTime: 3.4, report: 60, reportEvery: 26 };
/** Distance from the leader's line of fire; Infinity outside it. */
export function inLine(L: Leader, x: number, z: number) { const dx = x - L.pos.x, dz = z - L.pos.z, fx = -Math.sin(L.yaw), fz = -Math.cos(L.yaw), a = dx * fx + dz * fz; return a < 0.4 || a > SENSE.lineLength ? Infinity : Math.abs(dx * -fz + dz * fx); }

/** One companion. Orders set where they go; their role decides how they do it. */
export class SquadMember implements Sightable {
  readonly side = 'squad' as const; readonly walk: Walker; readonly gun: Firearm; readonly role: SquadRole; eye = STAND; crouched = false; aiming = 0; /** Trained to stay low and behind: harder to notice than the leader. */ readonly profile = 0.2;
  order: OrderId = 'follow'; private anchor: Point | null = null; private think = 0; private heading = 0; private watch: number; private act = 0; private pending: { order: OrderId; at: Point | null; face: number; target: string | null } | null = null; private job: { target: string; left: number } | null = null;
  private enemy: EnemyBrain | null = null; private burst = 0; private rest = 0; private stranded = 0; private readonly rnd: () => number; private spoken = 0; private downFor = 0; flinch = 0;
  /** Where the eyes and the weapon point. */ gaze: Vec3 | null = null;
  /** How often the catch-up fallback was needed. */ fallbacks = 0; /** Trust in the player. Orders from somebody trusted are acted on sooner. */ bond = 0;
  /** Cover taken on their own judgement while following. */ shelter: Point | null = null; private shelterLeft = 0; private shelterIn = 0; private toldCover = false; /** Who is being helped, and the seconds still needed. */ aiding: { who: SquadMember; left: number; begun: boolean } | null = null; private aside = 0; private backtrack = 0;
  constructor(readonly id: string, readonly who: CharacterId, readonly name: string, private readonly w: SquadWorld, readonly vitals: Vitals, at: Vec3, yaw: number) {
    this.role = SQUAD[who]; this.walk = new Walker(w.nav, w.ground, at.x, at.y, at.z, yaw); this.watch = yaw; this.heading = w.leader.yaw; this.gun = new Firearm(this.role.weapon, 1e6); this.rnd = mulberry32(who.charCodeAt(0) * 977);
  }
  get pos() { return this.walk.pos; } get yaw() { return this.walk.yaw; } get speed() { return this.walk.speed; } get standing() { return !this.vitals.down; } get down() { return this.vitals.down; }
  get busy() { return this.job !== null || this.pending !== null || this.aiding !== null; }
  say(k: keyof SquadRole['lines']) { const l = this.role.lines[k]; this.w.emit({ type: 'bark', speaker: this.name, text: l[this.spoken++ % l.length] }); }

  give(order: OrderId, at: Point | null, face: number, target: string | null, delay: number) { this.pending = { order, at, face, target }; this.act = delay * clamp(1 - this.bond / 260, 0.7, 1.3); }
  private begin() {
    const p = this.pending!; this.pending = null; this.shelter = null; this.aiding = null; this.order = p.order === 'regroup' ? 'follow' : p.order; this.job = null; this.watch = p.face; this.stranded = 0; this.walk.lost = false; this.anchor = null;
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
    const fits = (px: number, pz: number) => this.w.nav.walkable(px, pz) && this.w.nav.straight(L.pos.x, L.pos.z, px, pz) && (L.speed > 0.8 || !this.inDoorway(px, pz)) && !(L.raised && inLine(L, px, pz) < SENSE.line);
    if (!fits(x, z)) { // narrow place: the other side, further back, or in single file behind
      const q = [[-r, b], [r * 0.6, b + 1.6], [-r * 0.6, b + 1.6], [0, b + 1], [0, b + 2.6]].map(([i, j]) => ({ x: L.pos.x + i * c + j * s, z: L.pos.z - i * s + j * c })).find((p) => fits(p.x, p.z)) ?? this.w.nav.nearest(L.pos.x + b * s, L.pos.z + b * c, 3) ?? { x: L.pos.x, z: L.pos.z }; x = q.x; z = q.z;
    }
    const d = Math.hypot(x - this.pos.x, z - this.pos.z); if (d > (L.speed > 0.8 || urgent || this.walk.moving ? 0.6 : 2.4)) this.walk.go(x, z, 0.5);
  }
  private inDoorway(x: number, z: number) { return this.w.doorways().some((d) => Math.hypot(d.x - x, d.z - z) < SENSE.doorway); }
  /** Under fire, somebody trained does not wait to be told: into cover while the leader is in one place, back in line when the leader moves on. */
  private seekShelter(dt: number, enemyNear: boolean) {
    const L = this.w.leader, d = Math.hypot(L.pos.x - this.pos.x, L.pos.z - this.pos.z); this.shelterIn -= dt; if (!enemyNear) this.toldCover = false;
    if (this.shelter) { this.shelterLeft -= dt; if (d > SENSE.leaveShelter || (this.shelterLeft <= 0 && L.speed > 1) || !enemyNear || this.walk.lost) { this.shelter = null; this.shelterIn = 1.5; } return; }
    if (!enemyNear || this.shelterIn > 0 || L.speed > 3 || d > 12 || this.aiding) return; this.shelterIn = 1.2;
    const foe = this.w.enemies().filter((e) => e.engaged && e.active && this.walk.distanceTo(e.pos) < 70).sort((a, b) => this.walk.distanceTo(a.pos) - this.walk.distanceTo(b.pos))[0]; if (!foe) return;
    const taken = [{ x: L.pos.x, z: L.pos.z }, ...this.w.doorways()], c = findCover(this.w.nav, this.w.shots, this.w.ground, this.pos, foe.pos, { reach: SENSE.shelterReach, keepOff: 6, taken }); if (!c || Math.hypot(c.x - L.pos.x, c.z - L.pos.z) > 12 || inLine(L, c.x, c.z) < SENSE.line) return;
    if (this.walk.go(c.x, c.z, 0.35)) { this.shelter = c; this.shelterLeft = SENSE.shelterFor; if (!this.toldCover) { this.toldCover = true; this.say('cover_own'); } }
  }
  /** Goes to a companion who is down and gets them back on their feet. */
  help(who: SquadMember) { if (this.aiding || this.down || this.job || this.pending) return false; if (!this.walk.go(who.pos.x, who.pos.z, 1)) return false; this.aiding = { who, left: SENSE.aidTime, begun: false }; this.shelter = null; return true; }
  private aid(dt: number) {
    const a = this.aiding!; if (!a.who.down) { this.aiding = null; return; } if (this.walk.moving) return;
    if (this.walk.distanceTo(a.who.pos) > 1.9) { if (!this.walk.go(a.who.pos.x, a.who.pos.z, 1)) this.aiding = null; return; }
    if (!a.begun) { a.begun = true; this.say('help'); } if ((a.left -= dt) <= 0) { this.aiding = null; this.w.aid(a.who.id, this.id); }
  }
  /** Out of the leader's sights and out of doorways, without being asked. */
  private makeWay(dt: number) {
    const L = this.w.leader; this.aside -= dt; if (this.aside > 0 || this.walk.moving || this.job || this.aiding) return; this.aside = 0.3; const off = L.raised ? inLine(L, this.pos.x, this.pos.z) : Infinity, door = this.order === 'follow' && L.speed < 0.8 && this.inDoorway(this.pos.x, this.pos.z); if (off >= SENSE.line && !door) return;
    const fx = -Math.sin(L.yaw), fz = -Math.cos(L.yaw), side = (this.pos.x - L.pos.x) * -fz + (this.pos.z - L.pos.z) * fx >= 0 ? 1 : -1;
    for (const k of [side, -side]) for (const r of [1.6, 2.4, 3.2]) { const x = this.pos.x - fz * k * r, z = this.pos.z + fx * k * r; if (this.w.nav.walkable(x, z) && this.w.nav.straight(this.pos.x, this.pos.z, x, z) && !this.inDoorway(x, z) && !(L.raised && inLine(L, x, z) < SENSE.line)) { this.walk.go(x, z, 0.3); if (this.anchor) this.anchor = { x, z }; this.aside = 1.5; return; } }
  }
  /** Lost the way: walk back along the leader's own footsteps before anything else is tried. */
  private retrace(dt: number, trail: readonly Point[]) {
    if (!this.walk.lost || (this.backtrack -= dt) > 0) return; this.backtrack = 1; for (let i = trail.length - 1; i >= 0; i--) { const t = trail[i]; if (this.w.nav.path(this.pos.x, this.pos.z, t.x, t.z)) { this.walk.lost = false; this.walk.go(t.x, t.z, 0.6); this.think = 1.5; return; } }
  }
  /** Documented fallback: only while following, only without a route, only out of sight and away from the player. */
  private catchUp(dt: number) {
    const L = this.w.leader, d = Math.hypot(L.pos.x - this.pos.x, L.pos.z - this.pos.z); this.stranded = this.walk.lost && d > CATCH_UP.distance ? this.stranded + dt : Math.max(0, this.stranded - dt); if (this.stranded < CATCH_UP.after) return;
    for (const back of [11, 8, 14, 6]) for (const turn of [0, 0.5, -0.5, 1, -1]) { const a = L.yaw + turn, q = this.w.nav.nearest(L.pos.x + Math.sin(a) * back, L.pos.z + Math.cos(a) * back, 2); if (!q || !this.w.nav.path(q.x, q.z, L.pos.x, L.pos.z)) continue; this.walk.place(q.x, q.z, this.w.ground(q.x, q.z, 1e3)); this.stranded = 0; this.fallbacks++; return; }
  }

  update(dt: number, others: readonly Neighbour[], enemyNear: boolean, trail: readonly Point[] = [], friends: readonly SquadMember[] = []) {
    this.flinch = Math.max(0, this.flinch - dt * 3);
    if (this.down) { this.downFor += dt; this.walk.stop(); this.walk.update(dt, 0, null, []); this.eye = damp(this.eye, 0.35, 5, dt); this.aiming = 0; this.enemy = null; this.gaze = null; this.aiding = null; this.shelter = null; return; }
    this.downFor = 0; const L = this.w.leader; this.gun.update(dt); if (this.pending && (this.act -= dt) <= 0) this.begin();
    let speed = 1.5; const following = this.order === 'follow';
    if (following) this.seekShelter(dt, enemyNear); else this.shelter = null; this.makeWay(dt);
    if (this.aiding) { this.aid(dt); speed = enemyNear ? 4.6 : 4; this.crouched = !this.walk.moving; }
    else if (following && this.shelter) { speed = 4.6; this.crouched = !this.walk.moving; }
    else if (following) { const d = Math.hypot(L.pos.x - this.pos.x, L.pos.z - this.pos.z); this.retrace(dt, trail); this.follow(dt, d > 6); speed = d > 9 ? 5.7 : d > 4.5 ? Math.max(3.4, L.speed + 1) : Math.max(1.3, L.speed + 0.35); this.catchUp(dt); this.crouched = L.crouched && d < 16; }
    else { speed = enemyNear ? 3.8 : 3; if (!this.walk.moving && this.anchor && this.walk.distanceTo(this.anchor) > 1.6) this.walk.go(this.anchor.x, this.anchor.z, 0.5); this.crouched = !this.walk.moving && (this.order === 'cover' || L.crouched || enemyNear); }
    if (this.job && !this.walk.moving) { if (this.walk.lost) { this.job = null; this.say('cannot'); this.order = 'follow'; } else if ((this.job.left -= dt) <= 0) { const t = this.job.target; this.job = null; this.w.handle(t, this); this.order = 'follow'; } }
    if (this.aiding?.begun) { this.enemy = null; this.burst = 0; } else this.fight(dt, friends); const e = this.enemy, face = this.aiding?.begun ? Math.atan2(this.pos.x - this.aiding.who.pos.x, this.pos.z - this.aiding.who.pos.z) : e ? Math.atan2(this.pos.x - e.pos.x, this.pos.z - e.pos.z) : !following && !this.walk.moving ? this.watch : null; this.gaze = e ? { x: e.pos.x, y: e.pos.y + e.eye * 0.7, z: e.pos.z } : null;
    if (e && this.crouched && this.burst > 0) this.crouched = false; // rises to shoot
    this.aiming = damp(this.aiming, e ? 1 : enemyNear ? 0.45 : 0, 6, dt); this.eye = damp(this.eye, this.crouched ? LOW : STAND, 8, dt);
    this.walk.update(dt, this.crouched ? Math.min(speed, L.crouched ? 1.9 : 2.4) : speed, face, others);
  }
  private sight = 0;
  private fight(dt: number, friends: readonly SquadMember[]) {
    if ((this.sight -= dt) <= 0) {
      this.sight = 0.2; this.enemy = null; if (this.w.free()) { let bd = 65; const head = { x: this.pos.x, y: this.pos.y + STAND, z: this.pos.z };
        for (const e of this.w.enemies()) { if (!e.active || e.state === 'retreating') continue; const d = this.walk.distanceTo(e.pos); if (d < bd && this.w.shots.clear(head, { x: e.pos.x, y: e.pos.y + e.eye * 0.8, z: e.pos.z })) { bd = d; this.enemy = e; } } }
    }
    this.rest -= dt; const e = this.enemy; if (this.gun.empty) this.gun.startReload(); if (!e || this.rest > 0 || this.gun.reloading) return;
    if (this.burst <= 0) this.burst = this.gun.def.auto ? 2 + Math.floor(this.rnd() * 3) : 1;
    if (Math.abs(wrapAngle(Math.atan2(this.pos.x - e.pos.x, this.pos.z - e.pos.z) - this.yaw)) > 0.4) return;
    if (this.blockedBy(e.pos, this.w.leader.pos) || friends.some((f) => f !== this && !f.down && this.blockedBy(e.pos, f.pos))) { this.rest = 0.25; return; } // a friend stands in the way
    if (this.gun.fire()) { this.w.shoot(this, this.gun, { x: e.pos.x, y: e.pos.y + e.eye * 0.66, z: e.pos.z }, 2.6 * this.role.aim * (this.speed > 0.5 ? 1.7 : 1)); if (--this.burst <= 0) this.rest = this.role.rest * (0.8 + this.rnd() * 0.5); }
  }
  private blockedBy(to: Vec3, p: Vec3) { const dx = to.x - this.pos.x, dz = to.z - this.pos.z, l = Math.hypot(dx, dz) || 1, a = ((p.x - this.pos.x) * dx + (p.z - this.pos.z) * dz) / l; return a > 0.3 && a < l && Math.abs((p.x - this.pos.x) * dz - (p.z - this.pos.z) * dx) / l < 0.55; }
  /** Seconds this person has been down. */ get waiting() { return this.downFor; }
}

export interface SquadSave { order: OrderId; members: { id: string; x: number; z: number; health: number }[] }
/** The companions as a unit: who is in it, what they were told and what their experience adds. */
export class Squad {
  readonly members: SquadMember[] = []; order: OrderId = 'follow'; private quietFor = 0; private warned = 0; private hadContact = false; private resupplied = false; private readonly trail: Point[] = []; private reportIn = 3; private reported = 0; private aidIn = 0;
  constructor(readonly world: SquadWorld, private readonly own: Trait) {}
  get active() { return this.members.length > 0; }
  has(t: Trait) { return this.own === t || this.members.some((m) => !m.down && m.role.trait === t); }
  get(id: string) { return this.members.find((m) => m.id === id); }
  join(m: SquadMember) { this.members.push(m); }
  /** Somebody stays behind. */ part(id: string) { const i = this.members.findIndex((m) => m.id === id); if (i >= 0) this.members.splice(i, 1); }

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
    const last = this.trail[this.trail.length - 1]; if (!last || Math.hypot(last.x - L.pos.x, last.z - L.pos.z) > 1.8) { this.trail.push({ x: L.pos.x, z: L.pos.z }); if (this.trail.length > 24) this.trail.shift(); }
    this.lookAfter(dt, contact); if (!contact) this.observe(dt); else { this.reported = 0; this.reportIn = 12; }
    for (const m of this.members) {
      const near: Neighbour[] = [{ x: L.pos.x, z: L.pos.z, radius: 0.55 }]; for (const o of this.members) if (o !== m) near.push({ x: o.pos.x, z: o.pos.z, radius: 0.7 }); for (const o of others) if (Math.abs(o.x - m.pos.x) < 2 && Math.abs(o.z - m.pos.z) < 2) near.push(o);
      m.update(dt, near, contact, this.trail, this.members);
    }
  }
  /** Somebody who is still standing goes to somebody who is not, unless that would mean walking into fire. */
  private lookAfter(dt: number, contact: boolean) {
    if ((this.aidIn -= dt) > 0) return; this.aidIn = 0.5; const { enemies, shots } = this.world;
    for (const d of this.members) { if (!d.down || d.waiting < SENSE.aidAfter || this.members.some((m) => m.aiding?.who === d)) continue;
      if (contact && enemies().some((e) => e.active && e.engaged && Math.hypot(e.pos.x - d.pos.x, e.pos.z - d.pos.z) < 45 && shots.clear({ x: e.pos.x, y: e.pos.y + e.eye, z: e.pos.z }, { x: d.pos.x, y: d.pos.y + 0.9, z: d.pos.z }))) continue;
      const m = this.members.filter((x) => !x.down && !x.busy && x.walk.distanceTo(d.pos) < SENSE.aidReach).sort((a, b) => a.walk.distanceTo(d.pos) - b.walk.distanceTo(d.pos))[0]; m?.help(d);
    }
  }
  /** Before anybody is alarmed: how many, where, how far. Only what a companion can see from where they stand. */
  private observe(dt: number) {
    if ((this.reportIn -= dt) > 0) return; this.reportIn = 1; const { enemies, shots } = this.world, L = this.world.leader; if (!enemies().length) return;
    for (const m of this.members) { if (m.down) continue; const seen = enemies().filter((e) => e.active && m.walk.distanceTo(e.pos) < SENSE.report && shots.clear({ x: m.pos.x, y: m.pos.y + m.eye, z: m.pos.z }, { x: e.pos.x, y: e.pos.y + e.eye * 0.8, z: e.pos.z })); if (seen.length <= this.reported) continue;
      const x = seen.reduce((a, e) => a + e.pos.x, 0) / seen.length - L.pos.x, z = seen.reduce((a, e) => a + e.pos.z, 0) / seen.length - L.pos.z, w = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round(Math.atan2(x, -z) / (Math.PI / 4)) % 8) + 8) % 8];
      this.reported = seen.length; this.reportIn = SENSE.reportEvery; const t = m.role.report.replace('{n}', ['nobody', 'one', 'two', 'three', 'four', 'five'][seen.length] ?? 'many').replace('{w}', w).replace('{d}', String(Math.max(10, Math.round(Math.hypot(x, z) / 10) * 10))); this.world.emit({ type: 'bark', speaker: m.name, text: t.replace(/(^|\. )([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase()) }); return; }
  }
  /** The support role shares ammunition once per mission. */
  resupply(need: boolean) { if (!need || this.resupplied) return false; const m = this.members.find((x) => x.role.trait === 'support' && !x.down && Math.hypot(x.pos.x - this.world.leader.pos.x, x.pos.z - this.world.leader.pos.z) < 6); if (!m) return false; this.resupplied = true; m.say('trait'); return true; }
  serialize(): SquadSave { return { order: this.order, members: this.members.map((m) => ({ id: m.id, x: m.pos.x, z: m.pos.z, health: clamp(m.vitals.fraction, 0, 1) })) }; }
}
