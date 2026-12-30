import * as THREE from 'three';
import { smoothstep } from '../../utils/math';
import { loadGLTF } from '../core/assets';
import type { MoveState } from '../player/PlayerState';
import { AnimationController, type GroundFn } from './AnimationController';
import { CharacterModel } from './CharacterModel';
import type { Customization } from './Customization';
import { FaceController } from './FaceController';
import type { ClipName, MotionInput } from './motion';

/** The rig faces +Z; gameplay yaw 0 faces -Z. */
export const MODEL_YAW = Math.PI;
export interface LoadOptions { detail?: 'low' | 'full'; /** Stream the idle variations and conversation clips as well. */ emotes?: boolean }
const eye = new THREE.Vector3(), chest = new THREE.Vector3(), turnQ = new THREE.Quaternion();

/** One person in the world: model, motion and face behind a small interface used by the player, NPCs and the preview. */
export class CharacterController {
  readonly root = new THREE.Group(); readonly animation: AnimationController; readonly face: FaceController;
  /** Surface used for foot placement; null keeps the captured feet. */
  ground: GroundFn | null = null;
  /** Sits up in bed, with the place where the hips rest at the origin. */ seated = false;
  private hidden = false; private skip = 0; private owed = 0;
  /** Incapacitated people sink and come to rest on one side. */ down = false; private sunk = 0; private readonly tilt = new THREE.Group(); /** Side they fall to. */ fallTo = 1;

  private constructor(readonly model: CharacterModel, clips: THREE.AnimationClip[]) {
    model.scene.rotation.y = MODEL_YAW; this.root.add(this.tilt); this.tilt.add(model.scene);
    this.animation = new AnimationController(model, clips); this.face = new FaceController(model); this.animation.update({ state: 'idle', speed: 0 }, Math.random() * 3 + 0.01, null);
  }
  static async load(model: string, gender: 'm' | 'f', outfit: Partial<Customization> = {}, o: LoadOptions = {}) {
    const [body, core] = await Promise.all([CharacterModel.load(model, outfit, o.detail), loadGLTF(`characters/anims_${gender}.glb`)]);
    const c = new CharacterController(body, core.animations);
    if (o.emotes) await loadGLTF(`characters/emotes_${gender}.glb`).then((g) => c.animation.add(g.animations)).catch(() => { /* the core clips are enough to keep going */ });
    return c;
  }
  /** Between the eyes, world space, as last drawn. */
  eyes(out: THREE.Vector3) { out.setFromMatrixPosition(this.model.bones.get('b_Head')!.matrixWorld); out.y += 0.07; return out; }
  dress(outfit: Partial<Customization>) { return this.model.dress(outfit); }

  /** Turns eyes, head and shoulders towards a world position. */
  lookAt(p: THREE.Vector3 | null, share = 1) {
    if (!p) { this.animation.look(null); this.face.gaze(0, 0); return; }
    this.root.getWorldQuaternion(turnQ); eye.setFromMatrixPosition(this.model.bones.get('b_Head')!.matrixWorld); eye.y += 0.09;
    chest.subVectors(p, eye).applyQuaternion(turnQ.invert()); const yaw = Math.atan2(-chest.x, -chest.z), pitch = Math.atan2(chest.y, Math.hypot(chest.x, chest.z));
    this.animation.look(yaw * share * 0.86, pitch * share * 0.8); this.face.gaze(yaw * 0.3, pitch * 0.4);
  }
  /** Chooses detail and update rate from the distance to the camera. */
  setDistance(d: number, bias = 1) { const far = d * bias > (this.model.level ? 11 : 13); this.model.setLod(far ? 1 : 0); this.skip = d * bias > 60 ? 3 : d * bias > 26 ? 1 : 0; this.animation.footIK = d * bias > 24 || this.sunk > 0.02 ? 0 : 1; }

