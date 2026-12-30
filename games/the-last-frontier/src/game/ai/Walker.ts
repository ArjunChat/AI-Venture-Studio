import { damp, dampAngle, wrapAngle } from '../../utils/math';
import type { Vec3 } from '../combat/events';
import type { NavGrid, Point } from './NavGrid';

export type GroundAt = (x: number, z: number, near: number) => number;
export interface Neighbour { x: number; z: number; radius: number }

/** Moves one computer-controlled person along walkable ground: path, speed, turning and keeping a polite distance. */
export class Walker {
  readonly pos: Vec3; yaw: number; speed = 0;
  /** Actual velocity over the ground, for animation. */ vx = 0; vz = 0;
  private path: Point[] = []; private goal: Point | null = null; private within = 0.3; private stuck = 0; private retry = 0;
  /** Set when no path exists or somebody stays wedged. */ lost = false;
  constructor(private readonly nav: NavGrid, private readonly ground: GroundAt, x: number, y: number, z: number, yaw: number) { this.pos = { x, y, z }; this.yaw = yaw; }

  get moving() { return this.goal !== null; } get target() { return this.goal; }
  distanceTo(p: Point) { return Math.hypot(p.x - this.pos.x, p.z - this.pos.z); }
  /** Heads for a point. Asking again for nearly the same point keeps the current path. */
  go(x: number, z: number, within = 0.3, careful = false) {
    if (Math.hypot(x - this.pos.x, z - this.pos.z) <= within) { this.stop(); return true; }
    this.within = within; if (this.goal && Math.hypot(this.goal.x - x, this.goal.z - z) < 0.6) return true; if (this.lost && this.retry > 0) return false;
    const p = this.nav.path(this.pos.x, this.pos.z, x, z, careful); this.goal = { x, z }; this.stuck = 0;
    if (!p) { this.lost = true; this.retry = 1.5; this.goal = null; this.path = []; return false; }
    this.lost = false; this.path = p; return true;
  }
  stop() { this.goal = null; this.path = []; this.stuck = 0; }
  place(x: number, z: number, y: number) { this.pos.x = x; this.pos.y = y; this.pos.z = z; this.stop(); this.speed = 0; this.lost = false; }

  /** `face` overrides the heading, for people who move while watching something. */
  update(dt: number, maxSpeed: number, face: number | null, others: readonly Neighbour[]) {
    const p = this.pos, x0 = p.x, z0 = p.z; this.retry -= dt; let mx = 0, mz = 0, want = 0;
    if (this.goal) {
      while (this.path.length > 1 && Math.hypot(this.path[0].x - p.x, this.path[0].z - p.z) < 0.35) this.path.shift();
      const n = this.path[0], dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz), last = this.path.length === 1;
      if (last && d <= Math.max(0.12, this.within)) this.stop(); else { mx = dx / d; mz = dz / d; want = last ? Math.min(maxSpeed, d * 2.4 + 0.35) : maxSpeed; }
    }
    // lean away from people who are too close; the push fades out with distance
    let px = 0, pz = 0; for (const o of others) { const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), room = o.radius + 0.42; if (d < room && d > 1e-3) { const k = (room - d) / room; px += (dx / d) * k; pz += (dz / d) * k; } }
    const crowded = Math.hypot(px, pz) > 0.08; if (crowded) { mx += px * 1.9 - pz * 0.5 * (want ? 1 : 0); mz += pz * 1.9 + px * 0.5 * (want ? 1 : 0); if (!want) want = Math.min(0.9, maxSpeed); const l = Math.hypot(mx, mz) || 1; mx /= l; mz /= l; }
    const heading = want ? Math.atan2(-mx, -mz) : this.yaw, turn = face ?? heading, off = face === null && want && this.speed < 0.6 ? Math.abs(wrapAngle(heading - this.yaw)) : 0;
    if (want || face !== null) this.yaw = dampAngle(this.yaw, turn, face !== null ? 8 : 6.5, dt);
    this.speed = damp(this.speed, off > 1.2 ? Math.min(0.5, want) : want, want > this.speed ? 5 : 9, dt); if (!want && this.speed < 0.04) this.speed = 0;
    if (this.speed > 0 && (mx || mz)) {
      const s = this.speed * dt, nx = p.x + mx * s, nz = p.z + mz * s, free = !this.nav.walkable(p.x, p.z);
      if (free || this.nav.walkable(nx, nz)) { p.x = nx; p.z = nz; } else if (this.nav.walkable(nx, p.z)) p.x = nx; else if (this.nav.walkable(p.x, nz)) p.z = nz;
    }
    const moved = Math.hypot(p.x - x0, p.z - z0); if (moved > 0 || this.vx || this.vz) { const y = this.ground(p.x, p.z, p.y); p.y = Math.abs(y - p.y) > 0.5 ? y : damp(p.y, y, 18, dt); }
    this.vx = (p.x - x0) / dt; this.vz = (p.z - z0) / dt;
    if (this.goal && moved < maxSpeed * dt * 0.12) { this.stuck += dt; if (this.stuck > 1.2) { const g = this.goal; this.goal = null; this.stuck = 0; if (!this.go(g.x, g.z, this.within, true)) this.lost = true; } } else this.stuck = Math.max(0, this.stuck - dt * 2);
  }
}
