import { clamp, wrapAngle } from '../../utils/math';
import type { Body } from '../combat/Ballistics';
import type { Vec3 } from '../combat/events';

/** Somebody an enemy might notice. */
export interface Sightable extends Body { speed: number; crouched: boolean; /** 1 for the player; squad members keep low and count for less. */ profile: number }
export type NoiseKind = 'steps' | 'shot' | 'shout' | 'power' | 'impact' | 'door';
export interface Noise { at: Vec3; radius: number; kind: NoiseKind; by: string }

/** One set of rules for every enemy. The help text in the game quotes these, so nothing here is hidden from the player. */
export const SENSES = {
  range: 46, /** Half-angles in radians: seen clearly, and only noticed. */ centre: 1.05, edge: 1.7, /** Felt whatever the direction. */ close: 2,
  /** Awareness per second for a walking person in plain view, up close. */ rate: 3,
  posture: { crouched: 0.5, standing: 1 }, motion: { still: 0.6, walking: 1, sprinting: 1.5 }, /** Share hidden by thick forest. */ forest: 0.5,
  steps: { crouched: 2.5, walking: 8, sprinting: 17 }, /** Walls and rocks soften sound. */ muffled: 0.6,
  /** How much easier somebody with a lit torch is to notice. */ torch: 1.6, /** Share hidden by the dark before dawn. */ dark: 0.4,
  suspicious: 0.35, investigate: 0.65, alert: 1, fade: 0.11,
};

/** How exposed a target is to one observer, 0 to 1, before checking that nothing stands between them. */
export function exposure(o: { pos: Vec3; yaw: number }, t: Sightable, forest: number, dark = 0): number {
  const dx = t.pos.x - o.pos.x, dz = t.pos.z - o.pos.z, d = Math.hypot(dx, dz); if (d > SENSES.range) return 0;
  const off = Math.abs(wrapAngle(Math.atan2(-dx, -dz) - o.yaw)), angle = d < SENSES.close ? 1 : off <= SENSES.centre ? 1 : off <= SENSES.edge ? 0.35 : 0; if (!angle) return 0;
  const near = clamp(1.08 - d / SENSES.range, 0, 1) ** 2, move = t.speed < 0.3 ? SENSES.motion.still : t.speed > 3.6 ? SENSES.motion.sprinting : SENSES.motion.walking;
  return angle * near * move * (t.crouched ? SENSES.posture.crouched : SENSES.posture.standing) * (1 - SENSES.forest * clamp(forest, 0, 1) * clamp(d / 14, 0, 1)) * (1 - SENSES.dark * dark) * t.profile;
}
/** Loudness of footsteps in metres; 0 when standing. */
export const stepNoise = (speed: number, crouched: boolean) => (speed < 0.4 ? 0 : crouched ? SENSES.steps.crouched : speed > 3.6 ? SENSES.steps.sprinting : SENSES.steps.walking);
