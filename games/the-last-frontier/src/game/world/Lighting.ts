import * as THREE from 'three';
import { damp } from '../../utils/math';
import { type Air, LAMPS, SUN_DIR } from './atmosphere';
import type { QualityProfile } from './quality';

export interface Lamp { x: number; y: number; z: number; color: number; power: number; reach: number; of?: string }
/** Sun with a texel-snapped shadow frustum that follows the viewer, sky/ground fill and a few practical lamps. */
export class Lighting {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(); private readonly fill = new THREE.HemisphereLight();
  /** The player's torch, and during conversations a soft bounce on the other person's face. One light does both, always present at zero, because changing the light count recompiles every material. */
  private readonly torch = new THREE.SpotLight(0xfff0d8, 0, 34, 0.5, 0.75, 1.5); private lit = 0;
  private readonly extent: number;
  private readonly right = new THREE.Vector3(); private readonly up = new THREE.Vector3();
  constructor(quality: QualityProfile, shadows: boolean) {
    const s = this.sun, size = quality.shadowMap, e = (this.extent = quality.shadowExtent);
    s.castShadow = shadows; s.shadow.mapSize.set(size, size); s.shadow.bias = -0.00025; s.shadow.normalBias = 0.03; s.shadow.radius = 2;
    Object.assign(s.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 260 });
    this.group.add(s, s.target, this.torch, this.torch.target, this.fill);
  }
  /** Takes over the light of an hour. */
  set({ sun, fill }: Air) {
    this.sun.color.setRGB(...sun.color); this.sun.intensity = sun.power; this.fill.color.set(fill.sky); this.fill.groundColor.set(fill.ground); this.fill.intensity = fill.power;
    this.right.crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize(); this.up.crossVectors(SUN_DIR, this.right);
  }
  private readonly pool: { light: THREE.PointLight; of: Lamp | null; k: number }[] = []; private lamps: Lamp[] = [];
  /** Many lamps, few lights: the nearest ones burn, and each fades before it moves on to another. The number of lights never changes. */
  addLamps(list: Lamp[], most: number) { this.lamps = list; for (let i = 0; i < Math.min(most, list.length); i++) this.pool.push({ light: this.addLamp(0, -500, 0, 0xffffff, 0, 1), of: null, k: 0 }); }
  private burn(at: THREE.Vector3, gone: ReadonlySet<string>, dt: number) {
    if (!this.pool.length) return; const want = this.lamps.filter((l) => !(l.of && gone.has(l.of))).map((l) => ({ l, d: Math.hypot(l.x - at.x, l.y - at.y, l.z - at.z) - l.reach * 0.5 })).sort((a, b) => a.d - b.d).slice(0, this.pool.length).map((x) => x.l), free = want.filter((l) => !this.pool.some((p) => p.of === l));
    for (const p of this.pool) {
      const keep = !!p.of && want.includes(p.of); p.k = keep ? Math.min(1, p.k + dt * 2.5) : Math.max(0, p.k - dt * 4); if (!keep && p.k <= 0) { const l = free.shift(); p.of = l ?? null; if (l) { p.light.position.set(l.x, l.y, l.z); p.light.color.setHex(l.color); p.light.distance = l.reach; } }
      p.light.intensity = p.of ? p.of.power * p.k : 0;
    }
  }
  /** At once, as after loading. */ settle(at: THREE.Vector3, gone: ReadonlySet<string>) { for (let i = 0; i < 3; i++) this.burn(at, gone, 1); }
  addLamp(x: number, y: number, z: number, color: number, intensity: number, distance: number) { const l = new THREE.PointLight(color, intensity, distance, 1.8); l.position.set(x, y, z); this.group.add(l); return l; }
  /** `cam` carries the torch at the left shoulder. `portrait` is where the bounce comes from and whom it falls on, or null outside conversations. */
  updateTorch(cam: THREE.Camera, on: boolean, portrait: { from: THREE.Vector3; to: THREE.Vector3 } | null, dt: number) {
    const l = this.torch, want = portrait ? LAMPS.portrait : on ? LAMPS.torch : 0; this.lit = damp(this.lit, want, on && !portrait ? 22 : 5, dt); l.intensity = this.lit < 0.02 ? 0 : this.lit; if (!l.intensity) return;
    if (portrait) { l.position.copy(portrait.from); l.target.position.copy(portrait.to); l.angle = 0.9; l.penumbra = 1; l.distance = 7; } else { l.position.set(-0.14, -0.16, -0.35).applyMatrix4(cam.matrixWorld); l.target.position.set(0, 0, -12).applyMatrix4(cam.matrixWorld); l.angle = 0.46; l.penumbra = 0.8; l.distance = 34; }
  }
  update(focus: THREE.Vector3, eye?: THREE.Vector3, gone?: ReadonlySet<string>, dt = 0) {
    if (eye && gone) this.burn(eye, gone, dt);
    const texel = (this.extent * 2) / this.sun.shadow.mapSize.x, r = Math.round(focus.dot(this.right) / texel) * texel, u = Math.round(focus.dot(this.up) / texel) * texel, d = focus.dot(SUN_DIR);
    this.sun.target.position.set(0, 0, 0).addScaledVector(this.right, r).addScaledVector(this.up, u).addScaledVector(SUN_DIR, d); this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIR, 140);
  }
}
