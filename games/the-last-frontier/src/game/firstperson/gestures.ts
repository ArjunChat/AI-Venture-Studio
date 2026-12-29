import * as THREE from 'three';
import { clamp, smoothstep } from '../../utils/math';

/** Things a free hand does. Written for the right hand in the eye's own space (metres, -Z ahead) and mirrored for the left. */
export type Gesture = 'press' | 'touch' | 'push' | 'pull' | 'take' | 'help' | 'point' | 'fist' | 'beckon' | 'lower';
export type Held = 'page' | 'glasses' | 'mic';
export interface HandPose { wrist: THREE.Vector3; fingers: THREE.Vector3; palm: THREE.Vector3; elbow: THREE.Vector3; curl: number[] }
export const makePose = (): HandPose => ({ wrist: new THREE.Vector3(), fingers: new THREE.Vector3(), palm: new THREE.Vector3(), elbow: new THREE.Vector3(), curl: [0, 0, 0, 0, 0] });
type N3 = [number, number, number]; type N5 = [number, number, number, number, number];
export function setPose(o: HandPose, wrist: N3, fingers: N3, palm: N3, curl: N5, elbow: N3 = [0.5, -1, 0.3]) { o.wrist.set(...wrist); o.fingers.set(...fingers); o.palm.set(...palm); o.elbow.set(...elbow); for (let i = 0; i < 5; i++) o.curl[i] = curl[i]; return o; }
export function mixPose(o: HandPose, b: HandPose, k: number) { o.wrist.lerp(b.wrist, k); o.fingers.lerp(b.fingers, k); o.palm.lerp(b.palm, k); o.elbow.lerp(b.elbow, k); for (let i = 0; i < 5; i++) o.curl[i] += (b.curl[i] - o.curl[i]) * k; return o; }
export function mirror(o: HandPose) { for (const v of [o.wrist, o.fingers, o.palm, o.elbow]) v.x = -v.x; return o; }
export const S = (a: number, b: number, x: number) => smoothstep(a, b, clamp(x, a, b));

const OPEN: N5 = [0.2, 0.18, 0.2, 0.24, 0.3], INDEX: N5 = [0.7, 0.05, 1.25, 1.3, 1.3], FIST: N5 = [0.8, 1.35, 1.35, 1.35, 1.35], LOOSE: N5 = [0.35, 0.5, 0.6, 0.65, 0.7], GRIP: N5 = [0.6, 1, 1.05, 1.1, 1.1];
/** Hands out of sight, by the player's side. */
export const atRest = (o: HandPose) => setPose(o, [0.24, -0.62, -0.06], [0, -1, -0.25], [-1, 0, 0], LOOSE, [0.6, -0.4, 0.8]);

