import type RAPIER from '@dimforge/rapier3d-compat';
import type { NPCDef } from '../../data/world/npcs';
import type { Routine, Station } from '../../data/story/routines';
import type { NavGrid, Point } from '../ai/NavGrid';
import { Walker, type GroundAt, type Neighbour } from '../ai/Walker';
import type { LivingState } from '../story/StoryDirector';
import type { Vec3 } from '../combat/events';
import type { InteractTarget } from '../interaction/InteractionManager';

/** People stop for a player this close, so a conversation partner never walks off. After `patience` seconds without a word they go on with their work. */
export const PATROL = { stopFor: 5.5, patience: 40, doorway: 1.5, settle: 0.4, /** Seconds of quiet before anybody comes out again. */ calmAfter: 32, /** Metres at which people think less often. */ far: 85, everyFar: 6 };
export type NPCMood = 'routine' | 'called' | 'startled' | 'danger' | 'threatened';
export interface Surroundings { player: { x: number; z: number }; /** The mission or the story wants them at their post. */ needed: boolean; briefed: boolean; story: LivingState; doorways: readonly Point[]; others: readonly Neighbour[]; /** The player points a weapon at them. */ aimedAt: boolean }

/** One person who is not under orders: where they are in their routine, and what makes them leave it. */
export class NPCMotion {
  readonly walk: Walker; readonly routine: Routine; mood: NPCMood = 'routine'; /** Kneeling behind something. */ low = false; /** Somebody standing with them, for a word. */ company: NPCMotion | null = null; /** Where a scene wants them. Danger and a weapon pointed at them come first. */ mark: { x: number; z: number; yaw: number } | null = null;
  private at = 0; private wait: number; private near = 0; private alarm = 0; private react = 0; private source: Point | null = null; private flinch = 0; private hoped = 0; private owed = 0; private tick: number; private lead: { pos: Vec3; yaw: number; speed: number } | null = null; private led = { x: 0, y: 0, z: 0, yaw: 0, speed: 0 };
  constructor(readonly def: NPCDef, r: Routine, readonly target: InteractTarget, private readonly collider: RAPIER.Collider, nav: NavGrid, ground: GroundAt) {
    this.routine = { ...r, stations: r.stations.map((g) => (def.seat !== undefined || nav.walkable(g.x, g.z) ? g : { ...g, ...(nav.nearest(g.x, g.z, 2) ?? {}) })) }; this.seat = def.seat; this.walk = new Walker(nav, ground, def.x, target.y, def.z, def.yaw); this.wait = this.routine.stations[0].wait; this.tick = def.id.length;
  }
  get x() { return this.lead ? this.led.x : this.walk.pos.x; } get y() { return this.lead ? this.led.y : this.walk.pos.y; } get z() { return this.lead ? this.led.z : this.walk.pos.z; }
  get yaw() { return this.lead ? this.led.yaw : this.walk.yaw; } get speed() { return this.lead ? this.led.speed : this.walk.speed; }
  get station(): Station { return this.routine.stations[this.at]; } /** Standing at the place they meant to be. */ get settled() { return !this.walk.moving && this.walk.speed < 0.1 && (this.mood === 'routine' || this.mood === 'called') && this.walk.distanceTo(this.station) < 1.2; }
  private post = 0; /** Where the mission expects them now. */ get atPost() { return this.walk.distanceTo(this.routine.stations[this.post]) < 1.2; }
  /** Height of the seat they are on, if any. */ seat: number | undefined; /** Not here at all. */ absent = false; /** Has a place of their own and does not walk with the player. */ apart = false;
  /** Is somewhere else from now on, and stays there. */
  put(w: { x: number; z: number; yaw: number; seat?: number; habits?: Station['habits'] } | null, y: number) {
    this.apart = true; this.absent = !w; this.target.disabled = !w; this.collider.setEnabled(!!w && !this.lead); if (!w) { this.target.y = -500; return; } if (this.lead) return;
    this.seat = w.seat; this.routine.stations = [{ place: 'here', x: w.x, z: w.z, yaw: w.yaw, wait: 999, habits: w.habits }]; this.routine.danger = { ...this.routine.danger, x: w.x, z: w.z, yaw: w.yaw }; this.at = this.post = 0; this.wait = 999;
    this.walk.place(w.x, w.z, y + (w.seat ?? 0)); this.walk.yaw = w.yaw; const t = this.target; t.x = w.x; t.y = y + (w.seat ?? 0); t.z = w.z; t.height = w.seat === undefined ? 1.55 : 0.62; this.collider.setTranslation({ x: w.x, y: t.y + 0.9, z: w.z });
  }
  follow(l: { pos: Vec3; yaw: number; speed: number }) { this.lead = l; this.collider.setEnabled(false); this.target.soft = true; this.target.range = 2; this.mood = 'routine'; this.low = false; this.sync(); }
  /** No longer walks with the player. */ release() { this.lead = null; this.target.soft = false; }
  get following() { return this.lead !== null; }
  private sync() { const l = this.lead!; Object.assign(this.led, { x: l.pos.x, y: l.pos.y, z: l.pos.z, yaw: l.yaw, speed: l.speed }); this.target.x = l.pos.x; this.target.y = l.pos.y; this.target.z = l.pos.z; }

