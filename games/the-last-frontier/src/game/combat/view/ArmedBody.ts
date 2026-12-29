import * as THREE from 'three';
import type { WeaponId } from '../../../data/combat/weapons';
import { clamp, damp, smoothstep } from '../../../utils/math';
import { ArmRig, makeGrip } from '../../characters/ArmRig';
import type { CharacterController } from '../../characters/CharacterController';
import { handling, type Handling } from './handling';
import { WeaponModel } from './WeaponModel';

/** What a person is doing with their weapon. */
export interface ArmedState { weapon: WeaponId | null; /** 0 slung, 1 in hand. */ raised: number; aim: number; /** Direction of the barrel when aimed, world space. */ dir: THREE.Vector3; reload: number; dry: boolean; empty: boolean; sprint: number; flinch: number }
export const RIGHT_CURL = [0.5, 0.45, 1.05, 1.1, 1.1], LEFT_CURL = [0.35, 0.7, 0.8, 0.85, 0.85], PINCH_CURL = [0.5, 0.85, 0.95, 1, 1], PISTOL_LEFT = [0.35, 0.85, 0.95, 1, 1];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), E = new THREE.Euler(0, 0, 0, 'YXZ');
const right = makeGrip(RIGHT_CURL), left = makeGrip([...LEFT_CURL]), elbow = V(), eye = V(), p1 = V(), p2 = V(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), qRoot = new THREE.Quaternion(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), axis = V(), one = V(1, 1, 1);
const euler = (q: THREE.Quaternion, pitch: number, yaw: number, roll: number) => q.setFromEuler(E.set(pitch, yaw, roll));

/** Closes both hands around a weapon whose world matrix is already final. Shared by the people in the valley and the player's own arms. */
export function holdWeapon(rig: ArmRig, w: WeaponModel, s: { reload: number; dry: boolean }, weight: number, leftWeight: number, down: THREE.Vector3, how?: Handling) {
  const M = w.root.matrixWorld, small = w.id === 'sidearm', h = how ?? handling(w.points, s.reload, s.dry), dir = (g: THREE.Vector3, x: number, y: number, z: number) => g.set(x, y, z).transformDirection(M);
  dir(right.fingers, small ? -0.1 : -0.12, -0.1, -1); dir(right.palm, -1, 0, 0.12); right.wrist.set(0.034, small ? 0.012 : 0.004, small ? 0.088 : 0.092).applyMatrix4(M); dir(elbow, 0.75, -1, 0.35); elbow.addScaledVector(down, 0.6).normalize(); rig.reach('R', right, elbow, weight);
  const k = h.pinch; if (small && k < 1) { dir(left.fingers, 0.62, 0.05, -0.75); dir(left.palm, 0.7, 0.1, 0.6); p1.set(-0.042, -0.012, 0.062); } else { dir(left.fingers, 0.62, 0.1, -0.75); dir(left.palm, 0.18, 1, 0.1); p1.set(-0.058, -0.052, 0.072); }
  if (k > 0) { dir(p2, 0.55, 0.55, -0.6); left.fingers.lerp(p2, k); dir(p2, 0.75, 0.1, 0.7); left.palm.lerp(p2, k); p1.lerp(p2.set(-0.052, -0.05, 0.06), k); } left.wrist.copy(h.left).add(p1).applyMatrix4(M); const open = small ? PISTOL_LEFT : LEFT_CURL; (left.curl as number[]).forEach((_, i) => { (left.curl as number[])[i] = open[i] + (PINCH_CURL[i] - open[i]) * k; });
  dir(elbow, -0.7, -1, 0.2); elbow.addScaledVector(down, 0.8).normalize(); rig.reach('L', left, elbow, weight * leftWeight); return h;
}

