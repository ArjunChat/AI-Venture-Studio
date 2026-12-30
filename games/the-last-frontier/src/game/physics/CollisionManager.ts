import RAPIER from '@dimforge/rapier3d-compat';
import type { SurfaceKind } from '../combat/events';
import { surfaceOf } from '../combat/surfaces';
import type { ColliderDef } from '../world/StructureBuilder';
import { coverMesh, terrainMesh, type TerrainData } from '../world/terrainData';
import type { PhysicsManager } from './PhysicsManager';

/** Turns world layout data into static colliders. */
export class CollisionManager {
  /** What each collider is made of, for impacts and sound. */ readonly surfaces = new Map<number, SurfaceKind>();
  /** Colliders of things that come and go. */ readonly parked = new Map<string, RAPIER.Collider[]>();
  constructor(private physics: PhysicsManager) {}

  addTerrain(t: TerrainData) {
    const { positions, indices } = terrainMesh(t);
    const ground = this.physics.world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(1)); this.surfaces.set(ground.handle, 'earth');
    if (t.cover.length) { const c = coverMesh(t), hill = this.physics.world.createCollider(RAPIER.ColliderDesc.trimesh(c.positions, c.indices).setFriction(1)); this.surfaces.set(hill.handle, 'earth'); }
  }
  addStatic(defs: ColliderDef[]) {
    for (const c of defs) {
      const s = this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(...c.half).setTranslation(...c.pos).setRotation({ x: c.quat[0], y: c.quat[1], z: c.quat[2], w: c.quat[3] })); this.surfaces.set(s.handle, surfaceOf(c)); if (c.of) this.parked.set(c.of, [...(this.parked.get(c.of) ?? []), s]);
    }
  }
  addBounds(limit: number) {
    const L = limit, wall = (x: number, z: number, hx: number, hz: number) =>
      this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 400, hz).setTranslation(x, 100, z));
    wall(L + 2, 0, 2, L + 4); wall(-L - 2, 0, 2, L + 4); wall(0, L + 2, L + 4, 2); wall(0, -L - 2, L + 4, 2);
  }
  addCharacter(x: number, y: number, z: number) {
    return this.physics.world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.32).setTranslation(x, y + 0.9, z));
  }
}