  update(i: MotionInput, dt: number) {
    if (dt <= 0) return;
    this.owed += dt; if (this.skip > 0 && this.owed < (this.skip + 1) / 60) return; // distant people animate less often
    const t = this.owed; this.owed = 0; if (this.down || this.sunk > 0) { this.sink(t); if (this.sunk > 0.02) i = { state: this.sunk < 0.45 ? 'crouch' : 'idle', speed: 0 }; } this.animation.update(i, t, this.hidden || this.seated || this.sunk > 0.3 ? null : this.ground); if (this.seated) this.settleBack(); if (this.sunk > 0.3) this.slacken(smoothstep(0.35, 1, this.sunk)); if (this.model.level === 0 && !this.hidden) this.face.update(t);
  }
  /** Leaning against the head of a bed: back at an angle, legs out under the blanket, hands in the lap. Nobody was captured sitting, so the standing pose is folded in code. */
  private settleBack() {
    const lean = 0.52, hips = this.model.bones.get('b_Hips') ?? this.model.bones.get('b_Pelvis')!; this.tilt.position.set(0, 0, 0); this.tilt.rotation.set(lean, 0, 0); this.root.updateWorldMatrix(true, true);
    const p = this.root.worldToLocal(hips.getWorldPosition(new THREE.Vector3())); this.tilt.position.set(-p.x, -p.y + 0.1, -p.z);
    this.bend(1, (by, side) => { by('b_LThigh', side, 1.05); by('b_RThigh', side, 1.08); by('b_LCalf', side, -0.08); by('b_RCalf', side, -0.12); by('b_Spine', side, 0.1); by('b_Neck', side, -0.22); by('b_LUpperArm', side, 0.62); by('b_RUpperArm', side, 0.5); by('b_LForearm', side, 0.62); by('b_RForearm', side, 0.8); });
  }
  /** Turns bones about the body's own sides and front, on top of the pose they have. */
  private bend(k: number, pose: (by: (n: string, axis: THREE.Vector3, a: number) => void, side: THREE.Vector3, front: THREE.Vector3) => void) {
    const B = this.model.bones; this.root.updateWorldMatrix(true, true); const side = new THREE.Vector3(1, 0, 0).transformDirection(this.tilt.matrixWorld), front = new THREE.Vector3(0, 0, 1).transformDirection(this.tilt.matrixWorld);
    pose((n, axis, a) => { const b = B.get(n); if (!b) return; b.parent!.updateWorldMatrix(true, false); const w = b.parent!.getWorldQuaternion(new THREE.Quaternion()); b.quaternion.premultiply(w.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(axis, a * k)).multiply(w)); }, side, front);
  }
  /** There is no fall in the motion library, so the captured crouch is laid down in code: knees first, then over onto the shoulder. */
  private sink(dt: number) {
    this.sunk = Math.min(1, Math.max(0, this.sunk + (this.down ? dt / 1.15 : -dt / 1.5))); const k = smoothstep(0.25, 1, this.sunk), e = k * k * (3 - 2 * k), y = this.root.position.y, { x, z } = this.root.position, g = this.ground, f = this.fallTo; this.tilt.rotation.set(0, 0, -f * 1.54 * e); this.tilt.position.set(-f * 0.75 * e, 0.17 * e, 0);
    if (g && e > 0) { const c = Math.cos(this.root.rotation.y), n = Math.sin(this.root.rotation.y), feet = g(x - c * f * 0.75, z + n * f * 0.75, y), head = g(x + c * f * 0.8, z - n * f * 0.8, y); this.tilt.position.y += (feet - y) * e; this.tilt.rotation.z += f * Math.atan2(head - feet, 1.55) * e; }
  }
  /** Bends the resting body the way somebody lies on their side: knees drawn up, back rounded, arms loose in front. */
  private slacken(k: number) {
    this.bend(k, (by, side, front) => { by('b_Spine', side, -0.18); by('b_Spine1', side, -0.16); by('b_Neck', side, -0.2); by('b_Neck', front, -this.fallTo * 0.2); by('b_LThigh', side, 0.62); by('b_LCalf', side, -1.05); by('b_RThigh', side, 0.36); by('b_RCalf', side, -0.7); by('b_LUpperArm', side, 0.75); by('b_RUpperArm', side, 0.6); by('b_LForearm', side, 0.5); by('b_RForearm', side, 0.7);
    const up = this.fallTo > 0 ? 'L' : 'R'; by(`b_${up}Thigh`, front, this.fallTo * 0.2); by(`b_${up}UpperArm`, front, this.fallTo * 0.55); }); // the upper limbs sink towards the ground
  }
  get fallen() { return this.sunk; }
  locomotion(state: MoveState, speed: number, dt: number) { this.update({ state, speed }, dt); }
  stand(clip: ClipName) { this.animation.setBase(clip); }
  /** The player's own body is never drawn. It stays in the world as a cheap shadow, without a face to animate. */
  asShadow() { this.hidden = true; this.model.setHidden(true); this.model.setLod(1); this.animation.footIK = 0; }
  dispose() { this.animation.dispose(); this.model.dispose(); this.root.removeFromParent(); }
}
