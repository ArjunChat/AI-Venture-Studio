import * as THREE from 'three';

export interface Particle { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; age: number; size0: number; size1: number; r: number; g: number; b: number; alpha: number; drag: number; gravity: number; spin: number; shape: 0 | 1 }
export type Spawn = (p: Particle) => void;
export interface Emitter { rate: number; spawn: Spawn; active: boolean; acc: number; pos: THREE.Vector3; range: number }

/** Fixed-capacity pooled particle renderer: one draw call per blend mode, zero allocation after start-up. */
export class ParticleSystem {
  readonly points: THREE.Points;
  private readonly pool: Particle[]; private live = 0;
  private readonly pos: Float32Array; private readonly col: Float32Array; private readonly misc: Float32Array;
  private readonly emitters: Emitter[] = [];
  readonly scale = { value: 900 };
  constructor(private capacity: number, additive: boolean) {
    this.pool = Array.from({ length: capacity }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, age: 0, size0: 1, size1: 1, r: 1, g: 1, b: 1, alpha: 1, drag: 0, gravity: 0, spin: 0, shape: 0 }));
    this.pos = new Float32Array(capacity * 3); this.col = new Float32Array(capacity * 4); this.misc = new Float32Array(capacity * 3);
    const g = new THREE.BufferGeometry(), dyn = (a: Float32Array, n: number) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', dyn(this.pos, 3)); g.setAttribute('aColor', dyn(this.col, 4)); g.setAttribute('aMisc', dyn(this.misc, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uScale: this.scale },
      vertexShader: 'attribute vec4 aColor; attribute vec3 aMisc; uniform float uScale; varying vec4 vC; varying vec2 vM; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vC = aColor; vM = aMisc.yz; vC.a *= smoothstep(0.15, 0.9, -mv.z); gl_PointSize = min(aMisc.x * uScale / max(-mv.z, 0.05), 420.0); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `varying vec4 vC; varying vec2 vM; void main(){ vec2 p = gl_PointCoord * 2.0 - 1.0; float c = cos(vM.x), s = sin(vM.x); p = mat2(c, -s, s, c) * p; float a;
        if (vM.y > 0.5) { float w = abs(p.y) / max(0.02, 0.42 * (1.0 - p.x * p.x)); a = 1.0 - smoothstep(0.8, 1.0, w); } else { float r = dot(p, p); a = exp(-r * 3.2) * (1.0 - smoothstep(0.65, 1.0, r)); }
        a *= vC.a; if (a < 0.003) discard; gl_FragColor = vec4(vC.rgb, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = additive ? 6 : 5;
  }
  addEmitter(pos: THREE.Vector3, rate: number, spawn: Spawn, range = 90) { const e: Emitter = { rate, spawn, active: true, acc: 0, pos, range }; this.emitters.push(e); return e; }
  emit(spawn: Spawn, n = 1) { for (let i = 0; i < n && this.live < this.capacity; i++) { const p = this.pool[this.live++]; p.age = 0; p.drag = 0; p.gravity = 0; p.spin = 0; p.shape = 0; spawn(p); } }
  get count() { return this.live; }
  update(dt: number, cam: THREE.Vector3, wind: THREE.Vector3) {
    for (const e of this.emitters) { if (!e.active || (e.range > 0 && e.pos.distanceToSquared(cam) > e.range * e.range)) continue; e.acc += e.rate * dt; const n = Math.floor(e.acc); e.acc -= n; this.emit(e.spawn, n); }
    for (let i = 0; i < this.live; i++) {
      const p = this.pool[i]; p.age += dt;
      if (p.age >= p.life) { this.live--; this.pool[i] = this.pool[this.live]; this.pool[this.live] = p; i--; continue; }
      const k = Math.min(1, p.drag * dt); p.vx += (wind.x - p.vx) * k; p.vy += (wind.y - p.vy) * k * 0.5 - p.gravity * dt; p.vz += (wind.z - p.vz) * k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      const f = p.age / p.life, fade = Math.min(1, f * 6) * (1 - f);
      this.pos.set([p.x, p.y, p.z], i * 3); this.col.set([p.r, p.g, p.b, p.alpha * fade], i * 4); this.misc.set([p.size0 + (p.size1 - p.size0) * f, p.spin * p.age + p.life * 9, p.shape], i * 3);
    }
    const g = this.points.geometry; g.setDrawRange(0, this.live); for (const k of ['position', 'aColor', 'aMisc']) (g.getAttribute(k) as THREE.BufferAttribute).needsUpdate = true;
  }
}
