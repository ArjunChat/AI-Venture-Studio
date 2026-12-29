import { DELEGABLE, DOWN_BARK, JUNCTION, JUNCTION_BRIEF, JUNCTION_CREW, JUNCTION_HINT, OUTCOMES, RANGE, SAFE_ZONE, type Outcome } from '../../data/missions/mission01Encounter';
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
import type { MissionManager } from './MissionManager';

export interface CombatSave { loadout: LoadoutSave; squad: SquadSave | null; enemies: EnemySave; optional: string[]; plates: string[] }
export interface DirectorDeps { combat: CombatSystem; mission: MissionManager; narrative: NarrativeManager; people: ReadonlyMap<string, NPCMotion>; interaction: InteractionManager; player: PlayerController; groundAt(x: number, z: number): number }

/** Places Mission 01's optional work into the general combat system: the range, the squad joining, and the junction with its outcomes. */
export class EncounterDirector {
  /** Told when a companion has looked at something on the player's behalf. */ onErrand: (target: string) => void = () => undefined;
  private readonly hit = new Set<string>(); private readonly revive = new Map<string, InteractTarget>(); private calm = 0; private saidDown = false;
  /** Set for one step when the game should keep a restart point. */ checkpoint = false;
  constructor(private readonly d: DirectorDeps) {
    for (const p of RANGE.plates) d.combat.plates.push({ id: p.id, x: p.x, y: d.groundAt(p.x, p.z) + RANGE.height, z: p.z, radius: RANGE.radius });
    for (const id of ['squad', 'fourth']) { const t: InteractTarget = { id: `revive_${id}`, kind: 'action', label: '', verb: 'Help up', x: 0, y: 0, z: 0, disabled: true, range: 2.4 }; this.revive.set(id, t); d.interaction.add(t); }
  }
  static safe(x: number, z: number) { const b = RANGE.box; return Math.abs(x - SAFE_ZONE.x) < SAFE_ZONE.hx && Math.abs(z - SAFE_ZONE.z) < SAFE_ZONE.hz && !(x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1); }
  get flags() { return this.d.narrative.flags; }
  get powerOn() { return !this.flags.has('junction_power_off'); }
  get outcome(): Outcome | null { return this.d.mission.optionalState('junction') !== 'done' ? null : this.flags.has('junction_fought') ? 'fought' : this.flags.has('junction_seen') ? 'seen' : 'unseen'; }
  get platesHit() { return this.hit.size; }
  private bark(speaker: string, text: string) { this.d.combat.emit({ type: 'bark', speaker, text }); }

