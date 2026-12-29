import * as THREE from 'three';
import { clamp } from '../../utils/math';
import type { CharacterModel } from './CharacterModel';

type Side = 'L' | 'R';
const Q = () => new THREE.Quaternion(), V = () => new THREE.Vector3();
const q1 = Q(), q2 = Q(), q3 = Q(), a = V(), b = V(), c = V(), n = V(), u = V(), w = V(), m = new THREE.Matrix4(), t = V(), Z = new THREE.Vector3(0, 0, 1), hinge = V();
const pos = (o: THREE.Object3D, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld);
function rotateWorld(bone: THREE.Object3D, q: THREE.Quaternion) { bone.parent!.getWorldQuaternion(q2); q3.copy(q2).invert().multiply(q).multiply(q2); bone.quaternion.premultiply(q3); }

export const ARM_BONES = (['L', 'R'] as const).flatMap((s) => [`b_${s}Clavicle`, `b_${s}UpperArm`, `b_${s}Forearm`, `b_${s}Hand`, ...['0', '1', '2', '3', '4'].flatMap((f) => [`b_${s}Finger${f}`, `b_${s}Finger${f}1`, `b_${s}Finger${f}2`])]);

/** A place for one hand, in world space. In every hand bone +X runs along the fingers and +Y leaves the palm. */
export interface Grip { wrist: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3; /** How far each finger closes, thumb first, in radians for the first joint. */ curl: readonly number[] }
export const makeGrip = (curl: readonly number[]): Grip => ({ wrist: V(), fingers: V(), palm: V(), curl });

/** Puts hands on things: two-bone arms with the elbow kept low and outside, then the wrist and the fingers. */
export class ArmRig {
  private readonly bones: Record<Side, { clav: THREE.Object3D; up: THREE.Object3D; low: THREE.Object3D; hand: THREE.Object3D; fingers: THREE.Object3D[][]; rest: THREE.Quaternion[][]; l1: number; l2: number }>;
  constructor(model: CharacterModel) {
    const B = model.bones, one = (s: Side) => { const g = (x: string) => B.get(`b_${s}${x}`)! as THREE.Object3D, fingers = [0, 1, 2, 3, 4].map((i) => ['', '1', '2'].map((k) => g(`Finger${i}${k}`))); return { clav: g('Clavicle'), up: g('UpperArm'), low: g('Forearm'), hand: g('Hand'), fingers, rest: fingers.map((f) => f.map((x) => x.quaternion.clone())), l1: g('Forearm').position.length(), l2: g('Hand').position.length() }; };
    this.bones = { L: one('L'), R: one('R') };
  }
  /** `weight` blends from the animated pose; `out` points where the elbow should go. */
  reach(side: Side, g: Grip, out: THREE.Vector3, weight: number) {
    if (weight <= 0.001) return; const B = this.bones[side]; B.clav.updateWorldMatrix(true, true);
    pos(B.up, a); const far = a.distanceTo(g.wrist) - (B.l1 + B.l2) * 0.97; // a long reach brings the shoulder forward
    if (far > 0) { pos(B.clav, b); u.subVectors(a, b).normalize(); w.subVectors(g.wrist, b).normalize(); q1.setFromUnitVectors(u, w); q2.identity().slerp(q1, clamp(far / 0.2, 0, 0.4) * weight); q1.copy(q2); rotateWorld(B.clav, q1); B.clav.updateWorldMatrix(false, true); pos(B.up, a); }
    B.hand.getWorldQuaternion(q1); const handBefore = q1.clone(); pos(B.hand, c); t.lerpVectors(c, g.wrist, weight);
    const d = clamp(a.distanceTo(t), 0.08, (B.l1 + B.l2) * 0.998); u.subVectors(t, a).normalize(); t.copy(a).addScaledVector(u, d);
    const along = (B.l1 * B.l1 - B.l2 * B.l2 + d * d) / (2 * d), high = Math.sqrt(Math.max(0, B.l1 * B.l1 - along * along)); // elbow on the circle both bones allow
    pos(B.low, b); w.copy(out).multiplyScalar(weight).addScaledVector(n.subVectors(b, a).normalize(), 1 - weight); w.addScaledVector(u, -w.dot(u)).normalize(); const ex = a.x + u.x * along + w.x * high, ey = a.y + u.y * along + w.y * high, ez = a.z + u.z * along + w.z * high; hinge.crossVectors(u, w).normalize();
    this.aim(B.up, B.low, ex, ey, ez); this.aim(B.low, B.hand, t.x, t.y, t.z);
    // wrist
    n.crossVectors(g.fingers, g.palm).normalize(); w.crossVectors(n, g.fingers).normalize(); m.makeBasis(g.fingers, w, n); q3.setFromRotationMatrix(m); const goal = handBefore.slerp(q3, weight); B.hand.parent!.getWorldQuaternion(q2); B.hand.quaternion.copy(q2.invert().multiply(goal));
    B.fingers.forEach((f, i) => { const k = g.curl[i]; f.forEach((bone, j) => { q1.copy(B.rest[i][j]).multiply(q2.setFromAxisAngle(Z, k * (i === 0 ? (j ? 0.8 : 0.35) : [1, 1.15, 0.7][j]))); bone.quaternion.slerp(q1, weight); }); });
    B.hand.updateWorldMatrix(false, true);
  }
  /** Points a bone (its own +X) at a place and rolls it so its hinge matches the arm's plane. */
  private aim(bone: THREE.Object3D, tip: THREE.Object3D, x: number, y: number, z: number) {
    bone.updateWorldMatrix(true, false); tip.updateWorldMatrix(false, false); pos(bone, b); pos(tip, c); q1.setFromUnitVectors(c.sub(b).normalize(), w.set(x, y, z).sub(b).normalize()); const dir = w.clone(); rotateWorld(bone, q1); bone.updateWorldMatrix(false, true);
    // both forearm and upper arm bend about their own Z
    bone.getWorldQuaternion(q1); c.copy(Z).applyQuaternion(q1); c.addScaledVector(dir, -c.dot(dir)).normalize(); const h = hinge.clone().addScaledVector(dir, -hinge.dot(dir)).normalize(); const ang = Math.atan2(n.crossVectors(c, h).dot(dir), c.dot(h)); if (Math.abs(ang) > 0.01) { rotateWorld(bone, q1.setFromAxisAngle(dir, ang * 0.7)); bone.updateWorldMatrix(false, true); }
  }
}
