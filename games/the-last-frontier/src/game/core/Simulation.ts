import RAPIER from '@dimforge/rapier3d-compat';
import type { DialogueChoice, DialogueLine } from '../../data/dialogue/mission01';
import { FIRST_MISSION, missionById } from '../../data/campaign/missions';
import { SQUAD } from '../../data/combat/squad';
import type { DifficultyId } from '../../data/combat/difficulty';
import { SILENT_VALLEY } from '../../data/levels/silentValley';
import type { LocationId, WorldLocation } from '../../data/world/layout';
import { CombatSystem } from '../combat/CombatSystem';
import type { Body } from '../combat/Ballistics';
import { CampaignState } from '../campaign/CampaignState';
import { settled } from '../campaign/progress';
import { displayName, getCharacter, type CharacterId } from '../characters/CharacterData';
import { DEFAULT_OUTFITS, sanitizeOutfit, type Customization } from '../characters/Customization';
import { Doors } from '../interaction/Doors';
import { InteractionManager, type InteractTarget } from '../interaction/InteractionManager';
import { MissionManager } from '../missions/MissionManager';
import { EncounterDirector } from '../missions/EncounterDirector';
import { weaponsSafe, type MissionPackage } from '../missions/MissionPackage';
import type { MissionDef, ObjectiveDef, OptionalDef, OptionalState } from '../missions/types';
import { NarrativeManager } from '../narrative/NarrativeManager';
import { gather, NPCMotion } from '../npcs/Patrol';
import { CollisionManager } from '../physics/CollisionManager';
import { PhysicsManager } from '../physics/PhysicsManager';
import { PlayerController } from '../player/PlayerController';
import type { MoveIntent } from '../player/PlayerState';
import { SAVE_VERSION, type SaveGame } from '../save/SaveManager';
import { SceneDirector } from '../scenes/SceneDirector';
import { StoryDirector } from '../story/StoryDirector';
import { levelOf } from '../world/Level';

export interface SimulationEvents {
  onObjectiveComplete?(done: ObjectiveDef, next: ObjectiveDef | null): void;
  onMissionComplete?(m: MissionDef): void;
  onOptional?(o: OptionalDef, state: OptionalState): void;
  onLocation?(l: WorldLocation | null): void;
  onDiscover?(l: WorldLocation): void;
}

/** Buildings and walkable ground of a level, or of the Silent Valley. */
export const getLayout = (def = SILENT_VALLEY) => levelOf(def).layout;
export const getNav = (def = SILENT_VALLEY) => levelOf(def).nav;

/** Complete game rules with no rendering, audio or DOM. GameEngine presents it; tests play it directly. */
export class Simulation {
  readonly level; readonly terrain; readonly layout;
  readonly player: PlayerController;
  readonly mission: MissionManager;
  readonly narrative: NarrativeManager;
  readonly interaction = new InteractionManager();
  readonly doors: Doors; readonly combat: CombatSystem; readonly encounter: EncounterDirector; readonly story: StoryDirector; readonly scene: SceneDirector;
  /** The player is in a conversation or reading something. */ private engaged = false;
  /** What lasts beyond this mission. */ readonly campaign: CampaignState;
  /** Where everyone in the valley is right now. */
  readonly people = new Map<string, NPCMotion>();
  location: WorldLocation | null = null;
  playSeconds = 0;
  /** Played again on the side. It is written into every save, and nothing marked with it can reach the campaign. */ replay = false;
  outfit: Customization;
  private readonly doorways: { x: number; z: number }[]; private social = 0;
  private readonly bodies = new Set<number>();
  private lastZone: LocationId | null = null;

