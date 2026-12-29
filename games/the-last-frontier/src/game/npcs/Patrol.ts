import type RAPIER from '@dimforge/rapier3d-compat';
import type { NPCDef } from '../../data/world/npcs';
import { damp, dampAngle, wrapAngle } from '../../utils/math';
import type { Vec3 } from '../combat/events';
import type { InteractTarget } from '../interaction/InteractionManager';

/** People stop for a player this close, so a conversation partner never walks off. */
export const PATROL = { speed: 0.92, stopFor: 5.5, arrive: 0.12 };

/** Position and heading of one person. Walks a fixed route between designated points; it never leaves the straight legs, which a test keeps clear of obstacles. */
export class NPCMotion {
  x: number; z: number; y: number; yaw: number; speed = 0;
  private leg = 0; private wait: number; private readonly stops: { x: number; z: number; yaw: number; wait: number }[];
  /** Somebody else decides where this person goes: they have joined the squad. */ private lead: { pos: Vec3; yaw: number; speed: number } | null = null;
  constructor(readonly def: NPCDef, readonly target: InteractTarget, private readonly collider: RAPIER.Collider, private readonly heightAt: (x: number, z: number) => number) {
    this.x = def.x; this.z = def.z; this.y = target.y; this.yaw = def.yaw; this.wait = 6; this.stops = [{ x: def.x, z: def.z, yaw: def.yaw, wait: 14 }, ...(def.route ?? [])];
  }
  follow(l: { pos: Vec3; yaw: number; speed: number }) { this.lead = l; this.collider.setEnabled(false); this.target.soft = true; this.target.range = 2; this.sync(); }
  get following() { return this.lead !== null; }
  private sync() { const l = this.lead!; this.x = this.target.x = l.pos.x; this.y = this.target.y = l.pos.y; this.z = this.target.z = l.pos.z; this.yaw = l.yaw; this.speed = l.speed; }
  /** `needed` sends the person back to their post, where the mission expects them. */
  update(dt: number, px: number, pz: number, needed: boolean) {
    if (this.lead) { this.sync(); return; }
    if (this.stops.length < 2) return;
    const near = Math.hypot(px - this.x, pz - this.z) < PATROL.stopFor, goal = this.stops[this.leg], dx = goal.x - this.x, dz = goal.z - this.z, d = Math.hypot(dx, dz), arrived = d < PATROL.arrive;
    if (arrived) {
      this.speed = damp(this.speed, 0, 14, dt); if (!near) this.yaw = dampAngle(this.yaw, goal.yaw, 2.6, dt);
      if ((this.wait -= dt) < 0 && !near && !(needed && this.leg === 0)) { this.leg = needed ? 0 : (this.leg + 1) % this.stops.length; this.wait = this.stops[this.leg].wait; }
      return;
    }
    const heading = Math.atan2(-dx, -dz), off = Math.abs(wrapAngle(heading - this.yaw)); if (!near) this.yaw = dampAngle(this.yaw, heading, 4.5, dt);
    this.speed = damp(this.speed, near || off > 0.7 ? 0 : Math.min(PATROL.speed, d * 1.6 + 0.2), 7, dt); if (this.speed < 0.02) return;
    const s = Math.min(d, this.speed * dt); this.x += (dx / d) * s; this.z += (dz / d) * s; this.y = this.heightAt(this.x, this.z);
    this.target.x = this.x; this.target.z = this.z; this.target.y = this.y; this.collider.setTranslation({ x: this.x, y: this.y + 0.9, z: this.z });
  }
}
