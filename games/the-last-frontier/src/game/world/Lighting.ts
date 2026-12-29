import * as THREE from 'three';
import { damp } from '../../utils/math';
import { LIGHTING, SUN_COLOR, SUN_DIR } from './atmosphere';
import type { QualityProfile } from './quality';

/** Sun with a texel-snapped shadow frustum that follows the viewer, sky/ground fill and a few practical lamps. */
export class Lighting {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(SUN_COLOR, LIGHTING.sun);
  /** The player's torch, and during conversations a soft bounce on the other person's face. One light does both, always present at zero, because changing the light count recompiles every material. */
  private readonly torch = new THREE.SpotLight(0xfff0d8, 0, 34, 0.5, 0.75, 1.5); private lit = 0;
  private readonly extent: number;
  private readonly right = new THREE.Vector3(); private readonly up = new THREE.Vector3();
  constructor(quality: QualityProfile, shadows: boolean) {
    const s = this.sun, size = quality.shadowMap, e = (this.extent = quality.shadowExtent);
    s.castShadow = shadows; s.shadow.mapSize.set(size, size); s.shadow.bias = -0.00025; s.shadow.normalBias = 0.03; s.shadow.radius = 2;
    Object.assign(s.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 260 });
    this.right.crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize(); this.up.crossVectors(SUN_DIR, this.right);
    this.group.add(s, s.target, this.torch, this.torch.target, new THREE.HemisphereLight(LIGHTING.skyFill.sky, LIGHTING.skyFill.ground, LIGHTING.skyFill.intensity));
  }
  addLamp(x: number, y: number, z: number, color: number, intensity: number, distance: number) { const l = new THREE.PointLight(color, intensity, distance, 1.8); l.position.set(x, y, z); this.group.add(l); return l; }
  /** `cam` carries the torch at the left shoulder. `portrait` is where the bounce comes from and whom it falls on, or null outside conversations. */
  updateTorch(cam: THREE.Camera, on: boolean, portrait: { from: THREE.Vector3; to: THREE.Vector3 } | null, dt: number) {
    const l = this.torch, want = portrait ? LIGHTING.portrait : on ? LIGHTING.torch : 0; this.lit = damp(this.lit, want, on && !portrait ? 22 : 5, dt); l.intensity = this.lit < 0.02 ? 0 : this.lit; if (!l.intensity) return;
    if (portrait) { l.position.copy(portrait.from); l.target.position.copy(portrait.to); l.angle = 0.9; l.penumbra = 1; l.distance = 7; } else { l.position.set(-0.14, -0.16, -0.35).applyMatrix4(cam.matrixWorld); l.target.position.set(0, 0, -12).applyMatrix4(cam.matrixWorld); l.angle = 0.46; l.penumbra = 0.8; l.distance = 34; }
  }
  update(focus: THREE.Vector3) {
    const texel = (this.extent * 2) / this.sun.shadow.mapSize.x, r = Math.round(focus.dot(this.right) / texel) * texel, u = Math.round(focus.dot(this.up) / texel) * texel, d = focus.dot(SUN_DIR);
    this.sun.target.position.set(0, 0, 0).addScaledVector(this.right, r).addScaledVector(this.up, u).addScaledVector(SUN_DIR, d); this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, 140);
  }
}
