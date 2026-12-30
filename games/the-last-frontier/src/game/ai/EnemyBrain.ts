import type { Difficulty } from '../../data/combat/difficulty';
import type { WeaponId } from '../../data/combat/weapons';
import { clamp, damp, mulberry32 } from '../../utils/math';
import { Firearm } from '../combat/Firearm';
import type { Ballistics, Body } from '../combat/Ballistics';
import type { CombatEvent, Vec3 } from '../combat/events';
import type { Vitals } from '../combat/Health';
import { findCover, type CoverSpot } from './Cover';
import type { NavGrid, Point } from './NavGrid';
import { exposure, SENSES, type Noise, type Sightable } from './Perception';
import { Walker, type GroundAt, type Neighbour } from './Walker';

export type EnemyState = 'idle' | 'patrol' | 'suspicious' | 'investigating' | 'alert' | 'cover' | 'retreating' | 'incapacitated' | 'gone';
export interface EnemyStop { x: number; z: number; yaw: number; wait: number }
/** nerve: stays in a losing fight. keen: notices sooner. aim: 1 is average, lower is better. */
export interface EnemyDef {
  /** Has been told to stay: whatever is heard further than this from the post is listened to, not looked for. */ holds?: number; id: string; name: string; trait: string; post: EnemyStop; route?: EnemyStop[]; weapon: WeaponId; nerve: number; keen: number; aim: number; lines: Partial<Record<'suspicious' | 'nothing' | 'contact' | 'cover' | 'retreat' | 'found' | 'power' | 'missing' | 'round', string>> }

/** The parts of the game an enemy may use. It never sees where the player is; it only gets `threats` to test its senses on. */
export interface EnemyWorld {
  readonly nav: NavGrid; readonly shots: Ballistics; readonly ground: GroundAt; readonly rules: Difficulty;
  threats(): readonly Sightable[]; forest(x: number, z: number): number; /** 1 in the dark, 0 by day or under a lamp. */ darkAt(x: number, z: number): number; emit(e: CombatEvent): void;
  shoot(by: EnemyBrain, gun: Firearm, at: Vec3, spread: number): void; raise(by: EnemyBrain, about: Vec3): void;
  /** Asks permission to shoot; only a few may do so at once. */ claim(by: EnemyBrain): boolean; release(by: EnemyBrain): void; /** Everybody of the same group, down or not. */ comrades(of: EnemyBrain): readonly EnemyBrain[];
}
/** Seconds without seeing a comrade before calling out, and how far a call carries. */
const MISSED = 70, EARSHOT = 60;
const STAND = 1.66, LOW = 1.06, WALK = 1.15, SEARCH = 1.7, RUN = 3.9, FLEE = 4.5;

/** One opponent: senses, memory, a small state machine and aimed fire. Randomness is seeded, so the same events give the same behaviour. */
export class EnemyBrain implements Body {
  readonly side = 'enemy' as const; state: EnemyState = 'idle'; readonly walk: Walker; readonly gun: Firearm; eye = STAND;
  /** 0 unaware, 1 certain. */ awareness = 0;
  /** Where the enemy believes somebody is. Never the live position unless it can see them. */ known: (Vec3 & { age: number; id: string | null }) | null = null;
  /** Sees its target right now. */ sees = false; aiming = 0; crouching = false; flinch = 0;
  private since = 0; private leg = 0; private wait: number; private readonly rnd: () => number; private look: number | null = null; private face: number | null = null;
  private callIn = -1; private react = 0; private burst = 0; private pause = 0; private spot: CoverSpot | null = null; private peek = 0; private pressure = 0; private wary = 1; private target: Sightable | null = null; private noticed = new Set<string>(); private challenged = false; private moveFor = 0;
  /** When each of the others was last seen, in seconds of this person's own time. */ private readonly lastSeen = new Map<string, number>(); private clock = 0; private called = -99; private wentRound = false;
  /** Has been persuaded to go, and walks. */ leaving = false; /** Listens to somebody and does nothing else for now. */ private truce = false;