  private constructor(readonly physics: PhysicsManager, readonly pkg: MissionPackage, readonly characterId: CharacterId, private events: SimulationEvents, difficulty: DifficultyId) {
    this.level = levelOf(pkg.level); this.terrain = this.level.terrain; this.layout = this.level.layout;
    this.outfit = { ...DEFAULT_OUTFITS[characterId] };
    const c = new CollisionManager(physics);
    c.addTerrain(this.terrain); c.addStatic(this.layout.colliders); c.addBounds(this.level.def.world.limit); this.doors = new Doors(this.layout.builder.doors, physics, c.surfaces); for (const d of this.doors.list) this.interaction.add(d.target);
    this.doorways = this.layout.builder.doors.map((d) => ({ x: d.x, z: d.z })); this.narrative = new NarrativeManager(characterId, pkg.script);
    this.campaign = new CampaignState(pkg.def.id); this.mission = new MissionManager(pkg.def, { onObjectiveComplete: (a, b) => this.events.onObjectiveComplete?.(a, b), onMissionComplete: (m) => { this.campaign.finish(m.id, this.playSeconds); this.events.onMissionComplete?.(m); }, onOptional: (o, st) => this.events.onOptional?.(o, st) });
    physics.step(); for (const n of pkg.cast) {
      const y = n.seat === undefined ? this.floorAt(n.x, n.z) : this.terrain.heightAt(n.x, n.z) + n.seat, collider = c.addCharacter(n.x, y, n.z), target: InteractTarget = { id: n.id, kind: 'npc', label: n.role ? displayName(getCharacter(this.narrative[n.role])) : n.label, verb: 'Speak with', x: n.x, y, z: n.z, height: n.seat === undefined ? 1.55 : 0.62 };
      this.interaction.add(target); this.bodies.add(collider.handle); this.people.set(n.id, new NPCMotion(n, pkg.routines[n.id], target, collider, this.level.nav, this.surfaceAt));
    }
    for (const o of pkg.objects) this.interaction.add({ ...o, kind: o.action ? 'action' : 'object', y: this.terrain.heightAt(o.x, o.z), height: o.y });
    physics.step();
    this.player = new PlayerController(physics, this.terrain);
    const { spawn } = this.level.def; this.player.teleport(spawn.x, spawn.z); this.player.yaw = this.player.bodyYaw = spawn.yaw;
    const civilians: Body[] = [...this.people.values()].map((n) => ({ id: n.def.id, side: 'civilian', get eye() { return n.low ? 1.06 : 1.66; }, get standing() { return !n.following; }, pos: n }));
    this.combat = new CombatSystem({ world: physics.world, surfaces: c.surfaces, player: this.player, nav: this.level.nav, terrain: this.terrain, surfaceAt: this.surfaceAt, difficulty, trait: SQUAD[characterId].trait, civilians: () => civilians, safe: (x, z) => weaponsSafe(pkg, x, z), doorways: this.doorways, handle: (t, by) => this.encounter.delegated(t, by) });
    this.encounter = new EncounterDirector({ pkg, combat: this.combat, mission: this.mission, narrative: this.narrative, people: this.people, interaction: this.interaction, player: this.player, groundAt: this.terrain.heightAt, story: () => this.story });
    this.story = new StoryDirector({ pkg, mission: this.mission, narrative: this.narrative, combat: this.combat, encounter: this.encounter, people: this.people, player: this.player, now: () => this.playSeconds, canSee: this.canSee }); this.encounter.onErrand = (t) => this.story.inspected(t);
    this.scene = new SceneDirector(pkg.scenes ?? [], { story: this.story, combat: this.combat, people: this.people, player: this.player, now: () => this.playSeconds, busy: () => this.engaged, canSee: this.canSee });
  }
  static async create(characterId: CharacterId, events: SimulationEvents = {}, save?: SaveGame, outfit?: Customization, difficulty: DifficultyId = 'regular', mission?: MissionPackage, replay = save?.replay ?? false) {
    const pkg = mission ?? (save ? missionById(save.mission.missionId) : FIRST_MISSION); if (!pkg) throw new Error(`Unknown mission ${save!.mission.missionId}`);
    const s = new Simulation(await PhysicsManager.create(), pkg, characterId, events, difficulty);
    s.replay = replay; if (outfit) s.outfit = sanitizeOutfit(characterId, outfit);
    if (save) s.restore(save);
    return s;
  }

