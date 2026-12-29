import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../../utils/math';
import type { Body, CharacterModel } from './CharacterModel';
import { ARM_BONES } from './ArmRig';
import { GAITS, gaitWeights, hipHeading, MotionMachine, type ClipName, type GaitTable, type MotionInput } from './motion';

/** Height of the walkable surface at a point near the character. */
export type GroundFn = (x: number, z: number, near: number) => number;

const Y = new THREE.Vector3(0, 1, 0), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), e1 = new THREE.Euler();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3(), r = new THREE.Vector3();
const pos = (o: THREE.Object3D, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld);

/** Rotates a bone by a world-space rotation, keeping its children attached. */
function rotateWorld(bone: THREE.Object3D, q: THREE.Quaternion) { bone.parent!.getWorldQuaternion(q2); q3.copy(q2).invert().multiply(q).multiply(q2); bone.quaternion.premultiply(q3); }

/** Fits shared clips to one body: rotations as captured, root height scaled so the soles stay on the ground. */
const fitted = new Map<string, THREE.AnimationClip>();
function fit(clip: THREE.AnimationClip, key: string, body: Body) {
  const id = `${key}/${clip.name}`; let out = fitted.get(id);
  if (!out) {
    out = new THREE.AnimationClip(clip.name, clip.duration, clip.tracks.map((tr) => {
      if (!tr.name.endsWith('.position')) return tr;
      const k = tr.clone(), w = Float32Array.from(k.values); for (let i = 0; i < w.length; i += 3) { w[i] *= body.leg; w[i + 1] = body.ankle + (w[i + 1] - body.refAnkle) * body.leg; w[i + 2] *= body.leg; } k.values = w; return k;
    }));
    out.userData = clip.userData; fitted.set(id, out);
  }
  return out;
}

/** Blends motion capture for one person, then layers aim, lean and foot placement on top. */
export class AnimationController {
  readonly machine = new MotionMachine();
  private readonly mixer: THREE.AnimationMixer; private readonly actions = new Map<ClipName, THREE.AnimationAction>(); private readonly weight = new Map<ClipName, number>();
  private table!: GaitTable; private phase = Math.random();
  private base: ClipName = 'idle'; private oneShot: { clip: ClipName; left: number } | null = null;
  private hips = 0; private lean = 0; private roll = 0; private lastSpeed = 0;
  /** The face's forward axis in the head bone's own space. */ private readonly headForward = new THREE.Vector3();
  private lookYaw = 0; private lookPitch = 0; private wantYaw = 0; private wantPitch = 0; private lookAmount = 0;
  private stoop = 0; private footL = 0; private footR = 0; private drop = 0;
  /** Bones changed after the mixer. The mixer skips writes when a track's value has not changed, so the captured pose is put back first or the offsets would pile up. */
  private readonly touched: { o: THREE.Object3D; q: THREE.Quaternion; p: THREE.Vector3 }[];
  /** Scales foot placement; 0 disables it. */
  footIK = 1;
  /** Runs last on every animated frame, for arms that have to hold something. */ overlay: ((dt: number) => void) | null = null;

