import * as THREE from 'three';
import { clamp, smoothstep } from '../../../utils/math';
import type { WeaponPoints } from './WeaponModel';

/** Where the left hand, the magazine and the weapon itself are at one moment. All positions are in weapon space. */
export interface Handling { /** Left hand target. */ left: THREE.Vector3; /** 0 holds the front grip, 1 holds something narrow from below. */ pinch: number; /** Offset of the magazine, or null while it is in a pouch. */ mag: THREE.Vector3 | null; pull: number; /** Weapon rotation while handling it, radians. */ pitch: number; roll: number; drop: number }
const h: Handling = { left: new THREE.Vector3(), pinch: 0, mag: new THREE.Vector3(), pull: 0, pitch: 0, roll: 0, drop: 0 };
const off = new THREE.Vector3(), pouch = new THREE.Vector3(), magHand = new THREE.Vector3(), S = (a: number, b: number, x: number) => smoothstep(a, b, clamp(x, Math.min(a, b), Math.max(a, b)));

/** Looking the weapon over: its right side, then the left while the action is drawn back far enough to see the chamber. The mark at 0.62 is the one the rules use for the sound. */
export function inspection(p: WeaponPoints, t: number) {
  const right = S(0.05, 0.16, t) * (1 - S(0.36, 0.46, t)), leftSide = S(0.4, 0.52, t) * (1 - S(0.88, 1, t)), hand = S(0.5, 0.58, t) * (1 - S(0.72, 0.82, t)), pull = S(0.6, 0.64, t) * (1 - S(0.68, 0.71, t)) * 0.55;
  h.left.copy(p.support).lerp(p.bolt, hand); h.left.z += pull * p.travel * hand; h.pinch = hand; h.pull = pull; h.mag = off.set(0, 0, 0);
  h.pitch = h.roll = h.drop = 0; return { h, yaw: right * -0.62 + leftSide * 0.72, pitch: right * 0.42 + leftSide * 0.3, roll: right * -0.5 + leftSide * 0.42, x: right * -0.03 + leftSide * 0.03, y: (right + leftSide) * 0.055, z: (right + leftSide) * -0.05 };
}
/** Reload choreography, written in code because the motion library has no weapon clips. The marks at 0.22, 0.68 and 0.88 are the moments the rules use, so sound, rounds and hands agree. */
export function handling(p: WeaponPoints, reload: number, dry: boolean): Handling {
  h.left.copy(p.support); h.pinch = 0; h.pull = 0; h.pitch = 0; h.roll = 0; h.drop = 0; h.mag = off.set(0, 0, 0); if (reload <= 0) return h;
  const r = reload, tilt = S(0, 0.14, r) * (1 - S(0.86, 1, r)); h.pitch = 0.26 * tilt; h.roll = -0.42 * tilt; h.drop = 0.05 * tilt; magHand.copy(p.mag); pouch.set(-0.13, -0.3, 0.16);
  if (r < 0.16) h.left.lerp(magHand, S(0, 0.16, r)); else if (r < 0.22) h.left.copy(magHand);
  else if (r < 0.45) { const k = S(0.22, 0.45, r); h.left.lerpVectors(magHand, pouch, k); off.subVectors(h.left, magHand); if (r > 0.42) h.mag = null; }
  else if (r < 0.68) { const k = S(0.48, 0.66, r); h.left.lerpVectors(pouch, magHand, k); h.left.y -= Math.sin(k * Math.PI) * 0.03; off.subVectors(h.left, magHand); if (r < 0.48) h.mag = null; }
  else if (dry) { if (r < 0.78) h.left.lerpVectors(magHand, p.bolt, S(0.68, 0.78, r)); else if (r < 0.9) { h.pull = S(0.79, 0.85, r) * (1 - S(0.87, 0.89, r)); h.left.copy(p.bolt); h.left.z += h.pull * p.travel; } else h.left.lerpVectors(p.bolt, p.support, S(0.9, 1, r)); }
  else h.left.lerpVectors(magHand, p.support, S(0.7, 0.92, r));
  h.pinch = S(0.06, 0.14, r) * (1 - S(0.9, 1, r)); if (r > 0.68 && r < 0.72) h.drop -= 0.012 * Math.sin(((r - 0.68) / 0.04) * Math.PI); // the slap that seats the magazine
  return h;
}