  /** Objects that can be taken or lose their use. */ private get leaving() { return (this.passing ??= this.pkg.objects.filter((o) => o.gone)); } private passing?: MissionPackage['objects'];
  fixedUpdate(intent: MoveIntent, dt: number) {
    this.playSeconds += dt; this.combat.events.length = 0; this.combat.dark = this.pkg.def.objectives[0].hour === undefined ? 0 : 1 - this.mission.hour;
    const goal = this.mission.current?.goal, { x, z } = this.player.pos;
    const move = this.combat.control(intent, dt), near: { x: number; z: number; radius: number }[] = [];
    const briefed = this.combat.squad.active, all = [...this.people.values()]; if ((this.social -= dt) < 0) { this.social = 0.5; gather(all); }
    for (const p of all) { if (!p.following) near.push({ x: p.x, z: p.z, radius: 0.55 }); p.update(dt, { player: this.player.pos, needed: (goal?.type === 'talk' && goal.npc === p.def.id) || this.story.expects(p.def.id, Math.hypot(p.x - x, p.z - z)), briefed, story: this.story, doorways: this.doorways, others: all.filter((o) => o !== p && !o.following && Math.abs(o.x - p.x) < 2 && Math.abs(o.z - p.z) < 2).map((o) => ({ x: o.x, z: o.z, radius: 0.5 })), aimedAt: this.story.threatened === p.def.id }); }
    this.player.update(move, dt); this.physics.step(); this.combat.update(dt, near);
    this.doors.update(dt, this.player.pos, [...[...this.people.values()].filter((p) => !p.following), ...this.combat.squad.members.map((m) => ({ x: m.pos.x, z: m.pos.z, speed: m.speed }))]);
    this.trackLocation();
    const p = this.player; this.encounter.update(dt); this.scene.update(dt); this.story.update(dt, this.location?.id ?? null); for (const o of this.leaving) this.interaction.get(o.id)!.disabled = o.gone!(this.story); this.interaction.update({ x: p.pos.x, y: p.pos.y, z: p.pos.z, eye: p.eye, yaw: p.yaw, pitch: p.pitch }, this.inSight);
  }
  /** Nothing solid between the player's eye and a thing within reach. The thing itself, and what it stands on, do not count. */
  private readonly inSight = (t: InteractTarget) => {
    const p = this.player, o = { x: p.pos.x, y: p.pos.y + p.eye, z: p.pos.z }, d = { x: t.x - o.x, y: t.y + (t.height ?? 1) - o.y, z: t.z - o.z }, far = Math.hypot(d.x, d.y, d.z), free = far - (t.kind === 'door' ? 0.25 : 0.9); if (free <= 0) return true;
    const own = this.doors.get(t.id)?.collider.handle; return !this.physics.world.castRay(new RAPIER.Ray(o, { x: d.x / far, y: d.y / far, z: d.z / far }), free, true, undefined, undefined, p.collider, undefined, (c) => !this.bodies.has(c.handle) && c.handle !== own);
  };
  private readonly canSee = (id: string) => { const t = this.interaction.get(id); return !!t && this.inSight(t); };
  /** Pushes or pulls a door. */
  useDoor(target: InteractTarget) { const open = this.doors.get(target.id)?.toggle(this.player.pos) ?? null; if (open !== null) this.combat.noise({ at: { x: target.x, y: target.y, z: target.z }, radius: 13, kind: 'door', by: 'player' }); return open; }
  /** Saving in the middle of a fight, or after losing one, would trap the player there. */
  get canSave() { return !this.combat.contact && !this.player.down; }
  /** Height of the floor or ground when nothing is known yet, for placing people. */
  private floorAt(x: number, z: number) { const y = this.terrain.heightAt(x, z); return this.surfaceAt(x, z, y); }
  /** Height of the walkable surface under a point, close to a known height. Ignores people and door leaves. */
  readonly surfaceAt = (x: number, z: number, near: number) => {
    const hit = this.physics.world.castRay(new RAPIER.Ray({ x, y: near + 0.5, z }, { x: 0, y: -1, z: 0 }), 1.05, true, undefined, undefined, this.player?.collider, undefined, (c) => !this.bodies.has(c.handle) && !this.doors.owns(c.handle));
    return hit ? near + 0.5 - hit.timeOfImpact : near;
  };
  private trackLocation() {
    const { x, z } = this.player.pos, loc = this.level.locationAt(x, z);
    if (loc?.id !== this.lastZone) { this.lastZone = loc?.id ?? null; this.location = loc; this.events.onLocation?.(loc); }
    if (!loc) return;
    if (loc.discoverable && !this.mission.discovered.has(loc.id)) { this.events.onDiscover?.(loc); this.mission.handle({ type: 'discover', location: loc.id }); }
    const g = this.mission.current?.goal;
    if (g?.type === 'enter' && g.location === loc.id) this.mission.handle({ type: 'enter', location: loc.id });
  }

