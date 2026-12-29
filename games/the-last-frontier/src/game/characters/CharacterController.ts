import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { clamp, damp } from '../../utils/math';
import { loadGLTF } from '../core/assets';
import type { MoveState } from '../player/PlayerState';

export type ClipName = 'idle' | 'look' | 'crouch' | 'walk' | 'run' | 'talk' | 'listen';
const NATIVE = { m: { walk: 1.02, run: 2.87 }, f: { walk: 1.21, run: 2.76 } };
/** The rig faces +Z; gameplay yaw 0 faces -Z. */
export const MODEL_YAW = Math.PI;

/** A skinned GLB character with weight-blended clips. Any model sharing the skeleton can be dropped in. */
export class CharacterController {
  readonly root = new THREE.Group();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<ClipName, THREE.AnimationAction>();
  private readonly weight = new Map<ClipName, number>();
  private readonly mats: THREE.Material[] = [];
  private hidden = false;

  private constructor(model: THREE.Object3D, clips: THREE.AnimationClip[], private gender: 'm' | 'f') {
    model.rotation.y = MODEL_YAW; this.root.add(model);
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = o.receiveShadow = true; o.frustumCulled = false; // skinned bounds do not follow the pose
      o.material = Array.isArray(o.material) ? o.material.map((m: THREE.Material) => m.clone()) : (o.material as THREE.Material).clone();
      this.mats.push(...(Array.isArray(o.material) ? o.material : [o.material]));
    });
    this.mixer = new THREE.AnimationMixer(model);
    for (const c of clips) { const a = this.mixer.clipAction(c), n = c.name as ClipName; a.play(); a.setEffectiveWeight(n === 'idle' ? 1 : 0); this.actions.set(n, a); this.weight.set(n, n === 'idle' ? 1 : 0); }
    this.mixer.update(Math.random() * 3);
  }
  static async load(model: string, gender: 'm' | 'f') {
    const [body, anims] = await Promise.all([loadGLTF(`characters/${model}.glb`), loadGLTF(`characters/anims_${gender}.glb`)]);
    return new CharacterController(cloneSkinned(body.scene), anims.animations, gender);
  }

  /** Blends towards the given clip weights (which should sum to 1). */
  play(target: Partial<Record<ClipName, number>>, dt: number, rate = 9) {
    let sum = 0;
    for (const n of this.actions.keys()) { const w = damp(this.weight.get(n)!, target[n] ?? 0, rate, dt); this.weight.set(n, w); sum += w; }
    for (const [n, a] of this.actions) a.setEffectiveWeight(this.weight.get(n)! / (sum || 1));
    this.mixer.update(dt);
  }
  locomotion(state: MoveState, speed: number, dt: number) {
    const native = NATIVE[this.gender], walk = this.actions.get('walk')!, run = this.actions.get('run')!;
    walk.timeScale = clamp(speed / native.walk, 0.5, 2.1); run.timeScale = state === 'air' ? 0.15 : clamp(speed / native.run, 0.6, 1.75);
    if (state === 'air') this.play({ run: 0.75, crouch: 0.25 }, dt, 10);
    else if (state === 'crouch') { const m = clamp(speed / 1.5, 0, 1) * 0.42; this.play({ crouch: 1 - m, walk: m }, dt); }
    else if (speed < 0.25) this.play({ idle: 1 }, dt);
    else { const r = clamp((speed - 2.2) / 2.2, 0, 1), i = clamp(1 - speed / 0.9, 0, 1); this.play({ idle: i, walk: (1 - i) * (1 - r), run: (1 - i) * r }, dt); }
  }
  /** In first person the body stays in the world as a shadow only. */
  setHidden(h: boolean) { if (h === this.hidden) return; this.hidden = h; for (const m of this.mats) { m.colorWrite = !h; m.depthWrite = !h; } }
  dispose() { this.mixer.stopAllAction(); this.root.removeFromParent(); this.mats.forEach((m) => m.dispose()); }
}
