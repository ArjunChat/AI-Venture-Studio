import * as THREE from 'three';
import type { Particle, ParticleSystem, Spawn } from '../../effects/ParticleSystem';
import type { SurfaceKind, Vec3 } from '../events';
import { caseGeometry, weaponMaterial } from './WeaponModel';

const R = (a: number, b: number) => a + Math.random() * (b - a), set = (p: Particle, v: Partial<Particle>) => Object.assign(p, v), TRACERS = 14, CASES = 24, MARKS = 48;
/** Colour of the dust each surface gives off, and how many bright sparks. */
const DUST: Record<SurfaceKind, { rgb: [number, number, number]; puff: number; spark: number; mark: number }> = {
  earth: { rgb: [0.2, 0.15, 0.1], puff: 7, spark: 0, mark: 0 }, stone: { rgb: [0.42, 0.4, 0.37], puff: 6, spark: 3, mark: 0.035 }, concrete: { rgb: [0.5, 0.48, 0.44], puff: 7, spark: 2, mark: 0.04 }, wood: { rgb: [0.32, 0.23, 0.14], puff: 4, spark: 0, mark: 0.022 },
  metal: { rgb: [0.3, 0.3, 0.3], puff: 1, spark: 8, mark: 0.02 }, cloth: { rgb: [0.34, 0.31, 0.25], puff: 4, spark: 0, mark: 0 }, person: { rgb: [0.3, 0.28, 0.23], puff: 3, spark: 0, mark: 0 }, none: { rgb: [0, 0, 0], puff: 0, spark: 0, mark: 0 },
};
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), D = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), HIDE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Flashes, tracers, cases, impacts and marks. Every kind has a fixed number of slots that are reused, so a long fight costs the same as a short one. */
export class CombatEffects {
  readonly group = new THREE.Group(); private readonly light = new THREE.PointLight(0xffb066, 0, 9, 1.8);
  private readonly streaks: THREE.InstancedMesh; private readonly runs = Array.from({ length: TRACERS }, () => ({ from: new THREE.Vector3(), dir: new THREE.Vector3(), length: 0, at: -1 })); private nextRun = 0;
  private readonly cases: THREE.InstancedMesh; private readonly brass = Array.from({ length: CASES }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3(), life: 0, floor: 0, size: 1, rung: false })); private nextCase = 0;
  private readonly marks: THREE.InstancedMesh; private nextMark = 0;
  constructor(private readonly soft: ParticleSystem, private readonly glow: ParticleSystem, private readonly onCase: (at: THREE.Vector3) => void) {
    this.streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.2, 1.5), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), TRACERS);
    this.cases = new THREE.InstancedMesh(caseGeometry(), weaponMaterial(), CASES); const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, k = g.createRadialGradient(32, 32, 2, 32, 32, 31); k.addColorStop(0, 'rgba(12,11,10,.95)'); k.addColorStop(0.3, 'rgba(30,27,24,.8)'); k.addColorStop(0.55, 'rgba(120,112,100,.35)'); k.addColorStop(1, 'rgba(120,112,100,0)'); g.fillStyle = k; g.fillRect(0, 0, 64, 64);
    this.marks = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), MARKS);
    for (const m of [this.streaks, this.cases, this.marks]) { m.frustumCulled = false; for (let i = 0; i < m.count; i++) m.setMatrixAt(i, HIDE); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(m); } this.group.add(this.light);
  }
  flash(at: THREE.Vector3, dir: Vec3, size: number) {
    const hot: Spawn = (p) => { const k = R(0, 0.12) * size; set(p, { x: at.x + dir.x * k, y: at.y + dir.y * k, z: at.z + dir.z * k, vx: dir.x * 2, vy: dir.y * 2, vz: dir.z * 2, life: R(0.035, 0.06), size0: R(0.1, 0.2) * size, size1: 0.05 * size, r: 9, g: 5.2, b: 1.9, alpha: 0.9 }); };
    this.glow.emit(hot, 3); this.glow.emit((p) => set(p, { x: at.x, y: at.y, z: at.z, vx: dir.x * R(8, 18) + R(-2, 2), vy: dir.y * 12 + R(-1.5, 2), vz: dir.z * R(8, 18) + R(-2, 2), life: R(0.04, 0.09), size0: 0.014, size1: 0.004, r: 8, g: 4, b: 1, alpha: 1 }), 2);
    this.soft.emit((p) => { const s = R(0.5, 2.6); set(p, { x: at.x, y: at.y, z: at.z, vx: dir.x * s + R(-0.2, 0.2), vy: dir.y * s + R(0, 0.35), vz: dir.z * s + R(-0.2, 0.2), life: R(0.5, 1), size0: 0.05 * size, size1: R(0.25, 0.45) * size, r: 0.5, g: 0.49, b: 0.47, alpha: 0.12, drag: 3 }); }, 3);
    this.light.position.copy(at).addScaledVector(D.copy(dir as THREE.Vector3), 0.15); this.light.intensity = 16 * size;
  }
  tracer(from: THREE.Vector3, to: Vec3) { const r = this.runs[this.nextRun]; this.nextRun = (this.nextRun + 1) % TRACERS; r.from.copy(from); r.dir.set(to.x - from.x, to.y - from.y, to.z - from.z); r.length = r.dir.length(); r.dir.divideScalar(r.length || 1); r.at = r.length > 6 ? 2 : -1; }
  eject(at: THREE.Vector3, side: THREE.Vector3, floor: number, size = 1) { const b = this.brass[this.nextCase]; this.nextCase = (this.nextCase + 1) % CASES; b.p.copy(at); b.size = size; b.v.copy(side).multiplyScalar(R(1.6, 2.6)); b.v.y += R(1, 1.8); b.spin.set(R(-16, 16), R(-16, 16), R(-16, 16)); b.q.set(0, 0, 0, 1); b.life = 5; b.floor = floor; b.rung = false; }
  impact(at: Vec3, n: Vec3, kind: SurfaceKind) {
    const d = DUST[kind]; if (!d.puff) return;
    this.soft.emit((p) => { const s = R(0.4, 2.2); set(p, { x: at.x, y: at.y, z: at.z, vx: n.x * s + R(-0.5, 0.5), vy: n.y * s + R(-0.1, 0.8), vz: n.z * s + R(-0.5, 0.5), life: R(0.4, 0.95), size0: 0.04, size1: R(0.2, 0.42), r: d.rgb[0], g: d.rgb[1], b: d.rgb[2], alpha: 0.42, drag: 2.4, gravity: 0.6 }); }, d.puff);
    if (d.spark) this.glow.emit((p) => set(p, { x: at.x, y: at.y, z: at.z, vx: n.x * 3 + R(-2.4, 2.4), vy: n.y * 3 + R(-0.6, 3), vz: n.z * 3 + R(-2.4, 2.4), life: R(0.12, 0.34), size0: 0.02, size1: 0.006, r: 7, g: 3.8, b: 1.2, alpha: 1, gravity: 9 }), d.spark);
    if (d.mark) { Q.setFromUnitVectors(Z, P.set(n.x, n.y, n.z)); this.marks.setMatrixAt(this.nextMark, M.compose(P.set(at.x + n.x * 0.004, at.y + n.y * 0.004, at.z + n.z * 0.004), Q, S.setScalar(d.mark))); this.marks.instanceMatrix.needsUpdate = true; this.nextMark = (this.nextMark + 1) % MARKS; }
  }
  update(dt: number) {
    if (dt <= 0) return; this.light.intensity = Math.max(0, this.light.intensity - dt * 260);
    this.runs.forEach((r, i) => { if (r.at < 0) return; r.at += dt * 330; const tail = Math.max(1, r.at - 7), head = Math.min(r.length, r.at), len = head - tail; if (len <= 0) { r.at = -1; this.streaks.setMatrixAt(i, HIDE); } else { Q.setFromUnitVectors(Z, r.dir); this.streaks.setMatrixAt(i, M.compose(P.copy(r.from).addScaledVector(r.dir, (tail + head) / 2), Q, S.set(0.011, 0.011, len))); } this.streaks.instanceMatrix.needsUpdate = true; });
    this.brass.forEach((b, i) => {
      if (b.life <= 0) return; b.life -= dt; if (b.life <= 0) { this.cases.setMatrixAt(i, HIDE); this.cases.instanceMatrix.needsUpdate = true; return; }
      if (b.p.y > b.floor + 0.006 || b.v.y > 0) { b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); Q.setFromEuler(new THREE.Euler(b.spin.x * dt, b.spin.y * dt, b.spin.z * dt)); b.q.multiply(Q); if (b.p.y < b.floor + 0.006) { b.p.y = b.floor + 0.005; if (!b.rung) { b.rung = true; this.onCase(b.p); } b.v.multiplyScalar(0.3); b.v.y = Math.abs(b.v.y) < 0.5 ? 0 : -b.v.y; b.spin.multiplyScalar(0.3); } }
      this.cases.setMatrixAt(i, M.compose(b.p, b.q, S.setScalar(b.size))); this.cases.instanceMatrix.needsUpdate = true;
    });
  }
  get counts() { return { tracers: this.runs.filter((r) => r.at >= 0).length, cases: this.brass.filter((b) => b.life > 0).length }; }
  dispose() { this.group.removeFromParent(); this.streaks.geometry.dispose(); (this.streaks.material as THREE.Material).dispose(); this.cases.geometry.dispose(); this.marks.geometry.dispose(); const m = this.marks.material as THREE.MeshLambertMaterial; m.map?.dispose(); m.dispose(); for (const x of [this.streaks, this.cases, this.marks]) x.dispose(); this.light.dispose(); }
}
