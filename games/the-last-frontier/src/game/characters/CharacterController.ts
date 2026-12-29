import * as THREE from 'three';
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
  private hidden = false; private skip = 0; private owed = 0;

  private constructor(readonly model: CharacterModel, clips: THREE.AnimationClip[]) {
    model.scene.rotation.y = MODEL_YAW; this.root.add(model.scene);
    this.animation = new AnimationController(model, clips); this.face = new FaceController(model); this.animation.update({ state: 'idle', speed: 0 }, Math.random() * 3 + 0.01, null);
  }
  static async load(model: string, gender: 'm' | 'f', outfit: Partial<Customization> = {}, o: LoadOptions = {}) {
    const [body, core] = await Promise.all([CharacterModel.load(model, outfit, o.detail), loadGLTF(`characters/anims_${gender}.glb`)]);
    const c = new CharacterController(body, core.animations);
    if (o.emotes) await loadGLTF(`characters/emotes_${gender}.glb`).then((g) => c.animation.add(g.animations)).catch(() => { /* the core clips are enough to keep going */ });
    return c;
  }
  dress(outfit: Partial<Customization>) { return this.model.dress(outfit); }

  /** Turns eyes, head and shoulders towards a world position. */
  lookAt(p: THREE.Vector3 | null, share = 1) {
    if (!p) { this.animation.look(null); this.face.gaze(0, 0); return; }
    this.root.getWorldQuaternion(turnQ); eye.setFromMatrixPosition(this.model.bones.get('b_Head')!.matrixWorld); eye.y += 0.09;
    chest.subVectors(p, eye).applyQuaternion(turnQ.invert()); const yaw = Math.atan2(-chest.x, -chest.z), pitch = Math.atan2(chest.y, Math.hypot(chest.x, chest.z));
    this.animation.look(yaw * share * 0.86, pitch * share * 0.8); this.face.gaze(yaw * 0.3, pitch * 0.4);
  }
  /** Chooses detail and update rate from the distance to the camera. */
  setDistance(d: number, bias = 1) { const far = d * bias > (this.model.level ? 11 : 13); this.model.setLod(far ? 1 : 0); this.skip = d * bias > 60 ? 3 : d * bias > 26 ? 1 : 0; this.animation.footIK = d * bias > 24 ? 0 : 1; }

  update(i: MotionInput, dt: number) {
    if (dt <= 0) return;
    this.owed += dt; if (this.skip > 0 && this.owed < (this.skip + 1) / 60) return; // distant people animate less often
    const t = this.owed; this.owed = 0; this.animation.update(i, t, this.hidden ? null : this.ground); if (this.model.level === 0 && !this.hidden) this.face.update(t);
  }
  locomotion(state: MoveState, speed: number, dt: number) { this.update({ state, speed }, dt); }
  stand(clip: ClipName) { this.animation.setBase(clip); }
  /** In first person the body stays in the world as a shadow only. */
  setHidden(h: boolean) { this.hidden = h; this.model.setHidden(h); }
  dispose() { this.animation.dispose(); this.model.dispose(); this.root.removeFromParent(); }
}