  constructor(private readonly model: CharacterModel, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(model.scene); this.touched = [...['root', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LThigh', 'LCalf', 'LFoot', 'RThigh', 'RCalf', 'RFoot'].map((n) => `b_${n}`), ...ARM_BONES].map((n) => { const o = model.bones.get(n)!; return { o, q: o.quaternion.clone(), p: o.position.clone() }; });
    const head = model.bones.get('b_Head')!; model.scene.updateWorldMatrix(true, true); this.headForward.set(0, 0, 1).applyQuaternion(model.scene.getWorldQuaternion(q1)).applyQuaternion(head.getWorldQuaternion(q2).invert());
    this.add(clips);
  }
  /** Registers more clips, for example the conversation pack once it has streamed in. */
  add(clips: THREE.AnimationClip[]) {
    for (const src of clips) {
      const name = src.name as ClipName; if (this.actions.has(name)) continue;
      const act = this.mixer.clipAction(fit(src, this.model.model, this.model.body)); act.play(); const w = name === 'idle' && !this.actions.size ? 1 : 0; act.setEffectiveWeight(w); act.enabled = w > 0; this.actions.set(name, act); this.weight.set(name, w);
    }
    const leg = this.model.body.leg, g = {} as GaitTable;
    for (const n of GAITS) { const act = this.actions.get(n), s = ((act?.getClip().userData.speed as number) ?? 1) * leg; g[n] = { speed: s, stride: s * (act?.getClip().duration ?? 1) }; }
    this.table = g;
  }
  has(n: ClipName) { return this.actions.has(n); }
  get gaits() { return this.table; }
  /** The looping clip used while standing. */
  setBase(n: ClipName) { if (n !== this.base && this.actions.has(n)) { this.base = n; if ((this.weight.get(n) ?? 0) < 0.02) this.actions.get(n)!.time = 0; } }
  /** Plays a clip once over the standing pose. Moving cancels it. */
  gesture(n: ClipName, seconds?: number) { const act = this.actions.get(n); if (!act) return false; if ((this.weight.get(n) ?? 0) < 0.05) act.time = 0; this.oneShot = { clip: n, left: Math.min(seconds ?? 99, act.getClip().duration) - 0.3 }; return true; }
  get gesturing() { return this.oneShot?.clip ?? null; }
  /** Direction to look in, relative to the body. Pass null to look ahead. */
  look(yaw: number | null, pitch = 0) { if (yaw === null || Math.abs(yaw) > 2.2) { this.wantYaw = this.wantPitch = 0; } else { this.wantYaw = clamp(yaw, -1.2, 1.2); this.wantPitch = clamp(pitch, -0.7, 0.7); } this.lookAmount = yaw === null ? 0 : 1; }

  update(i: MotionInput, dt: number, ground: GroundFn | null) {
    if (dt <= 0) return;
    const m = this.machine, s = m.step(i, dt), target = new Map<ClipName, number>(), put = (n: ClipName, w: number) => { if (w > 0.001) target.set(n, (target.get(n) ?? 0) + w); };
    const g = gaitWeights(i.speed, this.table), { hips, reverse } = hipHeading(i.speed > 0.3 ? wrapAngle(i.heading ?? 0) : 0);
    this.phase = (this.phase + (reverse ? -1 : 1) * (i.speed / g.stride) * dt + 1) % 1;
    if (this.oneShot && ((this.oneShot.left -= dt) < 0 || i.speed > 0.4 || s === 'rise' || s === 'fall')) this.oneShot = null;
    const stand = (w: number) => put(this.oneShot?.clip ?? this.base, w);
    let rate = 9;
    if (s === 'rise') { put('run', 0.62); put('idle', 0.2); put('crouch', 0.18); rate = 13; }
    else if (s === 'fall') { put('run', 0.4); put('crouch', 0.34); put('idle', 0.26); rate = 7; }
    else if (s === 'turn') { const k = clamp((Math.abs(m.turn) - 0.5) / 1.1, 0, 1); put(m.turn > 0 ? 'turnL' : 'turnR', k); stand(1 - k); rate = 8; }
    else if (s === 'idle' || s === 'land') { stand(1); rate = 6; }
    else { stand(g.idle); for (const [n, w] of Object.entries(g.gaits)) put(n as ClipName, w!); }
    const low = Math.max(m.crouch * (s === 'crouchMove' ? 0.5 : 0.92), m.impact * 0.42);
    this.stoop = low; if (low > 0.002) { for (const [n, w] of target) target.set(n, w * (1 - low)); put('crouch', low); }

    let sum = 0;
    for (const n of this.actions.keys()) { let w = damp(this.weight.get(n)!, target.get(n) ?? 0, rate, dt); if (w < 0.002 && !target.has(n)) w = 0; this.weight.set(n, w); sum += w; }
    for (const [n, act] of this.actions) {
      const w = this.weight.get(n)! / (sum || 1); act.enabled = w > 0; if (!w) continue; act.setEffectiveWeight(w); act.setEffectiveTimeScale(1);
      const gait = (GAITS as readonly string[]).includes(n);
      if (gait) { const d = act.getClip().duration; act.time = ((this.phase + ((act.getClip().userData.phase as number) ?? 0)) % 1) * d; act.setEffectiveTimeScale(0); }
      else if (n === 'turnL' || n === 'turnR') act.setEffectiveTimeScale(clamp(Math.abs(m.turn) / 0.72, 0.6, 2.2));
    }
    for (const { o, q, p } of this.touched) { o.quaternion.copy(q); o.position.copy(p); }
    this.mixer.update(dt);
    for (const { o, q, p } of this.touched) { q.copy(o.quaternion); p.copy(o.position); }
    this.layer(i, hips, dt); if (ground && this.footIK > 0) this.plantFeet(ground, s, dt); this.overlay?.(dt);
  }

  /** Hips follow the travel direction, the torso leans into speed changes, head and neck share the look. */
  private layer(i: MotionInput, hips: number, dt: number) {
    const B = this.model.bones, accel = clamp((i.speed - this.lastSpeed) / dt, -14, 14); this.lastSpeed = i.speed;
    this.hips = damp(this.hips, hips, 8, dt); this.lean = damp(this.lean, clamp(accel * 0.012, -0.09, 0.1), 6, dt); this.roll = damp(this.roll, i.speed > 1.5 ? clamp((i.turnRate ?? 0) * 0.035, -0.12, 0.12) : 0, 6, dt);
    const root = B.get('b_root')!, spine = B.get('b_Spine')!, chest = B.get('b_Spine2')!, neck = B.get('b_Neck')!, head = B.get('b_Head')!, yaw = this.model.scene.rotation.y;
    if (Math.abs(this.hips) > 0.002) { root.quaternion.premultiply(q1.setFromAxisAngle(Y, this.hips)); root.updateWorldMatrix(true, false); rotateWorld(spine, q1.setFromAxisAngle(Y, -this.hips * 0.9)); }
    if (Math.abs(this.lean) + Math.abs(this.roll) > 0.002) root.quaternion.premultiply(q1.setFromEuler(e1.set(this.lean, 0, -this.roll)));
    this.model.scene.parent?.getWorldQuaternion(q2); const facing = 2 * Math.atan2(q2.y, q2.w) + yaw; r.set(Math.cos(facing), 0, -Math.sin(facing)); // the character's left-hand axis
    if (this.stoop > 0.01) for (const [bone, k] of [[spine, 0.42], [chest, 0.24], [head, 0.12]] as const) { bone.parent!.updateWorldMatrix(true, false); rotateWorld(bone, q1.setFromAxisAngle(r, -k * this.stoop)); } // the captured crouch looks at the ground; bring the chest and eyes up
    // measure where the clip already points the head, so the eyes meet the target whatever the gesture is doing
    head.updateWorldMatrix(true, false); head.getWorldQuaternion(q3); t.copy(this.headForward).applyQuaternion(q3); const nowYaw = wrapAngle(Math.atan2(t.x, t.z) - facing), nowPitch = Math.asin(clamp(t.y, -1, 1)), near = Math.abs(this.wantYaw) < 1.15 ? 0.85 : 0.4;
    const wy = (this.wantYaw - nowYaw * near) * this.lookAmount, wp = (this.wantPitch - nowPitch * near) * this.lookAmount; this.lookYaw = damp(this.lookYaw, wy, 5.5, dt); this.lookPitch = damp(this.lookPitch, wp, 5.5, dt);
    if (Math.abs(this.lookYaw) + Math.abs(this.lookPitch) > 0.004) {
      for (const [bone, ky, kp] of [[chest, 0.2, 0.12], [neck, 0.34, 0.33], [head, 0.46, 0.55]] as const) { bone.parent!.updateWorldMatrix(true, false); q1.setFromAxisAngle(r, -this.lookPitch * kp); rotateWorld(bone, q1.premultiply(new THREE.Quaternion().setFromAxisAngle(Y, this.lookYaw * ky))); }
    }
  }

  /** Two-bone placement of both feet on uneven ground, with the pelvis lowered to the lower foot. */
  private plantFeet(ground: GroundFn, s: MotionMachine['state'], dt: number) {
    const B = this.model.bones, scene = this.model.scene, air = s === 'rise' || s === 'fall'; scene.updateWorldMatrix(true, true); scene.getWorldPosition(v); const baseY = v.y;
    const feet = (['L', 'R'] as const).map((side) => { const f = B.get(`b_${side}Foot`)!; pos(f, a); const lift = a.y - baseY - this.model.body.ankle; return { side, foot: f, off: air ? 0 : clamp(ground(a.x, a.z, baseY) - baseY, -0.42, 0.42), lift }; });
    this.footL = damp(this.footL, feet[0].off, 14, dt); this.footR = damp(this.footR, feet[1].off, 14, dt); this.drop = damp(this.drop, Math.min(0, feet[0].off, feet[1].off), 10, dt);
    // soles never sink: blends of crouch and gait can push a foot below the ground plane
    const sink = feet.map((f) => Math.max(0, -f.lift - 0.004)), offs = [this.footL, this.footR].map((o, i) => (o + sink[i]) * this.footIK), drop = this.drop * this.footIK;
    if (Math.abs(offs[0]) + Math.abs(offs[1]) + Math.abs(drop) < 0.004) return;
    const root = B.get('b_root')!; root.position.y += drop; root.updateWorldMatrix(false, true);
    feet.forEach(({ side, foot, lift }, i) => {
      const thigh = B.get(`b_${side}Thigh`)!, calf = B.get(`b_${side}Calf`)!; foot.getWorldQuaternion(q1); const keep = q1.clone();
      pos(thigh, a); pos(calf, b); pos(foot, c); t.copy(c); t.y += offs[i] - drop;
      const l1 = a.distanceTo(b), l2 = b.distanceTo(c), d = clamp(a.distanceTo(t), Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.9995);
      // bend the knee in the plane it already bends in
      n.subVectors(b, a).cross(u.subVectors(c, b)); if (n.lengthSq() < 1e-6) { scene.getWorldQuaternion(q2); n.set(1, 0, 0).applyQuaternion(q2); } n.normalize();
      const now = Math.acos(clamp((l1 * l1 + l2 * l2 - a.distanceToSquared(c)) / (2 * l1 * l2), -1, 1)), want = Math.acos(clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1));
      rotateWorld(calf, q1.setFromAxisAngle(n, now - want)); calf.updateWorldMatrix(false, true); pos(foot, c);
      rotateWorld(thigh, q1.setFromUnitVectors(u.subVectors(c, a).normalize(), v.subVectors(t, a).normalize())); thigh.updateWorldMatrix(false, true);
      // the ankle keeps its captured angle and leans with the slope while planted
      const planted = clamp(1 - Math.abs(lift) / 0.12, 0, 1), e = 0.12, gx = ground(t.x + e, t.z, baseY) - ground(t.x - e, t.z, baseY), gz = ground(t.x, t.z + e, baseY) - ground(t.x, t.z - e, baseY);
      n.set(clamp(-gx / (2 * e), -0.7, 0.7), 1, clamp(-gz / (2 * e), -0.7, 0.7)).normalize(); q1.setFromUnitVectors(Y, n); q3.identity().slerp(q1, planted * this.footIK); q1.copy(q3).multiply(keep);
      foot.parent!.getWorldQuaternion(q2); foot.quaternion.copy(q2.invert().multiply(q1)); foot.updateWorldMatrix(false, true);
    });
  }
  debug() { return { state: this.machine.state, phase: this.phase, base: this.base, gesture: this.oneShot?.clip ?? null, weights: Object.fromEntries([...this.weight].filter(([, w]) => w > 0.01)) }; }
  dispose() { this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.model.scene); }
}