  /** A sound somebody would react to: `real` when it means danger, otherwise it only makes them look round. */
  hear(from: Point, real: boolean) { if (this.lead || this.absent) return; this.source = { x: from.x, z: from.z }; if (!real) { if (this.mood === 'routine') this.flinch = 1.6; return; } if (this.alarm <= 0) { this.react = this.routine.danger.react; this.walk.stop(); } this.alarm = PATROL.calmAfter; }

  update(step: number, s: Surroundings) {
    if (this.lead) { this.sync(); return; } if (this.absent) return; if (this.seat !== undefined) { this.alarm -= step; this.mood = s.aimedAt ? 'threatened' : this.alarm > 0 ? 'danger' : 'routine'; return; } // they sit where they sit
    const p = this.walk.pos, d = Math.hypot(s.player.x - p.x, s.player.z - p.z); this.owed += step; if (d > PATROL.far && ++this.tick % PATROL.everyFar) return; const dt = this.owed; this.owed = 0;
    this.flinch -= dt; this.alarm -= dt; let speed = this.routine.pace, face: number | null = null;
    if (s.aimedAt) { // hands off everything, eyes on the weapon, a step back
      this.mood = 'threatened'; this.low = false; face = Math.atan2(p.x - s.player.x, p.z - s.player.z); this.walk.stop();
    } else if (this.alarm > 0) {
      const g = this.routine.danger; this.mood = 'danger'; if ((this.react -= dt) > 0) face = this.source ? Math.atan2(p.x - this.source.x, p.z - this.source.z) : null;
      else { const there = this.walk.distanceTo(g) < 0.8; if (!there) this.walk.go(g.x, g.z, 0.4); else if (!this.walk.moving) face = g.yaw; this.low = g.low && !this.walk.moving; speed = g.speed; }
    } else if (this.mark) { this.mood = 'called'; this.low = false; const m = this.mark; if (this.walk.distanceTo(m) > PATROL.settle && d > 1.6) this.walk.go(m.x, m.z, 0.2); else this.walk.stop(); if (!this.walk.moving) face = m.yaw; }
    else face = this.work(dt, d, s);
    this.walk.update(dt, speed, face, [...s.others, { x: s.player.x, z: s.player.z, radius: 0.36 }]);
    const t = this.target; t.x = p.x; t.y = p.y; t.z = p.z; t.height = this.low ? 0.95 : 1.55; this.collider.setTranslation({ x: p.x, y: p.y + 0.9, z: p.z });
  }
  /** The ordinary evening. Returns the direction to face, or null to look where they walk. */
  private work(dt: number, d: number, s: Surroundings): number | null {
    this.low = false; const list = this.routine.stations, p = this.walk.pos; this.mood = this.flinch > 0 ? 'startled' : s.needed ? 'called' : 'routine';
    const inWay = s.doorways.some((g) => Math.hypot(g.x - p.x, g.z - p.z) < PATROL.doorway); this.post = Math.max(0, list.findIndex((x) => !this.unfit(x, s))); this.near = d < PATROL.stopFor ? this.near + dt : Math.max(0, this.near - dt * 0.5);
    const stopped = d < PATROL.stopFor && !inWay && (this.near < PATROL.patience || s.needed) && (!s.needed || d < 3.2 || this.atPost);
    if (stopped) { this.walk.stop(); return this.flinch > 0 && this.source ? Math.atan2(p.x - this.source.x, p.z - this.source.z) : this.walk.speed < 0.1 && this.walk.distanceTo(this.station) < 0.8 ? this.station.yaw : null; }
    if (s.needed) this.at = this.post; else if (this.unfit(list[this.at], s)) this.next(s); const g = list[this.at];
    if (this.walk.distanceTo(g) > PATROL.settle) { if (!this.walk.go(g.x, g.z, 0.12) && !s.needed) this.next(s); return null; }
    if (this.walk.moving) return null; if (!s.needed) { if (!this.company && this.hoped < (g.hope ?? 0)) this.hoped += dt; else if ((this.wait -= dt) < 0) this.next(s); }
    if (this.flinch > 0 && this.source) return Math.atan2(p.x - this.source.x, p.z - this.source.z); const c = this.company; return c && !c.walk.moving ? Math.atan2(p.x - c.x, p.z - c.z) : g.yaw;
  }
  private unfit(g: Station, s: Surroundings) { return typeof g.when === 'function' ? !g.when(s.story) : (g.when === 'after' && !s.briefed) || (g.when === 'before' && s.briefed); }
  private next(s: Surroundings) { const list = this.routine.stations; for (let i = 0; i < list.length; i++) { this.at = (this.at + 1) % list.length; if (!this.unfit(list[this.at], s)) break; } this.wait = list[this.at].wait; this.hoped = 0; }
}
/** Pairs up people who stand together with nothing pressing, so they turn to each other. */
export function gather(people: Iterable<NPCMotion>) {
  const list = [...people]; for (const a of list) { if (a.following || a.absent) { a.company = null; continue; } a.company = a.settled ? list.find((b) => b !== a && !b.following && !b.absent && b.settled && Math.hypot(a.x - b.x, a.z - b.z) < 5.8) ?? null : null; }
}
