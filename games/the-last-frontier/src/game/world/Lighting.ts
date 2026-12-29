import * as THREE from 'three';
import { SUN_COLOR, SUN_DIR } from './atmosphere';

/** Sun with a texel-snapped shadow frustum that follows the viewer, sky/ground fill and a few practical lamps. */
export class Lighting {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(SUN_COLOR, 7.5);
  private readonly extent: number;
  private readonly right = new THREE.Vector3(); private readonly up = new THREE.Vector3();
  constructor(quality: 'low' | 'medium' | 'high', shadows: boolean) {
    const s = this.sun, size = quality === 'high' ? 3072 : quality === 'medium' ? 2048 : 1024, e = (this.extent = quality === 'low' ? 32 : 48);
    s.castShadow = shadows; s.shadow.mapSize.set(size, size); s.shadow.bias = -0.00025; s.shadow.normalBias = 0.03; s.shadow.radius = 2;
    Object.assign(s.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 260 });
    this.right.crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize(); this.up.crossVectors(SUN_DIR, this.right);
    this.group.add(s, s.target, new THREE.HemisphereLight(0x9db6d8, 0x6a5138, 0.4));
  }
  addLamp(x: number, y: number, z: number, color: number, intensity: number, distance: number) { const l = new THREE.PointLight(color, intensity, distance, 1.8); l.position.set(x, y, z); this.group.add(l); return l; }
  update(focus: THREE.Vector3) {
    const texel = (this.extent * 2) / this.sun.shadow.mapSize.x, r = Math.round(focus.dot(this.right) / texel) * texel, u = Math.round(focus.dot(this.up) / texel) * texel, d = focus.dot(SUN_DIR);
    this.sun.target.position.set(0, 0, 0).addScaledVector(this.right, r).addScaledVector(this.up, u).addScaledVector(SUN_DIR, d); this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, 140);
  }
}
