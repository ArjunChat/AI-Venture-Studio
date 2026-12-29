import * as THREE from 'three';
import { CAMERA, PLAYER } from '../../app/gameConfig';
import { damp } from '../../utils/math';
import type { PhysicsManager } from '../physics/PhysicsManager';
import type { PlayerController } from '../player/PlayerController';
import type { CameraPose } from './CameraController';

/** Over-the-shoulder boom. Sphere-casts keep the lens out of walls, terrain and trees. */
export class ThirdPersonCamera {
  private dist: number = CAMERA.tpsDistance; private shoulder: number = CAMERA.tpsShoulder;
  private pivotY = NaN;
  private readonly dir = new THREE.Vector3(); private readonly pivot = new THREE.Vector3();
  constructor(private physics: PhysicsManager) {}
  reset() { this.pivotY = NaN; this.dist = 0.6; }
  solve(p: PlayerController, base: THREE.Vector3, dt: number, out: CameraPose, aim = 0) {
    const top = base.y + CAMERA.tpsHeight - (PLAYER.eyeStand - p.eye);
    this.pivotY = Number.isNaN(this.pivotY) || Math.abs(this.pivotY - top) > 3 ? top : damp(this.pivotY, top, 16, dt);
    const origin = { x: base.x, y: this.pivotY, z: base.z }, rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw);
    const side = Math.max(0, this.physics.sweep(origin, { x: rx, y: 0, z: rz }, CAMERA.tpsShoulder + aim * 0.06, p.collider) - 0.02);
    this.shoulder = side < this.shoulder ? side : damp(this.shoulder, side, 6, dt);
    this.pivot.set(origin.x + rx * this.shoulder, origin.y, origin.z + rz * this.shoulder);
    const pitch = Math.min(p.viewPitch, 1.1), cp = Math.cos(pitch);
    this.dir.set(Math.sin(p.yaw) * cp, -Math.sin(pitch) + 0.08, Math.cos(p.yaw) * cp).normalize();
    const want = CAMERA.tpsDistance + (p.move.sprinting ? 0.45 : 0) - (p.crouched ? 0.3 : 0) - aim * CAMERA.tpsAim;
    const free = Math.max(0.12, this.physics.sweep(this.pivot, this.dir, want, p.collider) - 0.04);
    this.dist = free < this.dist ? free : damp(this.dist, free, 5 + aim * 9, dt); // pull in at once, ease back out
    out.position.copy(this.pivot).addScaledVector(this.dir, this.dist);
    out.euler.set(pitch, p.viewYaw, 0, 'YXZ');
    out.boom = this.dist;
  }
}
