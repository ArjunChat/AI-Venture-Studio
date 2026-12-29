import * as THREE from 'three';
import { NPCS, type NPCDef } from '../../data/world/npcs';
import { dampAngle } from '../../utils/math';
import { CharacterController } from '../characters/CharacterController';
import { getCharacter } from '../characters/CharacterData';
import type { NarrativeManager } from '../narrative/NarrativeManager';

interface NPC { def: NPCDef; body: CharacterController; yaw: number }

/** Spawns, animates and turns the people of the valley. Behaviour beyond idling and talking arrives in Stage 3. */
export class NPCManager {
  readonly group = new THREE.Group();
  private npcs: NPC[] = [];
  async spawn(narrative: NarrativeManager, heightAt: (x: number, z: number) => number) {
    this.npcs = await Promise.all(NPCS.map(async (def) => {
      const c = def.role ? getCharacter(narrative[def.role]) : null, body = await CharacterController.load(c?.model ?? def.model!, c?.gender ?? def.gender!);
      body.root.position.set(def.x, heightAt(def.x, def.z), def.z); body.root.rotation.y = def.yaw; this.group.add(body.root);
      return { def, body, yaw: def.yaw };
    }));
  }
  update(dt: number, player: THREE.Vector3, talkingTo: string | null, speaking: boolean) {
    for (const n of this.npcs) {
      const dx = player.x - n.def.x, dz = player.z - n.def.z, d = Math.hypot(dx, dz);
      n.body.root.visible = d < 170; if (d > 90) continue;
      const talk = n.def.id === talkingTo;
      n.yaw = dampAngle(n.yaw, talk || d < 2.6 ? Math.atan2(-dx, -dz) : n.def.yaw, 4, dt); n.body.root.rotation.y = n.yaw;
      n.body.play({ [talk ? (speaking ? 'talk' : 'listen') : n.def.idle]: 1 }, dt, 5);
    }
  }
  dispose() { this.npcs.forEach((n) => n.body.dispose()); this.npcs = []; this.group.removeFromParent(); }
}