/** The weapons of somebody seen from outside: carried on the body, at the ready, aimed and reloaded, on top of whatever the legs are doing. */
export class ArmedBody {
  private readonly rig: ArmRig; readonly held = new Map<WeaponId, WeaponModel>(); private kick = 0; private readonly s: ArmedState = { weapon: null, raised: 0, aim: 0, dir: V(0, 0, -1), reload: 0, dry: false, empty: false, sprint: 0, flinch: 0 };
  private readonly mounts = new Map<WeaponId, { bone: THREE.Object3D; m: THREE.Matrix4 }>(); private aimed = 0; private run = 0; private shown = true; /** Smoothed raise for people whose weapon has no draw timing of its own. */ up: number;
  constructor(readonly body: CharacterController, private readonly simple: boolean) { this.up = 0; this.rig = new ArmRig(body.model); body.animation.overlay = (dt) => this.pose(dt); }

  /** The weapons this person carries, drawn or not. */
  carry(ids: readonly WeaponId[]) {
    for (const [id, m] of this.held) if (!ids.includes(id)) { m.dispose(); this.held.delete(id); }
    for (const id of ids) if (!this.held.has(id)) {
      const w = new WeaponModel(id, this.simple); w.root.matrixAutoUpdate = false; this.body.root.add(w.root); this.held.set(id, w); w.setGhost(this.ghosted); if (this.mounts.has(id)) continue;
      // where it hangs, in metres from the joint of the resting body; the bind matrices are in quantised units, so only their rotation is used
      const B = this.body.model.bones, bone = id === 'sidearm' ? B.get('b_RThigh')! : B.get('b_Spine2')!, inv = new THREE.Matrix4().extractRotation(this.body.model.skeleton.boneInverses[this.body.model.skeleton.bones.indexOf(bone as THREE.Bone)]), person = new THREE.Matrix4().makeRotationY(Math.PI);
      if (id === 'sidearm') m1.compose(p1.set(0.105, -0.06, 0.005), euler(q1, -1.45, 0, 0), one); else m1.compose(p1.set(0.13, 0.03, -0.2), euler(q1, -0.98, 1.32, -0.25), one);
      this.mounts.set(id, { bone, m: new THREE.Matrix4().multiplyMatrices(inv, person.multiply(m1)) });
    }
  }
  set(s: ArmedState) { const { dir, ...rest } = s; Object.assign(this.s, rest); this.s.dir.copy(dir); }
  fired() { this.kick = 1; const w = this.s.weapon && this.held.get(this.s.weapon); if (w) w.fired(); }
  setVisible(v: boolean) { this.shown = v; }
  private ghosted = false; setGhost(g: boolean) { if (g !== this.ghosted) { this.ghosted = g; for (const w of this.held.values()) w.setGhost(g); } }
  /** World position of the muzzle as drawn. */
  muzzle(out: THREE.Vector3) { const w = this.s.weapon && this.held.get(this.s.weapon); if (!w) return null; w.root.updateWorldMatrix(true, false); return out.copy(w.points.muzzle).applyMatrix4(w.root.matrixWorld); }
  eject(out: THREE.Vector3) { const w = this.s.weapon && this.held.get(this.s.weapon); return w ? out.copy(w.points.eject).applyMatrix4(w.root.matrixWorld) : null; }

