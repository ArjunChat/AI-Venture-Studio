import RAPIER from '@dimforge/rapier3d-compat';
import type { DialogueLine } from '../../data/dialogue/mission01';
import { MISSION_01 } from '../../data/missions/mission01';
import { INTERACTABLES } from '../../data/world/interactables';
import { locationAt, SPAWN, type LocationId, type WorldLocation } from '../../data/world/layout';
import { NPCS } from '../../data/world/npcs';
import { displayName, getCharacter, type CharacterId } from '../characters/CharacterData';
import { DEFAULT_OUTFITS, sanitizeOutfit, type Customization } from '../characters/Customization';
import { InteractionManager, type InteractTarget } from '../interaction/InteractionManager';
import { MissionManager } from '../missions/MissionManager';
import type { MissionDef, ObjectiveDef } from '../missions/types';
import { NarrativeManager } from '../narrative/NarrativeManager';
import { NPCMotion } from '../npcs/Patrol';
import { CollisionManager } from '../physics/CollisionManager';
import { PhysicsManager } from '../physics/PhysicsManager';
import { PlayerController } from '../player/PlayerController';
import type { CameraMode, MoveIntent } from '../player/PlayerState';
import { SAVE_VERSION, type SaveGame } from '../save/SaveManager';
import { buildWorldLayout, type WorldLayout } from '../world/structures';
import { getTerrain, type TerrainData } from '../world/terrainData';

export interface SimulationEvents {
  onObjectiveComplete?(done: ObjectiveDef, next: ObjectiveDef | null): void;
  onMissionComplete?(m: MissionDef): void;
  onLocation?(l: WorldLocation | null): void;
  onDiscover?(l: WorldLocation): void;
}

let layoutCache: WorldLayout | null = null;
export const getLayout = () => (layoutCache ??= buildWorldLayout(getTerrain()));

/** Complete game rules with no rendering, audio or DOM. GameEngine presents it; tests play it directly. */
export class Simulation {
  readonly terrain: TerrainData = getTerrain();
  readonly layout = getLayout();
  readonly player: PlayerController;
  readonly mission: MissionManager;
  readonly narrative: NarrativeManager;
  readonly interaction = new InteractionManager();
  /** Where everyone in the valley is right now. */
  readonly people = new Map<string, NPCMotion>();
  location: WorldLocation | null = null;
  playSeconds = 0;
  outfit: Customization;
  private readonly bodies = new Set<number>();
  private lastZone: LocationId | null = null;

  private constructor(readonly physics: PhysicsManager, readonly characterId: CharacterId, private events: SimulationEvents) {
    this.outfit = { ...DEFAULT_OUTFITS[characterId] };
    const c = new CollisionManager(physics);
    c.addTerrain(this.terrain); c.addStatic(this.layout.colliders); c.addBounds();
    this.narrative = new NarrativeManager(characterId);
    this.mission = new MissionManager(MISSION_01, { onObjectiveComplete: (a, b) => this.events.onObjectiveComplete?.(a, b), onMissionComplete: (m) => this.events.onMissionComplete?.(m) });
    for (const n of NPCS) {
      const y = this.terrain.heightAt(n.x, n.z), collider = c.addCharacter(n.x, y, n.z), target: InteractTarget = { id: n.id, kind: 'npc', label: n.role ? displayName(getCharacter(this.narrative[n.role])) : n.label, verb: 'Speak with', x: n.x, y, z: n.z };
      this.interaction.add(target); this.bodies.add(collider.handle); this.people.set(n.id, new NPCMotion(n, target, collider, this.terrain.heightAt));
    }
    for (const o of INTERACTABLES) this.interaction.add({ ...o, kind: 'object', y: this.terrain.heightAt(o.x, o.z) });
    physics.step();
    this.player = new PlayerController(physics, this.terrain);
    this.player.teleport(SPAWN.x, SPAWN.z); this.player.yaw = this.player.bodyYaw = SPAWN.yaw;
  }
  static async create(characterId: CharacterId, events: SimulationEvents = {}, save?: SaveGame, outfit?: Customization) {
    const s = new Simulation(await PhysicsManager.create(), characterId, events);
    if (outfit) s.outfit = sanitizeOutfit(characterId, outfit);
    if (save) s.restore(save);
    return s;
  }

  fixedUpdate(intent: MoveIntent, dt: number) {
    this.playSeconds += dt;
    const goal = this.mission.current?.goal, { x, z } = this.player.pos;
    for (const p of this.people.values()) p.update(dt, x, z, goal?.type === 'talk' && goal.npc === p.def.id);
    this.player.update(intent, dt); this.physics.step();
    this.trackLocation();
    this.interaction.update(this.player.pos, this.player.yaw);
  }
  /** Height of the walkable surface under a point, close to a known height. Ignores people. */
  readonly surfaceAt = (x: number, z: number, near: number) => {
    const hit = this.physics.world.castRay(new RAPIER.Ray({ x, y: near + 0.5, z }, { x: 0, y: -1, z: 0 }), 1.05, true, undefined, undefined, this.player.collider, undefined, (c) => !this.bodies.has(c.handle));
    return hit ? near + 0.5 - hit.timeOfImpact : near;
  };
  private trackLocation() {
    const { x, z } = this.player.pos, loc = locationAt(x, z);
    if (loc?.id !== this.lastZone) { this.lastZone = loc?.id ?? null; this.location = loc; this.events.onLocation?.(loc); }
    if (!loc) return;
    if (loc.discoverable && !this.mission.discovered.has(loc.id)) { this.events.onDiscover?.(loc); this.mission.handle({ type: 'discover', location: loc.id }); }
    const g = this.mission.current?.goal;
    if (g?.type === 'enter' && g.location === loc.id) this.mission.handle({ type: 'enter', location: loc.id });
  }

  /** Begins the conversation or inspection under the crosshair. Mission credit is given when it ends. */
  beginInteraction(): { target: InteractTarget; lines: DialogueLine[] } | null {
    const target = this.interaction.current;
    if (!target) return null;
    const lines = this.narrative.script(target.id, this.mission.current?.id ?? null);
    return lines.length ? { target, lines } : null;
  }
  endInteraction(target: InteractTarget) {
    this.mission.handle(target.kind === 'npc' ? { type: 'talk', npc: target.id } : { type: 'inspect', object: target.id });
  }

  serialize(cameraMode: CameraMode): SaveGame {
    const p = this.player;
    return {
      version: SAVE_VERSION, savedAt: Date.now(), playSeconds: this.playSeconds, characterId: this.characterId, customization: { ...this.outfit },
      player: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, health: p.health, stamina: p.move.stamina, cameraMode },
      mission: this.mission.serialize(), discovered: [...this.mission.discovered], flags: [...this.narrative.flags],
    };
  }
  private restore(s: SaveGame) {
    this.outfit = sanitizeOutfit(this.characterId, s.customization);
    const p = this.player;
    p.teleport(s.player.x, s.player.z, Math.max(s.player.y, this.terrain.heightAt(s.player.x, s.player.z)) + 0.03);
    p.yaw = p.bodyYaw = s.player.yaw; p.pitch = s.player.pitch; p.health = s.player.health; p.move.stamina = s.player.stamina;
    this.mission.restore(s.mission, s.discovered); s.flags.forEach((f) => this.narrative.flags.add(f)); this.playSeconds = s.playSeconds;
  }
  dispose() { this.physics.dispose(); }
}
