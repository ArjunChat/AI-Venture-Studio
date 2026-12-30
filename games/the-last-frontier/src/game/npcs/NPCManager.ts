import * as THREE from 'three';
import { HABITS, type NPCDef } from '../../data/world/npcs';
import { dampAngle, wrapAngle } from '../../utils/math';
import type { Expression } from '../characters/FaceController';
import type { GroundFn } from '../characters/AnimationController';
import { CharacterController } from '../characters/CharacterController';
import { getCharacter, type CharacterId } from '../characters/CharacterData';
import { wrapFace } from '../combat/view/disguise';
import { DEFAULT_OUTFITS, NPC_OUTFITS, type Customization } from '../characters/Customization';
import type { ClipName } from '../characters/motion';
import type { NarrativeManager } from '../narrative/NarrativeManager';
import type { SquadMember } from '../squad/Squad';
import type { NPCMotion } from './Patrol';

/** How somebody feels, for the face. Comes from what they remember. */
export type MoodOf = (id: string) => { mood: Expression; strength: number } | null;
interface NPC { unwrap?(): void; chat: number; def: NPCDef; body: CharacterController; habits: ClipName[]; yaw: number; habitIn: number; glance: number }
/** How close the player has to be to be looked at, and to be turned towards. */
const NOTICE = 7.5, GREET = 2.8;

/** Presents the people of the valley: what they do while waiting, who they look at and how they turn. Where they walk is decided by the Simulation. */
export class NPCManager {
  readonly group = new THREE.Group();
  private npcs: NPC[] = []; private readonly eye = new THREE.Vector3();
  async spawn(cast: readonly NPCDef[], narrative: NarrativeManager, ground: GroundFn, wardrobe: Partial<Record<CharacterId, Customization>>, detail: 'low' | 'full') {
    this.npcs = await Promise.all(cast.map(async (def) => {
      const id = def.role ? narrative[def.role] : null, c = id ? getCharacter(id) : null, model = c?.model ?? def.model!, outfit = id ? wardrobe[id] ?? DEFAULT_OUTFITS[id] : { ...NPC_OUTFITS[model], ...def.outfit };
      const body = await CharacterController.load(model, c?.gender ?? def.gender!, outfit, { detail, emotes: true }); const unwrap = def.wrap === undefined ? undefined : wrapFace(body.model, def.wrap);
      body.ground = ground; body.seated = def.seat !== undefined; this.group.add(body.root);
      return { unwrap, chat: Math.random() * 6, def, body, habits: HABITS[(id ?? model) as keyof typeof HABITS], yaw: def.yaw, habitIn: 4 + Math.random() * 8, glance: 0 };
    }));
  }
  get(id: string) { return this.npcs.find((n) => n.def.id === id)?.body ?? null; }

