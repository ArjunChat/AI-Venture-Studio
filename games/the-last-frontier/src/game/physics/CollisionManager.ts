import RAPIER from '@dimforge/rapier3d-compat';
import { WORLD } from '../../data/world/layout';
import type { ColliderDef } from '../world/StructureBuilder';
import { terrainMesh, type TerrainData } from '../world/terrainData';
import type { PhysicsManager } from './PhysicsManager';

/** Turns world layout data into static colliders. */
export class CollisionManager {
  constructor(private physics: PhysicsManager) {}

  addTerrain(t: TerrainData) {
    const { positions, indices } = terrainMesh(t);
    this.physics.world.createCollider(RAPIER.ColliderDesc.trimesh(positions, indices, RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES).setFriction(1));
  }
  addStatic(defs: ColliderDef[]) {
    for (const c of defs) {
      this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(...c.half).setTranslation(...c.pos).setRotation({ x: c.quat[0], y: c.quat[1], z: c.quat[2], w: c.quat[3] }));
    }
  }
  addBounds() {
    const L = WORLD.limit, wall = (x: number, z: number, hx: number, hz: number) =>
      this.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, 400, hz).setTranslation(x, 100, z));
    wall(L + 2, 0, 2, L + 4); wall(-L - 2, 0, 2, L + 4); wall(0, L + 2, L + 4, 2); wall(0, -L - 2, L + 4, 2);
  }
  addCharacter(x: number, y: number, z: number) {
    return this.physics.world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.32).setTranslation(x, y + 0.9, z));
  }
}
