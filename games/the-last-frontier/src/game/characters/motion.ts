import { clamp, damp } from '../../utils/math';
import type { MoveState } from '../player/PlayerState';

export type CoreClip = 'idle' | 'crouch' | 'stroll' | 'walk' | 'walkFast' | 'run' | 'sprint' | 'turnL' | 'turnR' | 'breathe' | 'talk' | 'listen';
export type EmoteClip = 'idle2' | 'idle3' | 'look' | 'look2' | 'waiting' | 'dust' | 'stretch' | 'rollHead' | 'touchFace' | 'talkRelaxed' | 'talkFirm' | 'talkAngry' | 'talkSad' | 'talkNervous' | 'talk2'
  | 'listenAccept' | 'listenDeny' | 'listenNervous' | 'listenSad' | 'thoughtful' | 'shrug' | 'present';
export type ClipName = CoreClip | EmoteClip;
export const GAITS = ['stroll', 'walk', 'walkFast', 'run', 'sprint'] as const;
export type Gait = (typeof GAITS)[number];
/** Ground speed (m/s) and stride (m per full cycle) of each gait at the character's own leg length. */
export type GaitTable = Record<Gait, { speed: number; stride: number }>;

export type MotionState = 'idle' | 'turn' | 'move' | 'crouch' | 'crouchMove' | 'rise' | 'fall' | 'land';
export interface MotionInput {
  state: MoveState; speed: number;
  /** Direction of travel relative to the body: 0 forwards, positive to the left. */
  heading?: number;
  /** How fast the body is being turned, rad/s, positive to the left. */
  turnRate?: number;
  vy?: number; landed?: number;
}

/** Splits a speed between the two nearest gaits. Below the slowest gait it blends out to standing. */
export function gaitWeights(speed: number, table: GaitTable): { idle: number; gaits: Partial<Record<Gait, number>>; stride: number } {
  const first = table.stroll;
  if (speed <= 0.05) return { idle: 1, gaits: {}, stride: first.stride };
  if (speed < first.speed) { const k = clamp(speed / first.speed, 0, 1), e = Math.sqrt(k); return { idle: 1 - e, gaits: { stroll: e }, stride: first.stride * Math.max(0.55, e) }; }
  for (let i = 0; i < GAITS.length - 1; i++) {
    const a = table[GAITS[i]], b = table[GAITS[i + 1]];
    if (speed <= b.speed) { const k = (speed - a.speed) / (b.speed - a.speed); return { idle: 0, gaits: { [GAITS[i]]: 1 - k, [GAITS[i + 1]]: k }, stride: a.stride + (b.stride - a.stride) * k }; }
  }
  return { idle: 0, gaits: { sprint: 1 }, stride: table.sprint.stride * Math.min(1.25, speed / table.sprint.speed) };
}

/** Which way the hips point and whether the gait plays backwards, for a heading relative to the torso. */
export function hipHeading(heading: number): { hips: number; reverse: boolean } {
  const reverse = Math.abs(heading) > 1.85, h = reverse ? heading - Math.sign(heading) * Math.PI : heading;
  return { hips: clamp(h, -1.15, 1.15), reverse };
}

/** Finite state machine for whole-body movement. It owns timing only; blending happens in the AnimationController. */
export class MotionMachine {
  state: MotionState = 'idle'; time = 0; impact = 0; crouch = 0; turn = 0;
  step(i: MotionInput, dt: number): MotionState {
    this.time += dt;
    const go = (s: MotionState) => { if (s !== this.state) { this.state = s; this.time = 0; } };
    this.turn = damp(this.turn, i.speed < 0.25 ? i.turnRate ?? 0 : 0, 9, dt);
    this.impact = Math.max(0, this.impact - dt / 0.42);
    if (i.landed && i.landed > 1.5) { this.impact = Math.max(this.impact, clamp(i.landed / 11, 0.25, 1)); go('land'); }
    this.crouch = damp(this.crouch, i.state === 'crouch' ? 1 : 0, 9, dt);
    if (i.state === 'air') { go((i.vy ?? 0) > 0.4 ? 'rise' : 'fall'); return this.state; }
    if (this.state === 'land' && this.time < 0.18 && i.speed < 1.2) return this.state;
    if (i.state === 'crouch') go(i.speed > 0.25 ? 'crouchMove' : 'crouch');
    else if (i.speed > 0.25) go('move');
    else go(Math.abs(this.turn) > 0.7 ? 'turn' : 'idle');
    return this.state;
  }
}
