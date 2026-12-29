import * as THREE from 'three';
import { CAMERA } from '../../app/gameConfig';
import { clamp, damp, smoothstep } from '../../utils/math';
import type { PhysicsManager } from '../physics/PhysicsManager';
import type { PlayerController } from '../player/PlayerController';
import { HeadMotion } from './HeadMotion';

/** Something that holds the player's attention: a face, a console, a page. */
export interface Framing { at: THREE.Vector3; /** Vertical field of view it is seen with. */ fov: number; /** Metres the head moves towards it at most. */ lean: number; /** Never lean closer than this. */ near: number }

/** The player's eyes, and the only camera there is during play. */
export class PlayerCamera {
  /** How far the weapon is aimed, its magnification, and whether that comes from a scope. */ aim = 0; zoom = 1; scoped = false;
  /** Set during conversations and inspections. */ framing: Framing | null = null;
  readonly head = new HeadMotion();
  /** Raised by the engine, used up by the next frame. */ landed = 0; jumped = false;
  private lean = 0; private readonly base = new THREE.Vector3(); private readonly eye = new THREE.Vector3(); private readonly from = new THREE.Vector3(); private readonly d = new THREE.Vector3(); private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  constructor(readonly camera: THREE.PerspectiveCamera, private readonly physics: PhysicsManager) {}
  /** The picture through the scope has taken over from the weapon. */
  get throughScope() { return this.scoped && this.aim > 0.86; }

  /** Places the lens for a drawn frame between two steps and returns the point between the player's feet. */
  update(p: PlayerController, alpha: number, dt: number, fov: number, sway: number) {
    const cam = this.camera, b = this.base.set(p.prev.x + (p.pos.x - p.prev.x) * alpha, p.prev.y + (p.pos.y - p.prev.y) * alpha, p.prev.z + (p.pos.z - p.prev.z) * alpha), s = Math.sin(p.yaw), c = Math.cos(p.yaw), f = this.framing;
    this.head.update({ gait: p.prevGait + (p.gait - p.prevGait) * alpha, speed: p.grounded ? p.move.horizontalSpeed : 0, strafe: p.grounded ? p.move.vx * c - p.move.vz * s : 0, crouched: p.crouched, landed: this.landed, jumped: this.jumped, aim: this.aim }, sway, dt); this.landed = 0; this.jumped = false;
    const h = this.head; this.eye.set(b.x + c * h.x - s * CAMERA.forward, b.y + p.eye + h.y, b.z - s * h.x - c * CAMERA.forward);
    // leaning towards a face or an object
    this.lean = damp(this.lean, f ? 1 : 0, 3.2, dt); if (f && this.lean > 0.001) { this.d.subVectors(f.at, this.eye); const far = this.d.length(); this.eye.addScaledVector(this.d.divideScalar(far || 1), clamp(far - f.near, 0, f.lean) * this.lean); }
    this.keepClear(p, b); cam.position.copy(this.eye); cam.quaternion.setFromEuler(this.e.set(p.viewPitch, p.viewYaw, h.roll));
    const zoomed = 1 + (this.zoom - 1) * (this.scoped ? smoothstep(0.55, 1, this.aim) : this.aim), wide = fov + (p.move.sprinting && p.move.horizontalSpeed > 4 ? 4 * sway : 0);
    const want = f ? Math.min(f.fov, fov) : zoomed > 1.001 ? (Math.atan(Math.tan((wide * Math.PI) / 360) / zoomed) * 360) / Math.PI : wide, next = damp(cam.fov, want, f || this.lean > 0.1 ? 3.6 : this.zoom > 1 ? 18 : 7, dt);
    if (Math.abs(next - cam.fov) > 0.005) { cam.fov = next; cam.updateProjectionMatrix(); }
    return b;
  }
  /** The middle of the player's body is always free, so the eye may only go where a small ball can follow from there. */
  private keepClear(p: PlayerController, b: THREE.Vector3) {
    this.from.set(b.x, b.y + Math.min(p.eye, p.height - 0.36), b.z); const far = this.d.subVectors(this.eye, this.from).length(); if (far < 1e-4) return; this.d.divideScalar(far);
    const free = Math.max(0, this.physics.sweep(this.from, this.d, far, p.collider, CAMERA.clearance) - 0.01); if (free < far - 0.011) this.eye.copy(this.from).addScaledVector(this.d, free);
  }
}