  constructor(readonly def: EnemyDef, private readonly exit: Point, private readonly w: EnemyWorld, readonly vitals: Vitals, /** The encounter this person belongs to. */ readonly group = '') {
    const s = def.post, y = w.ground(s.x, s.z, 1e3); this.walk = new Walker(w.nav, w.ground, s.x, y, s.z, s.yaw); this.gun = new Firearm(def.weapon, 1e6);
    let h = 7; for (const c of def.id) h = (h * 31 + c.charCodeAt(0)) | 0; this.rnd = mulberry32(h); this.wait = s.wait * (0.6 + this.rnd() * 0.6); if (def.route?.length) this.state = 'patrol';
  }
  get id() { return this.def.id; } get pos() { return this.walk.pos; } get yaw() { return this.walk.yaw; }
  get standing() { return this.active; } get active() { return this.state !== 'incapacitated' && this.state !== 'gone'; }
  /** Fighting or fleeing, as opposed to merely curious. */ get engaged() { return this.state === 'alert' || this.state === 'cover' || this.state === 'retreating'; }

  private to(s: EnemyState) { if (s === this.state) return; const from = this.state; this.state = s; this.since = 0; this.w.emit({ type: 'enemy', id: this.id, state: s, from }); if (s !== 'alert' && s !== 'cover') { this.w.release(this); this.burst = 0; } }
  private say(k: keyof EnemyDef['lines']) { const t = this.def.lines[k]; if (t) this.w.emit({ type: 'bark', speaker: this.def.name, text: t }); }
  private remember(p: Vec3, id: string | null) { this.known = { x: p.x, y: p.y, z: p.z, age: 0, id }; }

  /** Goes home without a fight. */
  withdraw() { if (!this.active) return; this.truce = false; this.leaving = true; this.awareness = 0; this.sees = false; this.target = null; this.known = null; this.crouching = false; this.to('retreating'); this.walk.go(this.exit.x, this.exit.z, 1.5); }
  /** Stops to listen to somebody who has called out. Afterwards they know where the voice came from. */
  parley(on: boolean, from: Vec3 | null) {
    if (!this.active || this.leaving || this.truce === on) return; this.truce = on; if (from) this.remember(from, null);
    if (on) { this.walk.stop(); this.w.release(this); this.awareness = Math.max(this.awareness, 0.5); this.to('suspicious'); } else { this.awareness = Math.max(this.awareness, 0.8); this.moveFor = 0; this.to('investigating'); }
  }
  hear(n: Noise) {
    if (!this.active || this.state === 'retreating' || this.truce) return; const d = Math.hypot(n.at.x - this.pos.x, n.at.z - this.pos.z), open = n.kind === 'shot' || this.w.shots.clear({ x: this.pos.x, y: this.pos.y + STAND, z: this.pos.z }, { x: n.at.x, y: n.at.y + 1, z: n.at.z }), r = n.radius * this.w.rules.hearing * (open ? 1 : SENSES.muffled); if (d > r) return;
    if (this.def.holds && Math.hypot(n.at.x - this.def.post.x, n.at.z - this.def.post.z) > this.def.holds) { if (!this.known && this.wary === 1) { this.awareness = Math.max(this.awareness, 0.5); this.remember(n.at, null); } this.wary = 1.25; return; }
    const loud = 1 - d / r, blur = n.kind === 'steps' ? 0.5 : Math.min(9, d * 0.14), a = this.rnd() * 6.28, p = { x: n.at.x + Math.cos(a) * blur, y: n.at.y, z: n.at.z + Math.sin(a) * blur }; // sound gives a rough place, not an exact one
    if (n.kind === 'steps') this.awareness = Math.min(Math.max(this.awareness, 0.8), this.awareness + loud * 0.3 * this.def.keen); else if (n.kind === 'power') { this.awareness = Math.max(this.awareness, 0.82); this.say('power'); } else this.awareness = Math.max(this.awareness, n.kind === 'shot' ? 0.75 + loud * 0.2 : 0.4 + loud * 0.4);
    if (!this.sees && (n.kind !== 'steps' || this.awareness > SENSES.suspicious)) this.remember(p, null);
  }
  /** A shot struck or passed close by. */
  pressed(amount: number, from: Vec3, by: string) { if (!this.active) return; this.truce = false; if (this.leaving) { this.leaving = false; this.walk.stop(); this.to('investigating'); } this.pressure = Math.min(1.5, this.pressure + amount); this.awareness = Math.max(this.awareness, 0.95); if (!this.sees) { const e = 2 + this.rnd() * 3; this.remember({ x: from.x + (this.rnd() - 0.5) * e, y: from.y, z: from.z + (this.rnd() - 0.5) * e }, by); } }
  /** Another member of the group passes on what they know. */
  told(p: Vec3) { if (!this.active || this.engaged || this.truce) return; this.awareness = Math.max(this.awareness, 0.9); this.remember(p, null); this.to('investigating'); this.moveFor = 0; }
  hit() { this.flinch = 1; this.pressure = Math.min(1.5, this.pressure + 0.6); }
  fall() { this.walk.stop(); this.w.release(this); this.sees = false; this.target = null; this.crouching = true; this.aiming = 0; this.callIn = -1; this.to('incapacitated'); }

