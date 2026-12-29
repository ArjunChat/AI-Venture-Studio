import * as THREE from 'three';
import { HABITS, NPCS, type NPCDef } from '../../data/world/npcs';
import { dampAngle, wrapAngle } from '../../utils/math';
import type { GroundFn } from '../characters/AnimationController';
import { CharacterController } from '../characters/CharacterController';
import { getCharacter, type CharacterId } from '../characters/CharacterData';
import { DEFAULT_OUTFITS, NPC_OUTFITS, type Customization } from '../characters/Customization';
import type { ClipName } from '../characters/motion';
import type { NarrativeManager } from '../narrative/NarrativeManager';
import type { SquadMember } from '../squad/Squad';
import type { NPCMotion } from './Patrol';

interface NPC { def: NPCDef; body: CharacterController; habits: ClipName[]; yaw: number; habitIn: number; glance: number }
/** How close the player has to be to be looked at, and to be turned towards. */
const NOTICE = 7.5, GREET = 2.8;

/** Presents the people of the valley: what they do while waiting, who they look at and how they turn. Where they walk is decided by the Simulation. */
export class NPCManager {
  readonly group = new THREE.Group();
  private npcs: NPC[] = []; private readonly eye = new THREE.Vector3();
  async spawn(narrative: NarrativeManager, ground: GroundFn, wardrobe: Partial<Record<CharacterId, Customization>>, detail: 'low' | 'full') {
    this.npcs = await Promise.all(NPCS.map(async (def) => {
      const id = def.role ? narrative[def.role] : null, c = id ? getCharacter(id) : null, model = c?.model ?? def.model!, outfit = id ? wardrobe[id] ?? DEFAULT_OUTFITS[id] : NPC_OUTFITS[model];
      const body = await CharacterController.load(model, c?.gender ?? def.gender!, outfit, { detail, emotes: true });
      body.ground = ground; this.group.add(body.root);
      return { def, body, habits: HABITS[(id ?? model) as keyof typeof HABITS], yaw: def.yaw, habitIn: 4 + Math.random() * 8, glance: 0 };
    }));
  }
  get(id: string) { return this.npcs.find((n) => n.def.id === id)?.body ?? null; }

  update(dt: number, people: ReadonlyMap<string, NPCMotion>, player: THREE.Vector3, playerEye: number, camera: THREE.Vector3, talkingTo: string | null, lodBias: number, squad: (id: string) => SquadMember | undefined = () => undefined) {
    for (const n of this.npcs) {
      const m = people.get(n.def.id)!, dx = player.x - m.x, dz = player.z - m.z, d = Math.hypot(dx, dz), lens = Math.hypot(camera.x - m.x, camera.y - m.y - 1.2, camera.z - m.z), root = n.body.root;
      root.visible = lens < 170; if (lens > 110 || dt <= 0) continue;
      root.position.set(m.x, m.y, m.z); n.body.setDistance(lens, lodBias);
      const member = squad(n.def.id); if (member) { this.companion(n, member, dt, player, playerEye, n.def.id === talkingTo); continue; }
      const talk = n.def.id === talkingTo, face = Math.atan2(-dx, -dz), before = n.yaw, still = m.speed < 0.1;
      n.yaw = dampAngle(n.yaw, still && (talk || d < GREET) ? face : m.yaw, still ? 3.4 : 9, dt); root.rotation.y = n.yaw;
      // people keep their eyes on a visitor, looking away now and then
      n.glance = (n.glance + dt) % 9; if (talk || (d < NOTICE && n.glance < 6.4)) n.body.lookAt(this.eye.set(player.x, player.y + playerEye, player.z), talk ? 1 : 0.85); else n.body.lookAt(null);
      if (!talk) {
        n.body.face.set(d < NOTICE ? 'focused' : 'neutral', 0.4); n.body.face.speak({}); n.body.stand('idle');
        if (still && (n.habitIn -= dt) < 0 && d > GREET) { n.habitIn = 9 + Math.random() * 11; n.body.animation.gesture(n.habits[Math.floor(Math.random() * n.habits.length)]); }
      }
      n.body.update({ state: 'idle', speed: m.speed, turnRate: wrapAngle(n.yaw - before) / dt }, dt);
    }
  }
  /** Somebody walking with the player: the squad decides where they go and what they watch. */
  private companion(n: NPC, m: SquadMember, dt: number, player: THREE.Vector3, playerEye: number, talk: boolean) {
    const { body } = n, dx = player.x - m.pos.x, dz = player.z - m.pos.z, d = Math.hypot(dx, dz), before = n.yaw, still = m.speed < 0.15; body.down = m.down; body.fallTo = m.id === 'squad' ? 1 : -1;
    n.yaw = dampAngle(n.yaw, still && !m.gaze && (talk || (d < 1.8 && m.order === 'follow')) ? Math.atan2(-dx, -dz) : m.yaw, still ? 4 : 11, dt); body.root.rotation.y = n.yaw;
    if (m.down) body.lookAt(null); else if (m.gaze) body.lookAt(this.eye.set(m.gaze.x, m.gaze.y, m.gaze.z)); else if (talk || (still && d < 4 && (n.glance = (n.glance + dt) % 9) < 4)) body.lookAt(this.eye.set(player.x, player.y + playerEye, player.z), talk ? 1 : 0.7); else body.lookAt(null);
    if (!talk) { body.face.set('focused', m.gaze ? 0.7 : 0.35); body.face.speak({}); body.stand('idle'); }
    body.update({ state: m.crouched ? 'crouch' : 'idle', speed: m.speed, heading: m.speed > 0.3 ? wrapAngle(Math.atan2(-m.walk.vx, -m.walk.vz) - n.yaw) : 0, turnRate: wrapAngle(n.yaw - before) / dt }, dt);
  }
  dispose() { this.npcs.forEach((n) => n.body.dispose()); this.npcs = []; this.group.removeFromParent(); }
}