  private pose(dt: number) {
    const { s, body } = this, B = body.model.bones, root = body.root, up = smoothstep(0, 1, clamp(s.raised, 0, 1)), fallen = body.fallen; this.kick = Math.max(0, this.kick - dt * 9); this.aimed = damp(this.aimed, s.aim, 16, dt); this.run = damp(this.run, s.sprint, 8, dt);
    root.updateWorldMatrix(true, false); root.getWorldQuaternion(qRoot); m2.copy(root.matrixWorld).invert(); const inHand = s.weapon ? this.held.get(s.weapon) : undefined, aim = this.aimed * up * (1 - fallen), pitch = Math.asin(clamp(s.dir.y, -1, 1));
    axis.set(1, 0, 0).applyQuaternion(qRoot);
    if (aim > 0.01 || s.flinch > 0.01) { for (const [n, k] of [['b_Spine', 0.2], ['b_Spine1', 0.2], ['b_Spine2', 0.2], ['b_Neck', -0.42]] as const) { const b = B.get(n)!; b.parent!.updateWorldMatrix(true, false); b.parent!.getWorldQuaternion(q2); q1.setFromAxisAngle(axis, pitch * k * aim + (n === 'b_Spine1' ? s.flinch * 0.16 : 0)); q3.copy(q2).invert().multiply(q1).multiply(q2); b.quaternion.premultiply(q3); }
      if (inHand && inHand.id !== 'sidearm') { const b = B.get('b_Head')!; b.parent!.updateWorldMatrix(true, false); b.parent!.getWorldQuaternion(q2); q1.setFromAxisAngle(p1.copy(s.dir), 0.2 * aim); q3.copy(q2).invert().multiply(q1).multiply(q2); b.quaternion.premultiply(q3); } } // cheek to the stock
    body.model.scene.updateWorldMatrix(false, true);
    for (const [id, w] of this.held) {
      const at = this.mounts.get(id)!, hung = m1.multiplyMatrices(at.bone.matrixWorld, at.m).premultiply(m2); w.root.visible = this.shown; if (w !== inHand || up <= 0 || fallen > 0.6) { w.root.matrix.copy(hung); w.root.matrixWorldNeedsUpdate = true; w.update(dt, IDENTITY_V, 0, false); continue; }
      hung.decompose(p2, q2, axis); const small = id === 'sidearm', P = w.points, h = handling(P, s.reload, s.dry), hold = 1 - this.run * (1 - aim);
      // at the ready: butt near the shoulder, muzzle low and away from everybody; running: across the chest
      eye.setFromMatrixPosition(B.get('b_Neck')!.matrixWorld).applyMatrix4(m2);
      if (small) { p1.set(eye.x + 0.03, eye.y - 0.34 - (1 - hold) * 0.05, eye.z - 0.27); euler(q1, -0.95, 0.12, 0); } else { p1.set(eye.x + 0.13 - (1 - hold) * 0.03, eye.y - 0.29 + (1 - hold) * 0.02, eye.z - 0.2 - (1 - hold) * 0.04); euler(q1, -0.62 + (1 - hold) * 0.85, 0.42 + (1 - hold) * 0.62, (1 - hold) * -0.3); }
      if (aim > 0.001) {
        axis.setFromMatrixPosition(B.get('b_Head')!.matrixWorld).applyMatrix4(m2); eye.set(axis.x, axis.y + 0.075, axis.z - 0.1); // between the eyes
        const local = elbow.copy(s.dir).applyQuaternion(q3.copy(qRoot).invert()), yaw = Math.atan2(-local.x, -local.z); euler(q3, Math.asin(clamp(local.y, -1, 1)) + this.kick * (small ? 0.09 : 0.03), yaw, 0); const reach = small ? 0.5 : P.butt.z - P.sight.z - 0.075;
        elbow.set(P.sight.x + (small ? 0 : -0.028), P.sight.y + 0.012, P.sight.z + reach - this.kick * 0.03).applyQuaternion(q3); eye.sub(elbow); p1.lerp(eye, aim); q1.slerp(q3, aim);
      }
      q1.multiply(euler(q3, h.pitch, 0, h.roll)); p1.y -= h.drop; p2.lerp(p1, up); q2.slerp(q1, up); w.root.matrix.compose(p2, q2, one); w.root.matrixWorld.multiplyMatrices(root.matrixWorld, w.root.matrix);
      const grab = smoothstep(0.12, 0.55, s.raised) * (1 - smoothstep(0, 0.35, fallen)); holdWeapon(this.rig, w, s, grab, smoothstep(0.45, 0.95, s.raised), DOWN); w.update(dt, h.mag, h.pull, s.empty && s.reload === 0); w.root.matrixWorldNeedsUpdate = true;
    }
  }
  dispose() { this.body.animation.overlay = null; for (const w of this.held.values()) w.dispose(); this.held.clear(); }
}
const DOWN = V(0, -1, 0), IDENTITY_V = V();
