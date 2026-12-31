import type { OrderId } from '../../data/combat/squad';
import type { EnemySave } from '../ai/EnemyForce';
import type { LoadoutSave } from '../combat/Arsenal';
import type { CombatSystem } from '../combat/CombatSystem';
import type { CombatEvent, Vec3 } from '../combat/events';
import type { CharacterId } from '../characters/CharacterData';
import { displayName, getCharacter } from '../characters/CharacterData';
import type { InteractionManager, InteractTarget } from '../interaction/InteractionManager';
import type { NarrativeManager } from '../narrative/NarrativeManager';
import type { NPCMotion } from '../npcs/Patrol';
import type { PlayerController } from '../player/PlayerController';
import { SquadMember, type SquadSave } from '../squad/Squad';
import type { LivingState } from '../story/StoryDirector';
import type { MissionManager } from './MissionManager';
import { squadAfter, type EncounterDef, type MissionPackage, type Outcome } from './MissionPackage';

export interface CombatSave { loadout: LoadoutSave; squad: SquadSave | null; enemies: EnemySave; optional: string[]; plates: string[] }
export interface DirectorDeps { pkg: MissionPackage; combat: CombatSystem; mission: MissionManager; narrative: NarrativeManager; people: ReadonlyMap<string, NPCMotion>; interaction: InteractionManager; player: PlayerController; groundAt(x: number, z: number): number; story(): LivingState }

/** Places a mission's encounters into the general combat system: the range, the squad joining, and each group of opponents with its outcomes. */
export class EncounterDirector {
  /** Told when a companion has looked at something on the player's behalf. */ onErrand: (target: string) => void = () => undefined;
  private readonly hit = new Set<string>(); private readonly revive = new Map<string, InteractTarget>(); private calm = 0; private saidDown: EncounterDef | null = null;
  /** Set for one step when the game should keep a restart point. */ checkpoint = false;
  constructor(private readonly d: DirectorDeps) {
    const { range } = d.pkg; for (const p of range?.plates ?? []) d.combat.plates.push({ id: p.id, x: p.x, y: d.groundAt(p.x, p.z) + range!.height, z: p.z, radius: range!.radius });
    for (const id of ['squad', 'fourth']) { const t: InteractTarget = { id: `revive_${id}`, kind: 'action', label: '', verb: 'Help up', x: 0, y: 0, z: 0, disabled: true, range: 2.4 }; this.revive.set(id, t); d.interaction.add(t); }
  }
  get flags() { return this.d.narrative.flags; }
  private get all() { return this.d.pkg.encounters; }
  private of(enemy: string) { return this.all.find((e) => e.crew.some((c) => c.id === enemy)); }
  /** Whether something happened at an encounter: noticed, seen, fought, talked, power_off. */ was(e: EncounterDef, what: 'noticed' | 'seen' | 'fought' | 'talked' | 'power_off') { return this.flags.has(`${e.id}_${what}`); }
  outcomeOf(e: EncounterDef): Outcome | null { return this.d.mission.optionalState(e.id) !== 'done' ? null : this.was(e, 'fought') ? 'fought' : this.was(e, 'talked') ? 'talked' : this.was(e, 'seen') ? 'seen' : 'unseen'; }
  /** How the first encounter that is over ended. */ get outcome(): Outcome | null { for (const e of this.all) { const o = this.outcomeOf(e); if (o) return o; } return null; }
  get platesHit() { return this.hit.size; }
  private bark(speaker: string, text: string) { this.d.combat.emit({ type: 'bark', speaker, text }); }