  private join(saved?: SquadSave | null) {
    const c = this.d.combat, list: [string, CharacterId][] = [['squad', this.d.narrative.squad], ['fourth', this.d.narrative.fourth]];
    for (const [id, who] of list) {
      const n = this.d.people.get(id), s = saved?.members.find((m) => m.id === id); if (!n || c.squad.get(id)) continue; const v = c.health.add(id, 100); if (s) v.health = Math.max(20, s.health * 100);
      const at = s ? { x: s.x, y: this.d.groundAt(s.x, s.z), z: s.z } : { x: n.x, y: n.y, z: n.z }, m = new SquadMember(id, who, displayName(getCharacter(who)), c.squad.world, v, at, n.yaw); c.squad.join(m); n.follow(m); m.walk.speed = 0;
    }
    c.setDifficulty(c.difficulty);
  }
  /** Runs after everything else in a step, so it sees this step's events. */
  update(dt: number) {
    const { combat: c, mission: m, player: p } = this.d, order = m.def.objectives.findIndex((o) => o.id === 'speak_squad'); this.checkpoint = false;
    if (!c.squad.active && (m.index > order || m.finished)) { this.join(); this.bark(c.squad.members[1].name, 'We walk with you from here. Say where, and say it once.'); }
    if (!c.enemies.list.length && m.optionalState('junction') === 'open' && !this.flags.has('junction_left')) c.enemies.spawn(JUNCTION_CREW);
    const near = Math.hypot(p.pos.x - JUNCTION.x, p.pos.z - JUNCTION.z);
    if (near < JUNCTION.notice && !this.flags.has('junction_noticed') && m.optionalState('junction') === 'open') { this.flags.add('junction_noticed'); this.checkpoint = true; const s = c.squad.members.find((x) => !x.down); if (s) this.bark(s.name, JUNCTION_BRIEF[s.who]); c.emit({ type: 'notice', kind: 'info', title: 'Your choice', text: JUNCTION_HINT }); }
    for (const e of [...c.events]) this.on(e);
    this.calm = c.contact ? 0 : this.calm + dt; if (this.saidDown && this.calm > 5) { this.saidDown = false; const s = c.squad.members.find((x) => !x.down); if (s) this.bark(s.name, DOWN_BARK); }
    for (const s of c.squad.members) { const t = this.revive.get(s.id)!, n = this.d.people.get(s.id)!; t.disabled = !s.down; t.label = s.name; t.x = s.pos.x; t.y = s.pos.y; t.z = s.pos.z; n.target.disabled = s.down || c.contact || s.speed > 0.3 || s.order !== 'follow'; if (s.down && this.calm > 10 && s.waiting > 12) this.raise(s.id); }
  }
  raise(id: string, by: string | null = null) { if (this.d.combat.health.revive(id, by ? 0.45 : 0.3, by)) this.d.combat.squad.get(id)?.say('up'); }
  private on(e: CombatEvent) {
    const { combat: c, mission: m } = this.d;
    if (e.type === 'plate') { if (m.optionalState('range') === 'open' && !this.hit.has(e.id)) { this.hit.add(e.id); m.plates = this.hit.size; if (this.hit.size >= RANGE.plates.length) m.finishOptional('range'); } }
    else if (e.type === 'enemy' && (e.state === 'alert' || e.state === 'cover')) this.flags.add('junction_seen');
    else if (e.type === 'hurt' && c.enemies.get(e.id)) this.flags.add('junction_fought');
    else if (e.type === 'down' && c.enemies.get(e.id)) this.saidDown = true;
  }
  /** Immediate actions, as opposed to conversations. Returns what the interface has to open, if anything. */
  act(target: string): 'loadout' | 'done' | null {
    const c = this.d.combat;
    if (target === 'weapon_rack') { c.arsenal.refill(); return 'loadout'; }
    if (target === 'junction_crate') { if (!c.arsenal.refill()) return null; c.emit({ type: 'notice', kind: 'info', title: 'Ammunition', text: 'Magazines filled from their stores.' }); return 'done'; }
    if (target.startsWith('revive_')) { this.raise(target.slice(7), 'player'); return 'done'; }
    if (target === 'junction_generator') return this.cutPower() ? 'done' : null;
    return null;
  }
  private cutPower() { if (!this.powerOn) return false; this.flags.add('junction_power_off'); const t = this.d.interaction.get('junction_generator')!; this.d.combat.noise({ at: { x: t.x, y: t.y, z: t.z }, radius: 60, kind: 'power', by: 'player' }); return true; }
  /** A companion carries out an errand. */
  delegated(target: string, by: string) {
    const m = this.d.combat.squad.get(by)!; if (target === 'junction_generator') { this.cutPower(); return; }
    if (this.d.combat.contact) { m.say('cannot'); return; } this.d.mission.handle({ type: 'inspect', object: target }); this.onErrand(target); this.bark(m.name, 'Copied. Dates, plate numbers, our own radio times. Somebody is keeping a diary of us.');
  }
  /** Turns a line of sight into an order. */
  order(id: OrderId, from: Vec3, d: Vec3): boolean {
    const c = this.d.combat; if (!c.squad.active) return false;
    if (id === 'interact') {
      const open = DELEGABLE.map((k) => this.d.interaction.get(k)!).filter((t) => !t.disabled && Math.hypot(t.x - this.d.player.pos.x, t.z - this.d.player.pos.z) < 60).map((t) => { const x = t.x - from.x, y = t.y + 0.8 - from.y, z = t.z - from.z; return { t, a: (x * d.x + y * d.y + z * d.z) / Math.hypot(x, y, z) }; }).sort((a, b) => b.a - a.a)[0];
      const t = open && open.a > 0.8 ? open.t : null; return c.squad.command('interact', t, t?.id ?? null);
    }
    if (id !== 'move') return c.squad.command(id); const h = c.pointAt(from, d); if (h.surface === 'none') return c.squad.command('move', null); const back = 0.6; return c.squad.command('move', { x: h.point.x + h.normal.x * back, z: h.point.z + h.normal.z * back });
  }

  serialize(): CombatSave { const c = this.d.combat; return { loadout: c.arsenal.serialize(), squad: c.squad.active ? c.squad.serialize() : null, enemies: c.enemies.serialize(), optional: [...this.d.mission.optionalDone], plates: [...this.hit] }; }
  restore(s: CombatSave | undefined) {
    const { combat: c, mission: m } = this.d; if (!s) return;
    for (const o of s.optional) m.optionalDone.add(o); for (const p of s.plates) this.hit.add(p); m.plates = this.hit.size; c.arsenal.restore(s.loadout); if (s.squad) { this.join(s.squad); if (s.squad.order === 'hold') c.squad.command('hold'); }
    if (m.optionalState('junction') !== 'hidden') c.enemies.spawn(JUNCTION_CREW, s.enemies);
  }
  summary() { const o = this.outcome; return o ? OUTCOMES[o] : null; }
}
