import RAPIER from '@dimforge/rapier3d-compat';
import { ZONES, type Zone } from '../../data/combat/weapons';
import type { SurfaceKind, Vec3 } from './events';

/** Somebody who can be hit. `eye` is the height of the eyes above the feet, so crouching shrinks the target. */
export interface Body { id: string; side: 'player' | 'squad' | 'enemy' | 'civilian'; pos: Vec3; eye: number; standing: boolean }
export interface ShotHit { point: Vec3; normal: Vec3; distance: number; surface: SurfaceKind; target: Body | null; zone: Zone | null }

const RADIUS = { head: 0.125, torso: 0.225, limb: 0.17 };
/** Nearest distance along a ray to an upright capsule, or null. */
function rayCapsule(o: Vec3, d: Vec3, x: number, y0: number, y1: number, z: number, r: number): number | null {
  const ox = o.x - x, oz = o.z - z, a = d.x * d.x + d.z * d.z; let best = Infinity;
  if (a > 1e-9) { const b = ox * d.x + oz * d.z, c = ox * ox + oz * oz - r * r, h = b * b - a * c; if (h >= 0) { const t = (-b - Math.sqrt(h)) / a, y = o.y + d.y * t; if (t > 0 && y >= y0 && y <= y1) best = t; } }
  for (const cy of [y0, y1]) { const oy = o.y - cy, b = ox * d.x + oy * d.y + oz * d.z, c = ox * ox + oy * oy + oz * oz - r * r, h = b * b - c; if (h >= 0) { const t = -b - Math.sqrt(h); if (t > 0 && t < best) best = t; } }
  return best === Infinity ? null : best;
}
/** Tests the three hit volumes of a body: head, torso and legs. */
export function hitBody(o: Vec3, d: Vec3, b: Body, max: number): { t: number; zone: Zone } | null {
  const { x, y, z } = b.pos, reach = 1.2, fx = x - o.x, fy = y + b.eye * 0.55 - o.y, fz = z - o.z, along = fx * d.x + fy * d.y + fz * d.z; if (along < -reach || along > max + reach || fx * fx + fy * fy + fz * fz - along * along > reach * reach) return null;
  let best: { t: number; zone: Zone } | null = null; const e = b.eye;
  for (const [zone, y0, y1] of [['head', e - 0.02, e + 0.04], ['torso', e * 0.56, e - 0.36], ['limb', 0.16, e * 0.5]] as [Zone, number, number][]) { const t = rayCapsule(o, d, x, y + y0, y + Math.max(y0 + 0.02, y1), z, RADIUS[zone]); if (t !== null && t <= max && (!best || t < best.t)) best = { t, zone }; }
  return best;
}
export const zoneDamage = (base: number, zone: Zone) => base * ZONES[zone];

/** Traces shots and sight lines against the real world colliders and the people in it. */
export class Ballistics {
  constructor(private readonly world: RAPIER.World, private readonly surfaces: ReadonlyMap<number, SurfaceKind>, private readonly solid: (c: RAPIER.Collider) => boolean) {}
  /** Distance to the first piece of scenery. People never block this. */
  private wall(o: Vec3, d: Vec3, max: number) { return this.world.castRayAndGetNormal(new RAPIER.Ray(o, d), max, true, undefined, undefined, undefined, undefined, this.solid); }
  /** True when nothing solid lies between two points. */
  clear(a: Vec3, b: Vec3) { const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, l = Math.hypot(dx, dy, dz); if (l < 0.05) return true; return !this.world.castRay(new RAPIER.Ray(a, { x: dx / l, y: dy / l, z: dz / l }), l - 0.04, true, undefined, undefined, undefined, undefined, this.solid); }
  trace(o: Vec3, d: Vec3, max: number, bodies: Iterable<Body>, shooter: string): ShotHit {
    const w = this.wall(o, d, max), far = w ? w.timeOfImpact : max; let best: { t: number; zone: Zone } | null = null, who: Body | null = null;
    for (const b of bodies) { if (b.id === shooter || !b.standing) continue; const h = hitBody(o, d, b, best?.t ?? far); if (h) { best = h; who = b; } }
    const t = best?.t ?? far, point = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
    if (best) return { point, normal: { x: -d.x, y: -d.y, z: -d.z }, distance: t, surface: 'person', target: who, zone: best.zone };
    return { point, normal: w ? w.normal : { x: -d.x, y: -d.y, z: -d.z }, distance: t, surface: w ? this.surfaces.get(w.collider.handle) ?? 'stone' : 'none', target: null, zone: null };
  }
}
/** Direction for a yaw and pitch: yaw 0 faces -Z, positive pitch looks up. */
export const direction = (yaw: number, pitch: number): Vec3 => { const c = Math.cos(pitch); return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c }; };
/** Tilts a direction by a random amount inside a cone. */
export function scatter(d: Vec3, degrees: number, rnd: () => number): Vec3 {
  const r = Math.tan((degrees * Math.PI) / 180) * Math.sqrt(rnd()), a = rnd() * Math.PI * 2, h = Math.hypot(d.x, d.z) || 1e-6, rx = -d.z / h, rz = d.x / h, ux = -d.x * d.y / h, uy = h, uz = -d.z * d.y / h, c = Math.cos(a) * r, s = Math.sin(a) * r;
  const x = d.x + rx * c + ux * s, y = d.y + uy * s, z = d.z + rz * c + uz * s, l = Math.hypot(x, y, z); return { x: x / l, y: y / l, z: z / l };
}