  /** Senses, about ten times a second. `dt` is the time since the last look. */
  think(dt: number) {
    if (!this.active || this.truce || this.leaving) return; const head = { x: this.pos.x, y: this.pos.y + this.eye, z: this.pos.z }; let best: Sightable | null = null, seen = 0, plain = false;
    for (const t of this.w.threats()) {
      if (!t.standing) continue; const e = exposure(this.walk, t, this.w.forest(t.pos.x, t.pos.z), this.w.darkAt(t.pos.x, t.pos.z)); if (e <= seen) continue;
      const hi = this.w.shots.clear(head, { x: t.pos.x, y: t.pos.y + t.eye, z: t.pos.z }), lo = this.w.shots.clear(head, { x: t.pos.x, y: t.pos.y + t.eye * 0.55, z: t.pos.z }); if (!hi && !lo) continue;
      seen = e * (hi && lo ? 1 : 0.6); best = t; plain = true;
    }
    const wary = this.engaged ? 2.5 : this.wary;
    if (best) this.awareness = clamp(this.awareness + (seen * SENSES.rate * this.w.rules.sight * this.def.keen * wary - (this.engaged ? 0 : SENSES.fade)) * dt, this.engaged ? 0.9 : 0, 1); // a glimpse too faint to outweigh forgetting is never noticed
    else this.awareness = Math.max(this.engaged ? 0.9 : 0, this.awareness - SENSES.fade * (this.state === 'investigating' ? 0.4 : 1) * dt);
    this.sees = plain && (this.awareness >= SENSES.alert || (this.engaged && seen > 0.02)); this.target = this.sees ? best : null;
    if (best && this.awareness >= SENSES.suspicious && (this.sees || seen > 0.05)) this.remember(best.pos, this.sees ? best.id : null);
    for (const c of this.w.comrades(this)) if (c.state === 'incapacitated' && c !== this && !this.noticed.has(c.id)) { // finds somebody lying down
      const d = Math.hypot(c.pos.x - this.pos.x, c.pos.z - this.pos.z), ahead = -(c.pos.x - this.pos.x) * Math.sin(this.yaw) - (c.pos.z - this.pos.z) * Math.cos(this.yaw); if (d < 22 && (ahead > 0 || d < 4) && this.w.shots.clear(head, { x: c.pos.x, y: c.pos.y + 0.4, z: c.pos.z })) { this.noticed.add(c.id); if (!this.engaged) { this.awareness = 0.95; this.remember(this.known ?? c.pos, null); this.say('found'); this.to('investigating'); this.w.raise(this, c.pos); } }
    }
    this.roll(dt, head); this.decide();
  }
  /** People on watch look out for each other. Somebody not seen for a long time is called; if nobody answers, somebody goes to look. */
  private roll(dt: number, head: Vec3) {
    this.clock += dt; if (this.engaged) return; const calm = this.state === 'idle' || this.state === 'patrol';
    for (const c of this.w.comrades(this)) { if (c === this) continue; const d = this.walk.distanceTo(c.pos); if (!this.lastSeen.has(c.id) || (c.active && d < 45 && this.w.shots.clear(head, { x: c.pos.x, y: c.pos.y + c.eye * 0.8, z: c.pos.z }))) { this.lastSeen.set(c.id, this.clock); continue; }
      if (!calm || this.noticed.has(c.id) || this.clock - this.lastSeen.get(c.id)! < MISSED || this.clock - this.called < 25) continue; this.called = this.clock; this.say('missing');
      if (c.active && d < EARSHOT) { this.lastSeen.set(c.id, this.clock); continue; } // an answer comes back
      const p = c.def.post; this.noticed.add(c.id); this.awareness = Math.max(this.awareness, 0.7); this.remember({ x: p.x, y: this.pos.y, z: p.z }, null); this.moveFor = 0; this.to('investigating'); return;
    }
  }
  private decide() {
    const a = this.awareness, calm = this.state === 'idle' || this.state === 'patrol'; if (this.state === 'retreating') return;
    if (this.sees && !this.engaged) { this.react = this.w.rules.reaction * (0.85 + this.rnd() * 0.3) * (this.challenged ? 0.6 : 1); if (!this.challenged) this.say('contact'); this.challenged = true; this.callIn = this.w.rules.callDelay; this.spot = null; this.walk.stop(); this.to('alert'); return; }
    if (calm && a >= SENSES.suspicious && this.known) { this.walk.stop(); this.say('suspicious'); this.to('suspicious'); }
    else if (this.state === 'suspicious' && a >= SENSES.investigate && this.known && this.since > 0.8) { this.moveFor = 0; this.to('investigating'); }
    else if (this.state === 'suspicious' && a < 0.2 && this.since > 2.2) this.settle();
    if (this.state === 'alert' || this.state === 'cover') {
      const group = this.w.comrades(this), fallen = group.filter((c) => !c.active).length / group.length;
      if (this.vitals.fraction < 0.3 * (1.3 - this.def.nerve) + 0.08 || fallen > this.def.nerve) { this.say('retreat'); this.to('retreating'); this.crouching = false; this.walk.go(this.exit.x, this.exit.z, 1.5); }
      else if (!this.sees && this.known && this.known.age > 6) { this.moveFor = 0; this.to('investigating'); }
    }
  }
  private settle() { this.known = null; this.wentRound = false; this.wary = 1.25; this.crouching = false; this.say('nothing'); this.to(this.def.route?.length ? 'patrol' : 'idle'); this.wait = 0; }

