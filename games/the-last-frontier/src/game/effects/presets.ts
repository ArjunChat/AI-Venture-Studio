import type * as THREE from 'three';
import type { Particle, Spawn } from './ParticleSystem';

const R = (a: number, b: number) => a + Math.random() * (b - a);
const set = (p: Particle, v: Partial<Particle>) => Object.assign(p, v);

/** Reusable particle looks. Each returns a spawn function bound to an origin. */
export const smoke = (o: THREE.Vector3, size = 1, dark = 0.3): Spawn => (p) => { const c = R(dark, dark + 0.12); set(p, { x: o.x + R(-0.08, 0.08), y: o.y, z: o.z + R(-0.08, 0.08), vx: R(-0.1, 0.1), vy: R(0.8, 1.4), vz: R(-0.1, 0.1), life: R(3.5, 6), size0: 0.3 * size, size1: 2.6 * size, r: c * 1.1, g: c, b: c * 0.95, alpha: 0.2, drag: 0.35, gravity: -0.12 }); };
/** What stands in the air over a great deal of falling water: spray, and the dust of the banks it takes along. */
export const spray = (o: THREE.Vector3, size = 1, alpha = 0.3): Spawn => (p) => { const c = R(0.5, 0.64); set(p, { x: o.x + R(-1, 1) * size, y: o.y, z: o.z + R(-1, 1) * size, vx: R(-1.2, 1.2), vy: R(1.2, 3.4), vz: R(0, 2.4), life: R(3, 6), size0: size, size1: 3 * size, r: c, g: c * 0.94, b: c * 0.86, alpha, drag: 0.3, gravity: 0.3 }); };
export const fire = (o: THREE.Vector3): Spawn => (p) => set(p, { x: o.x + R(-0.16, 0.16), y: o.y, z: o.z + R(-0.16, 0.16), vx: R(-0.1, 0.1), vy: R(0.9, 1.8), vz: R(-0.1, 0.1), life: R(0.35, 0.8), size0: 0.34, size1: 0.08, r: 2.4, g: R(0.6, 1.1), b: 0.14, alpha: 0.5, drag: 0.6 });
export const sparks = (o: THREE.Vector3, hot = 1): Spawn => (p) => set(p, { x: o.x, y: o.y, z: o.z, vx: R(-1.6, 1.6), vy: R(0.5, 3.4), vz: R(-1.6, 1.6), life: R(0.4, 1.1), size0: 0.045, size1: 0.01, r: 7 * hot, g: 4 * hot, b: hot > 1 ? 9 : 1.4, alpha: 1, gravity: 7 });
export const footDust = (x: number, y: number, z: number, power = 1): Spawn => (p) => set(p, { x: x + R(-0.15, 0.15), y: y + 0.05, z: z + R(-0.15, 0.15), vx: R(-0.6, 0.6) * power, vy: R(0.2, 0.7) * power, vz: R(-0.6, 0.6) * power, life: R(0.7, 1.4), size0: 0.15, size1: 0.8 * power, r: 0.5, g: 0.41, b: 0.31, alpha: 0.16, drag: 1.6 });
/** Ambient emitters live in a box around the viewer. */
export const motes = (cam: THREE.Vector3): Spawn => (p) => set(p, { x: cam.x + R(-13, 13), y: cam.y + R(-1.5, 4), z: cam.z + R(-13, 13), vx: 0.5, vy: R(-0.05, 0.1), vz: 0.2, life: R(4, 8), size0: 0.022, size1: 0.022, r: 1.5, g: 1.05, b: 0.66, alpha: 0.6, drag: 0.5 });
export const debris = (cam: THREE.Vector3): Spawn => (p) => set(p, { x: cam.x + R(-20, 10), y: cam.y + R(-0.5, 5), z: cam.z + R(-16, 14), vx: R(1, 3), vy: R(-0.2, 0.3), vz: R(0, 1), life: R(4, 7), size0: 0.045, size1: 0.045, r: R(0.35, 0.6), g: R(0.26, 0.36), b: 0.1, alpha: 0.95, drag: 0.7, gravity: 0.32, spin: R(-5, 5), shape: 1 });
export const blownDust = (cam: THREE.Vector3, ground: (x: number, z: number) => number): Spawn => (p) => { const x = cam.x + R(-34, 26), z = cam.z + R(-30, 26); set(p, { x, y: ground(x, z) + 0.3, z, vx: R(2, 4), vy: R(0, 0.3), vz: R(0.5, 1.5), life: R(3, 6), size0: 1, size1: 5, r: 0.62, g: 0.5, b: 0.38, alpha: 0.05, drag: 0.4 }); };
