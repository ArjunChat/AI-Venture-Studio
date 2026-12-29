import * as THREE from 'three';
import { damp } from '../../utils/math';
import type { PhysicsManager } from '../physics/PhysicsManager';
import type { PlayerController } from '../player/PlayerController';
import type { CameraMode } from '../player/PlayerState';
import { FirstPersonCamera } from './FirstPersonCamera';
import { ThirdPersonCamera } from './ThirdPersonCamera';

export interface CameraPose { position: THREE.Vector3; euler: THREE.Euler; boom: number }

/** Owns both rigs. Switching only blends the lens; the player's position and orientation are never touched. */
export class CameraController {
  mode: CameraMode = 'tps';
  /** Conversations lean in to eye level without changing the player's chosen mode. */
  closeUp = false;
  private blend = 1; // 0 = first person, 1 = third person
  private readonly fps = new FirstPersonCamera(); private readonly tps: ThirdPersonCamera;
  private readonly a: CameraPose = { position: new THREE.Vector3(), euler: new THREE.Euler(), boom: 0 };
  private readonly b: CameraPose = { position: new THREE.Vector3(), euler: new THREE.Euler(), boom: 0 };
  private readonly base = new THREE.Vector3(); private readonly qa = new THREE.Quaternion(); private readonly qb = new THREE.Quaternion();
  constructor(readonly camera: THREE.PerspectiveCamera, physics: PhysicsManager) { this.tps = new ThirdPersonCamera(physics); }

  toggle() { this.set(this.mode === 'fps' ? 'tps' : 'fps'); }
  set(mode: CameraMode, instant = false) { if (mode === 'tps' && this.blend < 0.05) this.tps.reset(); this.mode = mode; if (instant) this.blend = mode === 'tps' ? 1 : 0; }
  /** The body is hidden whenever the lens is close enough to clip into it. */
  get hideBody() { return this.blend < 0.55 || this.b.boom < 0.55; }

  update(p: PlayerController, alpha: number, dt: number, fov: number, sway: number) {
    const target = this.mode === 'tps' && !this.closeUp ? 1 : 0;
    this.blend = Math.abs(target - this.blend) < 0.002 ? target : damp(this.blend, target, this.closeUp ? 6 : 13, dt);
    this.base.set(p.prev.x + (p.pos.x - p.prev.x) * alpha, p.prev.y + (p.pos.y - p.prev.y) * alpha, p.prev.z + (p.pos.z - p.prev.z) * alpha);
    this.fps.solve(p, this.base, dt, sway, this.a);
    this.tps.solve(p, this.base, dt, this.b);
    const cam = this.camera, k = this.blend;
    cam.position.lerpVectors(this.a.position, this.b.position, k);
    cam.quaternion.slerpQuaternions(this.qa.setFromEuler(this.a.euler), this.qb.setFromEuler(this.b.euler), k);
    const f = this.closeUp ? 40 : fov - k * 8 + (p.move.sprinting && p.move.horizontalSpeed > 4 ? 5 : 0), next = damp(cam.fov, f, 7, dt);
    if (Math.abs(next - cam.fov) > 0.005) { cam.fov = next; cam.updateProjectionMatrix(); }
    return this.base;
  }
}