  private join(saved?: SquadSave | null) {
    const c = this.d.combat, list: [string, CharacterId][] = [['squad', this.d.narrative.squad], ['fourth', this.d.narrative.fourth]];
    for (const [id, who] of list) {
      const n = this.d.people.get(id), s = saved?.members.find((m) => m.id === id); if (!n || n.apart || c.squad.get(id)) continue; const v = c.health.add(id, 100); if (s) v.health = Math.max(20, s.health * 100);
      const at = s ? { x: s.x, y: this.d.groundAt(s.x, s.z), z: s.z } : { x: n.x, y: n.y, z: n.z }, m = new SquadMember(id, who, displayName(getCharacter(who)), c.squad.world, v, at, n.yaw); c.squad.join(m); n.follow(m); m.walk.speed = 0;
    }
    c.setDifficulty(c.difficulty);
  }
  /** How long the player has been standing next to a companion. Where it is narrow they shift about without end, and can be spoken to all the same. */ private beside = 0;
  /** Runs after everything else in a step, so it sees this step's events. */
  update(dt: number) {
    const { combat: c, mission: m, player: p } = this.d, order = squadAfter(this.d.pkg); this.checkpoint = false;
    if (!c.squad.active && !this.d.pkg.squad.never && (m.index > order || m.finished)) { this.join(); const last = c.squad.members.at(-1); if (last) this.bark(last.name, this.d.pkg.squad.bark); }
    for (const e of this.all) {
      const state = m.optionalState(e.id); if (state === 'hidden') continue; this.place(e); if (state !== 'open') continue;
      if (Math.hypot(p.pos.x - e.x, p.pos.z - e.z) < e.notice && !this.was(e, 'noticed')) { this.flags.add(`${e.id}_noticed`); this.checkpoint = true; const s = c.squad.members.find((x) => !x.down); if (s) this.bark(s.name, e.brief[s.who as CharacterId]); c.emit({ type: 'notice', kind: 'info', title: 'Your choice', text: e.hint }); }
    }
    for (const e of [...c.events]) this.on(e);
    this.calm = c.contact ? 0 : this.calm + dt; if (this.saidDown && this.calm > 5) { const { downed } = this.saidDown; this.saidDown = null; const s = c.squad.members.find((x) => !x.down); if (s) this.bark(s.name, downed); }
    this.beside = p.move.horizontalSpeed < 0.3 && c.squad.members.some((s) => Math.hypot(s.pos.x - p.pos.x, s.pos.z - p.pos.z) < 1.9) ? this.beside + dt : 0;
    for (const s of c.squad.members) { const t = this.revive.get(s.id)!, n = this.d.people.get(s.id)!; t.disabled = !s.down; t.label = s.name; t.x = s.pos.x; t.y = s.pos.y; t.z = s.pos.z; n.target.disabled = s.down || c.contact || (s.speed > 0.3 && this.beside < 1.5) || s.order !== 'follow'; if (s.down && this.calm > 10 && s.waiting > 12) this.raise(s.id); }
  }
  private readonly placed = new Set<string>(); private saved: EnemySave = {};
  /** Puts a group where it belongs, once. */
  private place(e: EncounterDef) { if (this.placed.has(e.id)) return; this.placed.add(e.id); this.d.combat.enemies.spawn(e.who?.(this.d.story()) ?? e.crew, e.exit, this.saved, e.id); }
  private crewOf(id: string) { const e = this.all.find((x) => x.id === id); return e ? e.crew.flatMap((d) => this.d.combat.enemies.get(d.id) ?? []) : []; }
  /** The people of an encounter have been talked into going home, or have been sent away by somebody else. */
  settle(id: string, talked: boolean) { const e = this.all.find((x) => x.id === id); if (!e || this.d.mission.optionalState(id) !== 'open') return; if (talked) this.flags.add(`${id}_talked`); for (const c of this.crewOf(id)) c.withdraw(); this.d.mission.finishOptional(id); }
  /** Those who have not noticed anything go home when their time is up. */ dismiss(id: string, only?: readonly string[]) { for (const c of this.crewOf(id)) if (c.active && (!only || only.includes(c.id))) c.withdraw(); }
  /** They stop and listen while the player speaks to them. */
  parley(id: string, on: boolean) { const p = this.d.player.pos; for (const c of this.crewOf(id)) c.parley(on, p); }
  raise(id: string, by: string | null = null) { if (this.d.combat.health.revive(id, by ? 0.45 : 0.3, by)) this.d.combat.squad.get(id)?.say('up'); }
  private on(e: CombatEvent) {
    const { mission: m, pkg: { range } } = this.d;
    if (e.type === 'plate') { if (range && m.optionalState(range.optional) === 'open' && !this.hit.has(e.id)) { this.hit.add(e.id); m.plates = this.hit.size; if (this.hit.size >= range.plates.length) m.finishOptional(range.optional); } }
    if (e.type !== 'enemy' && e.type !== 'hurt' && e.type !== 'down') return; const x = this.of(e.id); if (!x) return;
    if (e.type === 'hurt') this.flags.add(`${x.id}_fought`); else if (e.type === 'down') this.saidDown = x; else if (e.state === 'alert' || e.state === 'cover') this.flags.add(`${x.id}_seen`);
  }
  /** Immediate actions, as opposed to conversations. Returns what the interface has to open, if anything. */
  act(target: string): 'loadout' | 'done' | null {
    const c = this.d.combat;
    if (target === this.d.pkg.armoury) { c.arsenal.refill(); return 'loadout'; }
    const stores = this.all.find((e) => e.stores?.object === target)?.stores; if (stores) { if (!c.arsenal.refill()) return null; c.emit({ type: 'notice', kind: 'info', title: 'Ammunition', text: stores.text }); return 'done'; }
    if (target.startsWith('revive_')) { this.raise(target.slice(7), 'player'); return 'done'; }
    const lamp = this.all.find((e) => e.power?.object === target); return lamp && this.cutPower(lamp) ? 'done' : null;
  }
  private cutPower(e: EncounterDef) { if (this.was(e, 'power_off') && !e.power!.sound) return false; this.flags.add(`${e.id}_power_off`); const t = this.d.interaction.get(e.power!.object)!; this.d.combat.noise({ at: { x: t.x, y: t.y, z: t.z }, radius: e.power!.sound ? 150 : 60, kind: 'power', by: 'player' }); return true; }
  /** A companion carries out an errand. */
  delegated(target: string, by: string) {
    const m = this.d.combat.squad.get(by)!, told = () => { const said = this.all.find((e) => e.errands[target])?.errands[target]; if (said) this.bark(m.name, said); };
    const a = this.d.pkg.acts?.[target]; if (a) { if (a.noise) { const t = this.d.interaction.get(target)!; this.d.combat.noise({ at: { x: t.x, y: t.y, z: t.z }, radius: a.noise, kind: 'power', by: 'player' }); } this.onErrand(target); told(); return; } const lamp = this.all.find((e) => e.power?.object === target); if (lamp) { this.cutPower(lamp); return; }
    if (this.d.combat.contact) { m.say('cannot'); return; } this.d.mission.handle({ type: 'inspect', object: target }); this.onErrand(target); told();
  }
  /** Turns a line of sight into an order. */
  order(id: OrderId, from: Vec3, d: Vec3): boolean {
    const c = this.d.combat; if (!c.squad.active) return false;
    if (id === 'interact') {
      const open = this.all.flatMap((e) => [...(e.power ? [e.power.object] : []), ...Object.keys(e.errands)]).map((k) => this.d.interaction.get(k)!).filter((t) => !t.disabled && Math.hypot(t.x - this.d.player.pos.x, t.z - this.d.player.pos.z) < 60).map((t) => { const x = t.x - from.x, y = t.y + 0.8 - from.y, z = t.z - from.z; return { t, a: (x * d.x + y * d.y + z * d.z) / Math.hypot(x, y, z) }; }).sort((a, b) => b.a - a.a)[0];
      const t = open && open.a > 0.8 ? open.t : null; return c.squad.command('interact', t, t?.id ?? null);
    }
    if (id !== 'move') return c.squad.command(id); const h = c.pointAt(from, d); if (h.surface === 'none') return c.squad.command('move', null); const back = 0.6; return c.squad.command('move', { x: h.point.x + h.normal.x * back, z: h.point.z + h.normal.z * back });
  }

  serialize(): CombatSave { const c = this.d.combat; return { loadout: c.arsenal.serialize(), squad: c.squad.active ? c.squad.serialize() : null, enemies: c.enemies.serialize(), optional: [...this.d.mission.optionalDone], plates: [...this.hit] }; }
  restore(s: CombatSave | undefined) {
    const { combat: c, mission: m } = this.d; if (!s) return;
    for (const o of s.optional) m.optionalDone.add(o); for (const p of s.plates) this.hit.add(p); m.plates = this.hit.size; c.arsenal.restore(s.loadout); if (s.squad) { this.join(s.squad); if (s.squad.order === 'hold') c.squad.command('hold'); }
    this.saved = s.enemies; for (const e of this.all) if (!e.who && m.optionalState(e.id) !== 'hidden') this.place(e); // who came can depend on the story, which is read later
  }
  /** How each encounter that is over ended, in words. */ summary() { return this.all.flatMap((e) => { const o = this.outcomeOf(e); const words = o && (e.outcomes[o] ?? e.outcomes.unseen); return words ? [{ id: e.id, ...words }] : []; }); }
}
