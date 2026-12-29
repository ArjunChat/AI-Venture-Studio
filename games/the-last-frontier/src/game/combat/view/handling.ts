import * as THREE from 'three';
import { clamp, smoothstep } from '../../../utils/math';
import type { WeaponPoints } from './WeaponModel';

/** Where the left hand, the magazine and the weapon itself are at one moment. All positions are in weapon space. */
export interface Handling { /** Left hand target. */ left: THREE.Vector3; /** 0 holds the front grip, 1 holds something narrow from below. */ pinch: number; /** Offset of the magazine, or null while it is in a pouch. */ mag: THREE.Vector3 | null; pull: number; /** Weapon rotation while handling it, radians. */ pitch: number; roll: number; drop: number }
const h: Handling = { left: new THREE.Vector3(), pinch: 0, mag: new THREE.Vector3(), pull: 0, pitch: 0, roll: 0, drop: 0 };
const off = new THREE.Vector3(), pouch = new THREE.Vector3(), magHand = new THREE.Vector3(), S = (a: number, b: number, x: number) => smoothstep(a, b, clamp(x, Math.min(a, b), Math.max(a, b)));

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
