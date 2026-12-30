import RAPIER from '@dimforge/rapier3d-compat';
import { clamp } from '../../utils/math';
import type { SurfaceKind } from '../combat/events';
import type { PhysicsManager } from '../physics/PhysicsManager';
import type { DoorDef } from '../world/StructureBuilder';
import type { InteractTarget } from './InteractionManager';

/** How a leaf moves. `side` keeps it clear of whoever pushed it. */
const OPEN = 1.68, TIME = 0.75, THICK = 0.06, GAP = 0.02;
interface Person { x: number; z: number }

/** One leaf on a hinge. The angle is the only state; the picture and the collider both follow it. */
export class Door {
  /** 0 shut, 1 fully open. */ amount: number; /** Which way it swings, +1 or -1. */ side = 1; want: boolean;
  readonly target: InteractTarget; private readonly body: RAPIER.RigidBody; readonly collider: RAPIER.Collider;
  constructor(readonly def: DoorDef, physics: PhysicsManager) {
    this.want = def.open; this.amount = def.open ? 1 : 0; this.side = def.side;
    this.body = physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(def.hinge[0], def.hinge[1], def.hinge[2]));
    this.collider = physics.world.createCollider(RAPIER.ColliderDesc.cuboid(def.w / 2 - GAP, def.h / 2 - GAP, THICK / 2).setTranslation(def.w / 2, def.h / 2, 0), this.body); this.turn(true);
    this.target = { id: `door_${def.id}`, kind: 'door', label: def.label, verb: '', x: 0, y: def.hinge[1], z: 0, height: 1.05, range: 2.4, narrow: true }; this.describe();
  }
  /** Rotation of the leaf about its hinge, world space. */
  get yaw() { return this.def.yaw + this.angle(this.amount); }
  private angle(k: number) { return this.side * (this.def.swing ?? OPEN) * k * k * (3 - 2 * k); }
  get isOpen() { return this.want; }
  private turn(now: boolean) { const a = this.yaw / 2, q = { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }; if (now) this.body.setRotation(q, true); this.body.setNextKinematicRotation(q); }
  private describe() { const t = this.target, r = this.def.w * 0.62; t.verb = this.want ? 'Close' : 'Open'; t.x = this.def.hinge[0] + Math.cos(this.yaw) * r; t.z = this.def.hinge[2] - Math.sin(this.yaw) * r; }
  /** Distance from somebody to the leaf when it stands at `k`. */
  private gap(p: Person, k: number) { const a = this.def.yaw + this.angle(k), ux = Math.cos(a), uz = -Math.sin(a), dx = p.x - this.def.hinge[0], dz = p.z - this.def.hinge[2], t = clamp(dx * ux + dz * uz, 0, this.def.w); return Math.hypot(dx - ux * t, dz - uz * t); }
  /** The leaf always swings away from the person who opens it. */
  toggle(by: Person) { if (!this.want && this.amount === 0) this.side = this.sideOf(by) > 0 ? 1 : -1; this.want = !this.want; this.describe(); return this.want; }
  /** Positive when a point lies on the side the doorway faces. */
  private sideOf(p: Person) { return (p.x - this.def.hinge[0]) * Math.sin(this.def.yaw) + (p.z - this.def.hinge[2]) * Math.cos(this.def.yaw); }
  /** Moves the leaf. It stops short of anybody standing in its way and carries on when they have left. */
  update(dt: number, people: readonly Person[]) {
    const to = this.want ? 1 : 0; if (this.amount === to) return false;
    const next = to > this.amount ? Math.min(1, this.amount + dt / TIME) : Math.max(0, this.amount - dt / TIME); if (people.some((p) => this.gap(p, next) < 0.46 && this.gap(p, next) < this.gap(p, this.amount))) return false;
    this.amount = next; this.turn(false); this.describe(); return true;
  }
  /** Moved by the story rather than by a hand. Null gives it back to whoever pushes it. */
  hold(open: boolean | null) { this.target.disabled = open !== null; if (open !== null && open !== this.want) { this.want = open; this.describe(); } }
  /** At once, for loading a game. */
  set(open: boolean, side = this.side) { this.want = open; this.side = side; this.amount = open ? 1 : 0; this.turn(true); this.describe(); }
  near(p: Person) { return Math.hypot(p.x - this.def.x, p.z - this.def.z); }
  /** How far, and which way, somebody has to give so that the leaf does not hold them fast. */
  away(p: Person) { const a = this.yaw, ux = Math.cos(a), uz = -Math.sin(a), dx = p.x - this.def.hinge[0], dz = p.z - this.def.hinge[2], t = clamp(dx * ux + dz * uz, 0, this.def.w), ox = dx - ux * t, oz = dz - uz * t, d = Math.hypot(ox, oz); return d > 0.385 || d < 1e-3 ? null : { x: (ox / d) * (0.4 - d), z: (oz / d) * (0.4 - d) }; }
  touching(p: Person) { return this.gap(p, this.amount) < 0.38; }
}

/** Every door in the valley. */
export class Doors {
  readonly list: Door[];
  constructor(defs: readonly DoorDef[], physics: PhysicsManager, surfaces: Map<number, SurfaceKind>) { this.list = defs.map((d) => new Door(d, physics)); for (const d of this.list) surfaces.set(d.collider.handle, d.def.mat === 'steel' ? 'metal' : 'wood'); }
  /** Out of the way of any leaf that somebody is pressed against. */ away(p: Person) { for (const d of this.list) if (d.near(p) < 2.4) { const a = d.away(p); if (a) return a; } return null; }
  owns(collider: number) { return this.list.some((d) => d.collider.handle === collider); }
  get(target: string) { return this.list.find((d) => d.target.id === target); }
  /** `walkers` are people who open doors for themselves on their way through. */
  update(dt: number, player: Person, walkers: readonly (Person & { speed: number })[]) {
    for (const d of this.list) { if (!d.isOpen && d.amount === 0 && !d.target.disabled) { const w = walkers.find((p) => p.speed > 0.25 && d.near(p) < 1.25); if (w) d.toggle(w); } d.update(dt, [player, ...walkers]); }
  }
  serialize() { return this.list.filter((d) => d.isOpen).map((d) => (d.side > 0 ? d.def.id : `${d.def.id}-`)); }
  /** Saves from before there were doors keep each door the way the valley starts. Nobody is ever restored inside a leaf. */
  restore(open: readonly string[] | undefined, player: Person) {
    for (const d of this.list) { if (open) { const back = open.includes(`${d.def.id}-`); d.set(back || open.includes(d.def.id), back ? -1 : 1); } if (d.touching(player)) d.set(!d.isOpen); }
  }
}