  update(dt: number, people: ReadonlyMap<string, NPCMotion>, player: THREE.Vector3, camera: THREE.Vector3, talkingTo: string | null, lodBias: number, squad: (id: string) => SquadMember | undefined = () => undefined, moodOf: MoodOf = () => null) {
    for (const n of this.npcs) {
      const m = people.get(n.def.id)!, dx = player.x - m.x, dz = player.z - m.z, d = Math.hypot(dx, dz), lens = Math.hypot(camera.x - m.x, camera.y - m.y - 1.2, camera.z - m.z), root = n.body.root;
      root.visible = !m.absent && lens < 170; if (m.absent || lens > 110 || dt <= 0) continue; n.body.seated = m.seat !== undefined;
      root.position.set(m.x, m.y, m.z); n.body.setDistance(lens, lodBias);
      const member = squad(n.def.id); if (member) { this.companion(n, member, dt, player, camera, n.def.id === talkingTo, moodOf); continue; }
      const talk = n.def.id === talkingTo, face = Math.atan2(-dx, -dz), before = n.yaw, still = m.speed < 0.1;
      const uneasy = m.mood === 'danger' || m.mood === 'threatened' || m.mood === 'startled', company = !uneasy && !talk && d > GREET ? m.company : null;
      n.yaw = n.body.seated ? m.yaw : dampAngle(n.yaw, still && !uneasy && (talk || d < GREET) ? face : m.yaw, still ? 3.4 : 9, dt); root.rotation.y = n.yaw;
      // people look a visitor in the eye, looking away now and then
      n.glance = (n.glance + dt) % 9; if (company) n.body.lookAt(this.eye.set(company.x, company.y + 1.6, company.z), 0.9); else if (talk || m.mood === 'threatened' || (d < NOTICE && !uneasy && n.glance < 6.4)) n.body.lookAt(camera, talk ? 1 : 0.85); else n.body.lookAt(null);
      if (!talk) {
        const f = moodOf(n.def.id), felt = f && f.strength > 0.18; n.body.face.speak({});
        if (m.mood === 'danger') n.body.face.set('concerned', 0.9); else if (m.mood === 'threatened') n.body.face.set('surprised', 0.8); else if (m.mood === 'startled') n.body.face.set('surprised', 0.5); else if (felt) n.body.face.set(f.mood, 0.35 + f.strength * 0.5); else n.body.face.set(d < NOTICE ? 'focused' : 'neutral', 0.4);
        // two people together take turns: one talks with their hands, the other listens
        n.chat += dt; const mine = company && (Math.floor(n.chat / 6.5) + (n.def.id > company.def.id ? 1 : 0)) % 2 === 0; n.body.stand(m.mood === 'threatened' ? 'listen' : company && still ? (mine ? 'talkRelaxed' : 'listen') : 'idle');
        if (still && !uneasy && !company && !n.body.seated && (n.habitIn -= dt) < 0 && d > GREET) { n.habitIn = 9 + Math.random() * 11; const h = m.settled ? m.station.habits ?? n.habits : n.habits; n.body.animation.gesture(h[Math.floor(Math.random() * h.length)]); }
      }
      n.body.update({ state: m.low ? 'crouch' : 'idle', speed: m.speed, turnRate: wrapAngle(n.yaw - before) / dt }, dt);
    }
  }
  /** Somebody walking with the player: the squad decides where they go and what they watch. */
  private companion(n: NPC, m: SquadMember, dt: number, player: THREE.Vector3, camera: THREE.Vector3, talk: boolean, moodOf: MoodOf) {
    const { body } = n, dx = player.x - m.pos.x, dz = player.z - m.pos.z, d = Math.hypot(dx, dz), before = n.yaw, still = m.speed < 0.15; body.down = m.down; body.fallTo = m.id === 'squad' ? 1 : -1;
    n.yaw = dampAngle(n.yaw, still && !m.gaze && (talk || (d < 1.8 && m.order === 'follow')) ? Math.atan2(-dx, -dz) : m.yaw, still ? 4 : 11, dt); body.root.rotation.y = n.yaw;
    if (m.down) body.lookAt(null); else if (m.gaze) body.lookAt(this.eye.set(m.gaze.x, m.gaze.y, m.gaze.z)); else if (talk || (still && d < 4 && (n.glance = (n.glance + dt) % 9) < 4)) body.lookAt(camera, talk ? 1 : 0.7); else body.lookAt(null);
    if (!talk) { const f = moodOf(m.id); if (f && f.strength > 0.18 && !m.gaze) body.face.set(f.mood, 0.35 + f.strength * 0.5); else body.face.set('focused', m.gaze ? 0.7 : 0.35); body.face.speak({}); body.stand('idle'); }
    body.update({ state: m.crouched ? 'crouch' : 'idle', speed: m.speed, heading: m.speed > 0.3 ? wrapAngle(Math.atan2(-m.walk.vx, -m.walk.vz) - n.yaw) : 0, turnRate: wrapAngle(n.yaw - before) / dt }, dt);
  }
  dispose() { this.npcs.forEach((n) => { n.unwrap?.(); n.body.dispose(); }); this.npcs = []; this.group.removeFromParent(); }
}