  /** Movement, posture and shooting, every step. */
  update(dt: number, others: readonly Neighbour[]) {
    if (!this.active) { this.eye = damp(this.eye, 0.35, 5, dt); this.flinch = 0; return; }
    this.since += dt; if (this.known) this.known.age += dt; this.flinch = Math.max(0, this.flinch - dt * 3); this.pressure = Math.max(0, this.pressure - dt * 0.35); this.gun.update(dt);
    if (this.callIn > 0 && (this.callIn -= dt) <= 0 && this.known) this.w.raise(this, this.known);
    let speed = WALK, ready = 0; this.face = null; const k = this.known, toward = k ? Math.atan2(this.pos.x - k.x, this.pos.z - k.z) : null;
    switch (this.state) {
      case 'idle': case 'patrol': this.patrol(dt); break;
      case 'suspicious': this.face = toward; ready = 0.35; break;
      case 'investigating': ready = 0.6; speed = k && k.age < 4 && this.awareness > 0.85 ? SEARCH * 1.35 : SEARCH; this.search(dt); break;
      case 'alert': case 'cover': ready = 1; speed = RUN; this.fight(dt, toward); break;
      case 'retreating': speed = this.leaving ? 1.7 : FLEE; if (!this.walk.moving) { if (this.walk.distanceTo(this.exit) < 4 || this.walk.lost || this.since > (this.leaving ? 150 : 40)) { this.to('gone'); return; } this.walk.go(this.exit.x, this.exit.z, 1.5); } break;
    }
    this.aiming = damp(this.aiming, ready, 6, dt); this.eye = damp(this.eye, this.crouching ? LOW : STAND, 7, dt);
    this.walk.update(dt, (this.crouching ? Math.min(speed, 1.6) : speed) * this.w.rules.speed, this.face, others);
  }
  private patrol(dt: number) {
    const stops = [this.def.post, ...(this.def.route ?? [])], s = stops[this.leg % stops.length], d = this.walk.distanceTo(s); this.crouching = false;
    if (d > 0.7) { this.walk.go(s.x, s.z, 0.35); return; }
    this.wait -= dt; this.look = s.yaw + Math.sin(this.since * 0.45 + this.leg) * 0.65; this.face = this.look; // looks slowly from side to side
    if (this.wait < 0 && stops.length > 1) { this.leg = (this.leg + 1) % stops.length; this.wait = stops[this.leg].wait * (0.7 + this.rnd() * 0.6); }
  }
  private search(dt: number) {
    const k = this.known; if (!k || this.since > this.w.rules.searchFor + 25) { this.settle(); return; }
    if (this.moveFor === 0) { this.moveFor = 1; this.walk.go(k.x, k.z, 1.2); }
    if (this.walk.moving) { this.look = null; return; }
    if (this.look === null) this.look = this.yaw; this.moveFor += dt; this.face = this.look + Math.sin((this.moveFor - 1) * 1.1) * 1.2; // stands and looks around
    if (this.moveFor > 5 && this.since < this.w.rules.searchFor) { this.moveFor = 1; const team = this.w.comrades(this).filter((c) => c.state === 'investigating'), a = ((team.indexOf(this) + this.rnd() * 0.8) / team.length) * 6.28, r = 4 + this.rnd() * 6, p = this.w.nav.nearest(k.x + Math.cos(a) * r, k.z + Math.sin(a) * r, 3); if (p) this.walk.go(p.x, p.z, 0.6); }
    else if (this.since >= this.w.rules.searchFor) { this.awareness = Math.min(this.awareness, 0.15); this.settle(); }
  }
  private fight(dt: number, toward: number | null) {
    const t = this.target, k = this.known; this.face = this.walk.moving && !this.sees ? null : toward; if (!k) { this.settle(); return; }
    if (this.react > 0) { this.react -= dt; if (this.state === 'alert' && this.react > this.w.rules.reaction * 0.5) return; }
    // while the others hold, one steady person goes round the last known place instead of waiting in front of it
    if (!this.wentRound && !this.sees && k.age > 3 && this.def.nerve >= 0.65 && this.w.comrades(this).some((c) => c !== this && c.active && c.engaged)) {
      this.wentRound = true; const dx = k.x - this.pos.x, dz = k.z - this.pos.z, d = Math.hypot(dx, dz) || 1, s = this.rnd() < 0.5 ? 1 : -1;
      for (const j of [s, -s]) { const p = this.w.nav.nearest(k.x - (dz / d) * 13 * j, k.z + (dx / d) * 13 * j, 3); if (p && this.walk.go(p.x, p.z, 0.8)) { this.spot = null; this.pause = 3; this.say('round'); if (this.state === 'cover') this.to('alert'); break; } }
    }
    if (!this.spot && this.pause <= 0 && !this.walk.moving) { // choose cover once, then again when it stops working
      this.spot = findCover(this.w.nav, this.w.shots, this.w.ground, this.pos, k, { taken: this.w.comrades(this).filter((c) => c !== this && c.active && c.spot).map((c) => c.spot!) }); this.pause = 2.5;
      if (this.spot) { this.walk.go(this.spot.x, this.spot.z, 0.35); this.say('cover'); this.to('cover'); }
    }
    this.pause -= dt; const there = !this.walk.moving; this.peek -= dt;
    if (there) { // rise to shoot, drop to reload or when shots land close
      if (this.gun.empty) this.gun.startReload(); const hide = this.gun.reloading > 0 || this.pressure > 0.75;
      if (this.spot) { if (this.peek <= 0) this.peek = this.crouching && !hide ? 2.2 + this.rnd() * 1.6 : -1; this.crouching = hide || (this.peek <= 0 && this.burst === 0); if (this.peek <= -1) this.peek = 0.9 + this.rnd() * 1.4; if (!this.crouching && !this.sees && this.since > 5) { this.spot = null; this.pause = 0.5; } } else this.crouching = hide;
    } else this.crouching = false;
    if (!t || this.react > 0 || this.gun.reloading > 0 || (this.crouching && this.spot)) { if (this.burst === 0) this.w.release(this); return; }
    if (this.burst === 0) { if (this.w.claim(this)) this.burst = this.gun.def.auto ? 3 + Math.floor(this.rnd() * 3) : 2; else return; }
    if (this.burst < 0) { this.burst = Math.min(0, this.burst + dt); return; }
    if (this.gun.empty) { this.burst = 0; this.w.release(this); return; }
    if (this.gun.fire()) {
      const R = this.w.rules, wild = 1 + t.speed * 0.1 + this.pressure * 0.7 + (this.walk.speed > 0.5 ? 0.6 : 0); this.w.shoot(this, this.gun, { x: t.pos.x, y: t.pos.y + t.eye * 0.68, z: t.pos.z }, clamp(R.enemySpread * this.def.aim * wild, 0.5, 9));
      if (--this.burst <= 0) { this.burst = -(0.9 + this.rnd() * 0.9); this.w.release(this); }
    }
  }
  /** Used when a checkpoint is restored. */
  settleAs(state: 'down' | 'gone') { this.state = state === 'down' ? 'incapacitated' : 'gone'; this.eye = 0.35; this.vitals.health = 0; this.vitals.down = true; }
}
