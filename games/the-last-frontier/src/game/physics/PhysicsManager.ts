import RAPIER from '@dimforge/rapier3d-compat';
import { PHYSICS } from '../../app/gameConfig';

let ready: Promise<void> | null = null;
export const initRapier = () => (ready ??= RAPIER.init());

/** Thin owner of the Rapier world. Everything here also runs headless in Vitest. */
export class PhysicsManager {
  readonly world: RAPIER.World;
  private readonly ball = new RAPIER.Ball(0.2);

  private constructor() {
    this.world = new RAPIER.World({ x: 0, y: PHYSICS.gravity, z: 0 });
    this.world.timestep = PHYSICS.step;
  }
  static async create() { await initRapier(); return new PhysicsManager(); }

  step() { this.world.step(); }

  /** Distance a small sphere can travel before touching the world; used by the third-person camera. */
  sweep(origin: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, max: number, exclude?: RAPIER.Collider) {
    const hit = this.world.castShape(origin, { x: 0, y: 0, z: 0, w: 1 }, dir, this.ball, 0, max, true, undefined, undefined, exclude);
    return hit ? hit.time_of_impact : max;
  }
  /** Distance along a thin ray to the first solid thing. */
  reach(origin: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, max: number, exclude?: RAPIER.Collider) {
    return this.world.castRay(new RAPIER.Ray(origin, dir), max, true, undefined, undefined, exclude)?.timeOfImpact ?? max;
  }
  dispose() { this.world.free(); }
}
