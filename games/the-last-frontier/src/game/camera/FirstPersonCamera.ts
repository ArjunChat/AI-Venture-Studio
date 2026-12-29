import * as THREE from 'three';
import type { PlayerController } from '../player/PlayerController';
import type { CameraPose } from './CameraController';

/** Eye-level view with subtle, speed-driven sway. */
export class FirstPersonCamera {
  private phase = 0; private amount = 0; private breathe = 0;
  solve(p: PlayerController, base: THREE.Vector3, dt: number, sway: number, out: CameraPose) {
    const v = p.grounded ? p.move.horizontalSpeed : 0;
    this.phase += v * dt * 1.75; this.breathe += dt;
    this.amount += (Math.min(v / 5.8, 1) - this.amount) * Math.min(1, dt * 7);
    const a = this.amount * sway, side = Math.sin(this.phase) * 0.028 * a, up = -Math.abs(Math.cos(this.phase)) * 0.045 * a + Math.sin(this.breathe * 1.4) * 0.004 * sway;
    out.position.set(base.x + Math.cos(p.yaw) * side, base.y + p.eye + up, base.z - Math.sin(p.yaw) * side);
    out.position.x -= Math.sin(p.yaw) * 0.1; out.position.z -= Math.cos(p.yaw) * 0.1;
    out.euler.set(p.viewPitch + Math.sin(this.breathe * 0.9) * 0.0016 * sway, p.viewYaw, -Math.sin(this.phase) * 0.0045 * a, 'YXZ');
  }
}