  /** Begins the conversation or inspection under the crosshair. Mission credit is given when it ends. */
  /** What somebody is really called. */ nameOf(npc: string) { const who = this.story.who(npc); return who ? this.story.name(who) : npc; }
  beginInteraction(): { target: InteractTarget; lines: DialogueLine[] } | null {
    const target = this.interaction.current;
    if (!target || target.kind === 'door' || target.id.startsWith('revive_') || this.combat.contact) return null;
    const lines = (target.kind === 'npc' ? this.story.converse(target.id) : null) ?? this.story.notice(target.id, this.narrative.script(target.id, this.mission.current?.id ?? null, this.story));
    if (!lines.length) return null; this.engaged = true; this.scene.end(); return { target, lines };
  }
  /** Every line that is actually spoken or read passes here, and every answer the player gives, so the valley remembers it. */
  hear(line: DialogueLine, target: InteractTarget) { this.story.hear(line, target.kind === 'npc' ? target.id : null); }
  choose(choice: DialogueChoice, target: InteractTarget) { if (choice.flag) this.narrative.flags.add(choice.flag); this.story.choose(choice, target.kind === 'npc' ? target.id : null); }
  endInteraction(target: InteractTarget) {
    this.engaged = false;
    if (target.kind === 'npc') this.story.met(target.id); else this.story.inspected(target.id);
    if (target.kind === 'npc' ? this.combat.squad.get(target.id) : false) return;
    this.mission.handle(target.kind === 'npc' ? { type: 'talk', npc: target.id } : { type: 'inspect', object: target.id });
  }

  serialize(): SaveGame {
    const p = this.player, world = this.story.serialize();
    return {
      version: SAVE_VERSION, savedAt: Date.now(), playSeconds: this.playSeconds, characterId: this.characterId, customization: { ...this.outfit },
      player: { x: p.pos.x, y: p.pos.y, z: p.pos.z, yaw: p.yaw, pitch: p.pitch, health: p.health, stamina: p.move.stamina },
      mission: this.mission.serialize(), discovered: [...this.mission.discovered], flags: [...this.narrative.flags], doors: this.doors.serialize(), combat: this.encounter.serialize(), world, campaign: settled(this.campaign.serialize(), world, this.pkg), ...(this.replay ? { replay: true as const } : {}),
    };
  }
  private restore(s: SaveGame) {
    this.outfit = sanitizeOutfit(this.characterId, s.customization);
    const p = this.player;
    p.teleport(s.player.x, s.player.z, Math.max(s.player.y, this.terrain.heightAt(s.player.x, s.player.z)) + 0.03);
    p.yaw = p.bodyYaw = s.player.yaw; p.pitch = s.player.pitch; p.health = s.player.health; p.move.stamina = s.player.stamina;
    this.mission.restore(s.mission, s.discovered); s.flags.forEach((f) => this.narrative.flags.add(f)); this.playSeconds = s.playSeconds; this.encounter.restore(s.combat); this.doors.restore(s.doors, p.pos); this.story.restore(s.world); this.campaign.restore(s.campaign);
  }
  dispose() { this.physics.dispose(); }
}

/** A finished save with everything that follows from finishing it written down, whatever version it comes from. Saves from before Stage 4 have no story of their own yet; loading them works it out. */
export async function finishedSave(save: SaveGame): Promise<SaveGame> { const s = await Simulation.create(save.characterId, {}, save); s.story.update(1, null); const g = { ...s.serialize(), savedAt: save.savedAt }; s.dispose(); return g; }