export const GESTURES: Record<Gesture, { time: number; /** Uses the other hand as well when it is free. */ both?: boolean; pose(t: number, o: HandPose): void }> = {
  press: { time: 1.25, pose: (t, o) => { const tap = Math.max(0, Math.sin(S(0.25, 0.85, t) * Math.PI * 3)); setPose(o, [0.1, -0.15 - tap * 0.004, -0.45 - tap * 0.03], [-0.12, -0.12, -1], [-0.35, -1, 0.1], INDEX); } },
  touch: { time: 1.7, pose: (t, o) => { const k = S(0.2, 0.75, t); setPose(o, [0.13 - k * 0.07, -0.2, -0.46], [-0.25, -0.3, -1], [-0.2, -1, 0.3], [0.2, 0.2 + k * 0.25, 0.2 + k * 0.2, 0.25, 0.3]); } },
  push: { time: 0.85, pose: (t, o) => { const k = S(0.3, 0.7, t); setPose(o, [0.12 - k * 0.03, -0.17, -0.38 - k * 0.14], [-0.15, 1, -0.35], [0, 0.25, -1], OPEN, [0.7, -1, 0.2]); } },
  pull: { time: 0.85, pose: (t, o) => { const k = S(0.35, 0.8, t), c = S(0.15, 0.35, t); setPose(o, [0.12 + k * 0.05, -0.18, -0.5 + k * 0.16], [-0.35, 0.1, -1], [-1, -0.1, 0.3], [0.3 + c * 0.4, 0.3 + c, 0.3 + c, 0.35 + c, 0.4 + c]); } },
  take: { time: 1.1, both: true, pose: (t, o) => { const c = S(0.4, 0.6, t); setPose(o, [0.12 - c * 0.02, -0.29 + S(0.6, 1, t) * 0.05, -0.4], [-0.2, -0.75, -1], [-0.55, -0.7, 0.4], [0.25 + c * 0.4, 0.25 + c * 0.8, 0.25 + c * 0.85, 0.3 + c * 0.85, 0.35 + c * 0.85]); } },
  help: { time: 1.8, both: true, pose: (t, o) => { const c = S(0.35, 0.55, t), up = S(0.55, 0.95, t); setPose(o, [0.1, -0.27 + up * 0.08, -0.46 + up * 0.08], [-0.1, -0.25, -1], [-1, 0.25, 0], [0.2 + c * 0.4, 0.2 + c * 0.7, 0.2 + c * 0.75, 0.25 + c * 0.75, 0.3 + c * 0.75]); } },
  point: { time: 1.2, pose: (t, o) => { const k = Math.sin(S(0.3, 0.6, t) * Math.PI); setPose(o, [0.17, -0.1, -0.43 - k * 0.04], [-0.12, 0.06, -1], [-0.8, -0.6, 0], INDEX, [0.8, -0.8, 0.2]); } },
  fist: { time: 1.2, pose: (_t, o) => { setPose(o, [0.19, -0.1, -0.38], [-0.1, 1, -0.12], [-0.1, 0.1, -1], FIST, [0.8, -1, 0]); } },
  beckon: { time: 1.35, pose: (t, o) => { const k = 0.5 - Math.cos(S(0.2, 0.85, t) * Math.PI * 4) * 0.5; setPose(o, [0.2, -0.13 + k * 0.02, -0.4 + k * 0.05], [-0.2, 1, -0.5 + k * 1.1], [-0.25, 0.4, 1], [0.3, 0.15 + k * 0.4, 0.15 + k * 0.4, 0.2 + k * 0.4, 0.25 + k * 0.4], [0.8, -1, 0]); } },
  lower: { time: 1.35, pose: (t, o) => { const k = 0.5 - Math.cos(S(0.15, 0.85, t) * Math.PI * 4) * 0.5; setPose(o, [0.17, -0.12 - k * 0.05, -0.42], [-0.15, 0.1, -1], [0, -1, 0], OPEN, [0.9, -0.6, 0.2]); } },
};
/** How far a gesture has taken the hand over, from its progress. */
export const presence = (t: number) => S(0, 0.24, t) * (1 - S(0.76, 1, t));

/** Looking over empty hands: palms first, then the backs, fingers closing once. */
export function handsInspection(t: number, o: HandPose, side: 1 | -1) {
  const turn = S(0.42, 0.62, t + side * 0.02), flex = Math.sin(S(0.16, 0.4, t) * Math.PI) + Math.sin(S(0.68, 0.86, t) * Math.PI) * 0.7;
  return setPose(o, [0.125 + turn * 0.02, -0.16 + turn * 0.02, -0.36], [-0.28 + turn * 0.1, 1, -0.55], [-0.2 + turn * 0.3, 0.45 - turn * 0.9, 1 - turn * 2], [0.15 + flex * 0.4, 0.12 + flex * 0.85, 0.12 + flex * 0.95, 0.16 + flex * 0.95, 0.2 + flex * 0.95], [0.9, -1, 0.1]);
}
/** Free arms while sprinting: fists that come up into the bottom of the view in turn. */
export function sprintArms(gait: number, o: HandPose, side: 1 | -1) { const k = Math.sin(gait * Math.PI) * side; return setPose(o, [0.2 - k * 0.04, -0.27 + k * 0.1, -0.34 - k * 0.12], [-0.25, 0.55, -1], [-1, 0, -0.1], GRIP, [0.6, -1, 0.7]); }
/** Hands around the thing they hold. `t` runs with time. */
export function heldPose(h: Held, o: HandPose, side: 1 | -1, t: number): HandPose | null {
  if (h === 'glasses') return setPose(o, [0.085, -0.07, -0.13], [-0.5, 0.6, -0.8], [-0.8, 0.1, 0.5], [0.4, 0.75, 0.8, 0.85, 0.9], [0.9, -0.8, 0]);
  if (h === 'mic') return side < 0 ? setPose(o, [0.125, -0.18, -0.29], [-0.25, 1, -0.45], [-0.75, 0.1, 0.45], [0.45, 0.85, 0.95, 1, 1], [0.8, -1, 0.2]) : null;
  if (side < 0) return setPose(o, [0.225, -0.175, -0.4], [-0.35, 0.65, -0.75], [-0.9, 0.05, 0.4], [0.15, 0.7, 0.75, 0.8, 0.85], [0.7, -1, 0.3]);
  const line = (t * 0.22) % 1; return setPose(o, [0.055 + Math.sin(t * 1.1) * 0.012, -0.13 - line * 0.06, -0.35], [-0.32, 0.5, -0.9], [-0.35, -0.6, -0.75], INDEX, [0.8, -1, 0.2]); // a finger follows the lines
}
