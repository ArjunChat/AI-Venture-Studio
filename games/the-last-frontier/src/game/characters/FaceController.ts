import * as THREE from 'three';
import { clamp, damp } from '../../utils/math';
import type { CharacterModel } from './CharacterModel';

export const FACE_UNITS = ['eyeBlink', 'eyeSquint', 'eyeWide', 'eyeLookUp', 'eyeLookDown', 'browDown', 'browOuterUp', 'browInnerUp', 'cheekSquint', 'cheekPuff', 'noseSneer', 'jawOpen', 'mouthSmile', 'mouthFrown', 'mouthPress', 'mouthStretch', 'mouthFunnel', 'mouthPucker', 'mouthUpperUp', 'mouthLowerDown', 'mouthRollLower', 'mouthShrugUpper'] as const;
export type FaceUnit = (typeof FACE_UNITS)[number];
export type Expression = 'neutral' | 'focused' | 'concerned' | 'angry' | 'sad' | 'confident' | 'surprised' | 'determined';
export type FacePose = Partial<Record<FaceUnit, number>>;

/** Restrained poses: enough to read across a conversation, never theatrical. */
export const EXPRESSIONS: Record<Expression, FacePose> = {
  neutral: {},
  focused: { browDown: 0.34, eyeSquint: 0.3, mouthPress: 0.18 },
  concerned: { browInnerUp: 0.62, browDown: 0.16, eyeSquint: 0.1, mouthFrown: 0.24, mouthPress: 0.12 },
  angry: { browDown: 0.82, eyeSquint: 0.36, noseSneer: 0.34, mouthPress: 0.36, mouthFrown: 0.26 },
  sad: { browInnerUp: 0.78, eyeLookDown: 0.22, mouthFrown: 0.46, mouthShrugUpper: 0.16 },
  confident: { mouthSmile: 0.3, cheekSquint: 0.24, eyeSquint: 0.14, browOuterUp: 0.12 },
  surprised: { browInnerUp: 0.56, browOuterUp: 0.6, eyeWide: 0.58, jawOpen: 0.13 },
  determined: { browDown: 0.52, eyeSquint: 0.24, mouthPress: 0.42, mouthStretch: 0.08 },
};

/** Drives expression, speech shapes, blinking and gaze for one face. */
export class FaceController {
  expression: Expression = 'neutral'; private strength = 1;
  private readonly value = new Float32Array(FACE_UNITS.length); private readonly speech = new Float32Array(FACE_UNITS.length); private speechTarget: FacePose = {};
  private blinkIn = 1 + Math.random() * 3; private blink = 0; private dart = 0; private dartX = 0; private dartY = 0; private gx = 0; private gy = 0; private yaw = 0; private pitch = 0;
  private readonly rest: [THREE.Bone, THREE.Quaternion][]; private readonly q = new THREE.Quaternion(); private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  constructor(private model: CharacterModel) { this.rest = ['b_LEye', 'b_REye'].map((n) => model.bones.get(n)!).filter(Boolean).map((b) => [b, b.quaternion.clone()]); }
  set(x: Expression, strength = 1) { this.expression = x; this.strength = clamp(strength, 0, 1.25); }
  /** Mouth shape for the sound being spoken right now. */
  speak(p: FacePose) { this.speechTarget = p; }
  /** Direction of the eyes relative to the head. */
  gaze(yaw: number, pitch: number) { this.gx = clamp(yaw, -0.5, 0.5); this.gy = clamp(pitch, -0.35, 0.35); }
  get values() { return this.value; }

  update(dt: number) {
    const pose = EXPRESSIONS[this.expression], talking = this.speechTarget.jawOpen !== undefined;
    if ((this.blinkIn -= dt) < 0) { this.blink = 1; this.blinkIn = (Math.random() < 0.14 ? 0.24 : 1.8 + Math.random() * 3.6) * (this.expression === 'focused' ? 1.5 : 1); }
    this.blink = Math.max(0, this.blink - dt / 0.17); const lid = Math.sin(Math.min(1, this.blink) * Math.PI);
    if ((this.dart -= dt) < 0) { this.dart = 0.5 + Math.random() * 1.9; this.dartX = (Math.random() - 0.5) * 0.09; this.dartY = (Math.random() - 0.5) * 0.05; }
    this.yaw = damp(this.yaw, this.gx + this.dartX, 26, dt); this.pitch = damp(this.pitch, this.gy + this.dartY, 26, dt);
    for (const [b, r] of this.rest) b.quaternion.copy(r).multiply(this.q.setFromEuler(this.e.set(-this.pitch, this.yaw, 0)));
    FACE_UNITS.forEach((u, i) => {
      this.speech[i] = damp(this.speech[i], this.speechTarget[u] ?? 0, 24, dt);
      const mouth = i >= 11, x = (pose[u] ?? 0) * this.strength * (mouth && talking ? 0.55 : 1); this.value[i] = damp(this.value[i], x, 5, dt);
    });
    for (const m of this.model.faces) {
      const inf = m.morphTargetInfluences!; for (let i = 0; i < inf.length; i++) inf[i] = clamp(this.value[i] + this.speech[i], 0, 1);
      inf[0] = Math.max(inf[0], lid); inf[4] = Math.max(inf[4], Math.max(0, -this.pitch) * 1.3); inf[3] = Math.max(inf[3], Math.max(0, this.pitch) * 1.1);
    }
  }
}
