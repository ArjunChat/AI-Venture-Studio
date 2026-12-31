import { LEAVE, OPENERS, SMALL_TALK, VERDICT, type Talk, type Topic, type ValleyPerson } from '../../data/dialogue/living';
import type { DialogueChoice, DialogueLine, StoryEffect } from '../../data/dialogue/mission01';
import { INTEL, type IntelId } from '../../data/story/intel';
import { NAMES, PEOPLE, type PersonId, type StoryEventId } from '../../data/story/people';
import type { CharacterId } from '../characters/CharacterData';
import { displayName, getCharacter } from '../characters/CharacterData';
import type { CombatSystem } from '../combat/CombatSystem';
import type { CombatEvent } from '../combat/events';
import type { EncounterDirector } from '../missions/EncounterDirector';
import type { MissionManager } from '../missions/MissionManager';
import { squadAfter, type EncounterDef, type MissionPackage, type Outcome } from '../missions/MissionPackage';
import type { NarrativeManager } from '../narrative/NarrativeManager';
import type { NPCMotion } from '../npcs/Patrol';
import type { PlayerController } from '../player/PlayerController';
import { DECISIONS, WorldState, type DecisionId, type WorldSave } from './WorldState';

export interface StoryDeps { pkg: MissionPackage; mission: MissionManager; narrative: NarrativeManager; combat: CombatSystem; encounter: EncounterDirector; people: ReadonlyMap<string, NPCMotion>; player: PlayerController; now(): number; canSee(id: string): boolean }
/** The questions briefing texts may ask. */
export interface LivingState { has(i: IntelId): boolean; did(e: StoryEventId): boolean; decided(d: DecisionId): string | undefined }

/** Companions this close saw or heard it themselves. */ const PRESENT = 26;
/** A rifle shot carries this far through the valley. */ const HEARD = 240;
/** Seconds between two remarks, so nobody chatters. */ const PAUSE = 13;
const REPLY = 3.4, NOTHING: string[] = [];

/** Turns what happens into memories, opinions, conversations and lasting changes. Headless, and the only writer of WorldState. */
export class StoryDirector implements LivingState {
  readonly world = new WorldState();
  private readonly queue: { speaker: CharacterId; text: string; wait: number }[] = []; private quiet = 6; private aimed = 0; /** Who the player points a weapon at right now. */ threatened: string | null = null; private talk: { lines: [string, string][]; wait: number; at: { x: number; z: number } } | null = null; private overhearIn = 5; private slow = 0; private calm = 0; private place: string | null = null;
  private readonly rules;
  constructor(private readonly d: StoryDeps) { this.rules = d.pkg.story; d.mission.gate = (id) => this.rules.open?.(this, id) ?? true; d.mission.known = (g) => (g.type === 'decide' ? this.world.decisions.has(g.decision) : this.did(g.event)); }

  has = (i: IntelId) => this.world.intel.has(i); did = (e: StoryEventId) => this.world.events.has(e); decided = (k: DecisionId) => this.world.decisions.get(k);
  get mission() { return this.d.mission; } get officer() { return this.d.narrative.officer; } /** Whoever walks with the player. */ get companions() { return this.d.combat.squad.members; }
  /** The mission has not yet reached the point where the companions join. */ get gathering() { const m = this.d.mission; return !m.finished && m.index <= squadAfter(this.d.pkg); }
  /** Which character fills a place in the valley. */
  who(npc: string): PersonId | null { const n = this.d.narrative; return npc === 'officer' ? n.officer : npc === 'squad' ? n.squad : npc === 'fourth' ? n.fourth : PEOPLE.find((p) => p === npc) ?? null; }
  mind(npc: string) { const w = this.who(npc); return w ? this.world.minds[w] : null; }
  name(id: PersonId) { return id in NAMES ? NAMES[id as keyof typeof NAMES] : displayName(getCharacter(id as CharacterId)); }
  private member(id: PersonId) { return this.d.combat.squad.members.find((m) => m.who === id); }
  private present() { const p = this.d.player.pos; return this.d.combat.squad.members.filter((m) => !m.down && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < PRESENT); }

  /** A scene is playing, so nobody talks over it. */ hush = false;
  /** Somebody is in the middle of a remark or a chat. */ get speaking() { return this.talk !== null || this.queue.length > 0; } /** Who fills which place. */ get cast() { const { player, squad, fourth, officer } = this.d.narrative; return { player, squad, fourth, officer }; }

  // --- what happened ---------------------------------------------------------------------------------------------
  /** Records an event. The people named were there; companions close by always are. */
  happen(e: StoryEventId, witnesses: PersonId[] = [], squad = true) {
    this.world.events.add(e); const at = this.d.now(), seen = new Set<PersonId>([...witnesses, ...(squad ? this.present().map((m) => m.who as PersonId) : [])]);
    for (const w of seen) if (w !== this.d.narrative.player) this.world.minds[w].learn(e, at);
  }
  private tell(who: PersonId, events: Iterable<StoryEventId>) { const at = this.d.now(); for (const e of events) this.world.minds[who].learn(e, at, true); }
  learn(ids: readonly IntelId[]) { for (const i of ids) if (!this.has(i)) { this.world.intel.add(i); this.news.push(INTEL[i].title); } }
  private news: string[] = []; /** Titles found since the last call, for the interface. */ takeNews() { return this.news.length ? this.news.splice(0) : NOTHING; }
  /** Applies what a line or a choice changes. */
  apply(e: StoryEffect | undefined, npc: string | null = null) {
    if (!e) return; const w = this.world, to = npc ? this.who(npc) : null;
    if (e.intel) this.learn(Array.isArray(e.intel) ? e.intel : [e.intel]); if (e.topic) w.topics.add(e.topic);
    for (const [k, v] of Object.entries(e.decide ?? {})) if (v && (DECISIONS[k as DecisionId] as readonly string[]).includes(v)) w.decisions.set(k as DecisionId, v);
    if (e.event) this.happen(e.event, to ? [to] : []);
    for (const [k, v] of Object.entries(e.trust ?? {})) w.minds[k as PersonId].shift(v!); if (e.bond) w.bonds.shift(...e.bond);
    if (e.report) { const o = this.d.narrative.officer; for (const i of w.intel) w.topics.add(`told_${i}`); this.tell(o, [...w.events].filter((x) => x !== 'kept_quiet' && !x.startsWith('told_'))); }
    if (e.event) this.rules.happened?.(this, e.event); if (e.parley) { const [id, how] = e.parley; if (how === 'agree') this.d.encounter.settle(id, true); else this.d.encounter.parley(id, how === 'listen'); }
  }
  /** Called when a line is spoken, whoever speaks it. */ hear(l: DialogueLine, npc: string | null) { this.apply(l.effect, npc); }
  choose(c: DialogueChoice, npc: string | null) {
    this.apply(c.effect, npc); const f = c.flag && this.rules.flags[c.flag]; if (!f) return; const n = this.d.narrative; this.world.decisions.set(f[1], f[2]);
    // a question put to the officer goes round the outpost before the squad has finished packing
    const to = npc ? this.who(npc) : null; this.happen(f[0], to ? [to] : []); for (const p of [n.officer, n.squad, n.fourth]) if (p !== to) this.tell(p, [f[0]]);
  }
  /** Something was looked at, by the player or by a companion on their behalf. */
  inspected(id: string) {
    this.learn(this.rules.found[id] ?? []); this.rules.inspected?.(this, id);
  }

  // --- conversations ---------------------------------------------------------------------------------------------
  private context(npc: string, who: PersonId): Talk {
    const { narrative: n, mission: m, combat: c } = this.d, w = this.world, mind = w.minds[who], own = this.member(who), other = own ? c.squad.members.find((x) => x !== own) : undefined;
    return {
      who, me: this.name(who), player: n.player, playerName: this.name(n.player), officer: n.officer, squad: n.squad, fourth: n.fourth, name: (id) => this.name(id), other: other?.who ?? null, band: mind.band, mood: mind.mood, bond: other ? w.bonds.between(who, other.who) : 0, times: w.talks.get(npc) ?? 0,
      has: this.has, did: this.did, knows: (e) => mind.knows(e), decided: this.decided, had: (t) => w.topics.has(t), reported: (i) => w.topics.has(`told_${i}`), fresh: () => this.unreported(), finished: m.finished, field: !!own, objective: m.current?.id ?? null,
    };
  }
  /** Finds the officer has not heard about. What came from the officer is not news. */
  unreported() { return [...this.world.intel].filter((i) => VERDICT[i] && !this.world.topics.has(`told_${i}`)); }
  private topics(t: Talk) {
    const a = t.other && this.member(t.other), b = this.member(t.who), together = !!a && !!b && !a.down && Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < 14;
    return this.rules.topics.filter((x) => x.who.includes(t.who) && (x.again || !this.world.topics.has(x.id)) && (!x.both || together) && x.when(t)).sort((p, q) => q.weight - p.weight);
  }
  /** What a person says now. Null leaves it to the mission's own script. */
  converse(npc: string): DialogueLine[] | null {
    const who = this.who(npc), { mission: m } = this.d; if (!who) return null; const goal = m.current?.goal;
    if ((goal?.type === 'talk' && goal.npc === npc) || this.rules.scripted?.(this, npc)) return null; const t = this.context(npc, who), list = this.topics(t), forced = list.find((x) => !x.ask); if (forced) return forced.lines(t);
    const tone = t.band === 'cold' || t.band === 'wary' ? 'cool' : t.band === 'steady' ? 'plain' : 'warm', speech = this.rules.speech?.[who], mood = this.world.minds[who], asks = list.filter((x): x is Topic & { ask: string } => !!x.ask).slice(0, 3);
    if (asks.length) return [{ speaker: t.me, text: speech?.openers[tone] ?? OPENERS[who as ValleyPerson]?.[tone] ?? 'Yes?', emotion: mood.strength > 0.3 ? mood.mood : 'neutral', strength: 0.6, gesture: 'talkRelaxed', choices: [...asks.map((x) => ({ label: x.ask, reply: x.lines(t) })), LEAVE] }];
    const pool = speech?.small[tone] ?? SMALL_TALK[who as ValleyPerson]?.[tone]; if (!pool?.length) return null; return [{ speaker: t.me, text: pool[t.times % pool.length], emotion: mood.strength > 0.3 ? mood.mood : tone === 'cool' ? 'concerned' : 'neutral', strength: 0.55, gesture: tone === 'cool' ? 'talk' : 'talkRelaxed' }];
  }
  /** What the player notices in a thing because of what they already know. */
  notice(object: string, lines: DialogueLine[]) { return this.rules.notice?.(this, object, lines) ?? lines; }
  /** Where the player is, by the name of the place. */ get here() { return this.place; } /** Somebody is fighting. */ get contact() { return this.d.combat.contact; }
  /** The people of an encounter are sent home by somebody other than the player. */ sendAway(encounter: string) { this.d.encounter.settle(encounter, false); }
  /** Whoever is still standing about there has been told to go. */ dismiss(encounter: string, only?: readonly string[]) { this.d.encounter.dismiss(encounter, only); }
  /** Counts the visit. */ met(npc: string) { this.world.talks.set(npc, (this.world.talks.get(npc) ?? 0) + 1); }

  /** People who are waited for at their post although the mission does not name them. */
  expects(npc: string, distance: number) { return this.rules.expects?.(this, npc, distance) ?? false; }

  // --- every step ------------------------------------------------------------------------------------------------
  update(dt: number, place: string | null) {
    const { combat: c, mission: m } = this.d; this.calm = c.contact ? 0 : this.calm + dt;
    for (const e of c.events) this.on(e);
    this.watchAim(dt); this.place = place; this.speak(dt); this.overhear(dt);
    if ((this.slow -= dt) > 0) return; this.slow = 0.5; const w = this.world; for (const k of PEOPLE) w.minds[k].update(0.5);
    const { range } = this.d.pkg; if (range && m.optionalDone.has(range.optional) && !this.did(range.event)) this.happen(range.event, range.watched.map((id) => this.who(id)!));
    for (const e of this.d.pkg.encounters) this.follow(e); this.rules.tick?.(this);
    for (const s of c.squad.members) { if (s.down) w.status.set(s.who, 'hurt'); s.bond = w.minds[s.who].trust; }
    for (const e of c.enemies.list) if (e.state === 'incapacitated') w.status.set(e.id, 'hurt');
    m.refresh(); m.settle();
  }
  /** Keeps the record of an encounter up to date. */
  private follow(e: EncounterDef) {
    const { combat: c, encounter: x, mission: m } = this.d, w = this.world, { decision, place } = e.record, was = this.decided(decision), fought = x.was(e, 'fought'), at = place && w.place(place);
    if (e.power?.place && x.was(e, 'power_off')) w.places.set(e.power.place, 'off'); if (place && x.was(e, 'noticed') && at === 'unknown') w.places.set(place, 'guarded'); if (place && x.was(e, 'seen') && at !== 'taken') w.places.set(place, 'alerted');
    if (fought && was !== 'fought' && this.calm > 5 && e.crew.every((d) => { const s = c.enemies.get(d.id)?.state; return !s || s === 'incapacitated' || s === 'gone' || s === 'retreating'; })) { if (place) w.places.set(place, 'taken'); if (m.def.optional?.find((x) => x.id === e.id)?.goal.type === 'story') m.finishOptional(e.id); this.conclude(e, 'fought'); return; }
    if (was === 'fought') return; const o = x.outcomeOf(e); if (o && o !== 'fought' && was !== o && was !== 'seen') this.conclude(e, o); else if (!o && !was && m.finished) this.conclude(e, 'passed');
  }
  private conclude(e: EncounterDef, o: Outcome | 'passed') { this.world.decisions.set(e.record.decision, o); this.world.outcomes.set(e.id, o); this.happen(e.record.events[o] ?? e.record.events.unseen, this.companions.map((s) => s.who)); }
  private on(e: CombatEvent) {
    if (e.type === 'shot') { const b = this.d.pkg.range?.box, practice = !!b && e.from.x > b.x0 - 1 && e.from.x < b.x1 + 1 && e.from.z > b.z0 - 1 && e.from.z < b.z1 + 1; for (const p of this.d.people.values()) { const d = Math.hypot(p.x - e.from.x, p.z - e.from.z); if (d < (practice ? 45 : HEARD)) p.hear(e.from, !practice); } if (!practice && !this.did('gunfire')) this.rules.gunfire?.(this); return; }
    if (e.type !== 'up') return; const s = this.d.combat.squad.get(e.id); if (!s) return; const by = e.by ?? null, other = this.d.combat.squad.members.find((m) => m !== s);
    if (by === 'player') this.happen('helped_up', [s.who]); else if (by && other) { this.happen('squad_helped', [s.who, other.who]); this.world.bonds.shift(s.who, other.who, 7); }
    if (by !== 'player' && s.waiting > 14 && !this.d.player.down) { this.world.events.add('left_waiting'); this.world.minds[s.who].learn('left_waiting', this.d.now()); }
  }
  /** Pointing a weapon at an unarmed person is remembered, even if nothing happens. */
  private watchAim(dt: number) {
    const { combat: c, player: p } = this.d, was = this.threatened; this.threatened = null; let held: string | null = null;
    if (c.arsenal.weapon && c.arsenal.aim > 0.6) for (const id of Object.keys(this.rules.unarmed)) {
      const e = this.d.people.get(id); if (!e) continue; const dx = e.x - p.pos.x, dz = e.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 30 && (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / (d || 1) > Math.cos(Math.max(0.05, 0.6 / d)) && Math.abs(p.pitch - Math.atan2(e.y + 1.2 - p.pos.y - p.eye, d)) < 0.12 + 0.7 / Math.max(1, d) && this.d.canSee(id)) { held = id; break; }
    }
    this.aimed = held && (!was || was === held) ? this.aimed + dt : 0; if (!held) return; if (this.aimed > 0.35) this.threatened = held; if (this.aimed > 1.1) this.rules.unarmed[held](this);
  }
  /** Two people with a moment to spare talk to each other, and anybody near enough hears it. */
  private overhear(dt: number) {
    const { people, player: { pos }, combat: c, mission: m } = this.d; if (this.talk) { const t = this.talk; if (c.contact || Math.hypot(pos.x - t.at.x, pos.z - t.at.z) > 18) { this.talk = null; return; } if ((t.wait -= dt) > 0) return; const l = t.lines.shift(); if (!l) { this.talk = null; this.overhearIn = 25; return; } t.wait = 1.6 + l[1].length * 0.045; c.emit({ type: 'bark', speaker: l[0], text: l[1] }); return; }
    if ((this.overhearIn -= dt) > 0 || this.hush) return; this.overhearIn = 1; const state = Object.assign(Object.create(this) as LivingState, { finished: m.finished });
    for (const x of this.rules.overheard) { if (this.world.topics.has(`overheard_${x.id}`) || !(x.when?.(state) ?? true)) continue; const [a, b] = x.between.map((id) => people.get(id)); if (!a || !b || a.company !== b || b.company !== a || Math.hypot(a.x - pos.x, a.z - pos.z) > 13) continue;
      this.world.topics.add(`overheard_${x.id}`); const names = x.between.map((id) => { const w = this.who(id); return w ? this.name(w) : people.get(id)!.def.label; }); this.talk = { lines: x.lines.map(([w, t]) => [names[w], t]), wait: 0.6, at: { x: a.x, z: a.z } }; return; }
  }
  private speak(dt: number) {
    const { combat: c } = this.d, next = this.queue[0]; this.quiet -= dt;
    if (c.contact) { this.queue.length = 0; return; } if (next) { if ((next.wait -= dt) <= 0) { this.queue.shift(); if (this.member(next.speaker) && !this.member(next.speaker)!.down) c.emit({ type: 'bark', speaker: this.name(next.speaker), text: next.text }); } return; }
    if (this.quiet > 0 || !c.squad.active) return; if (this.hush) { this.quiet = 1; return; } const here = this.present(); if (!here.length) { this.quiet = 1; return; }
    for (const r of this.rules.remarks) {
      if (this.world.topics.has(`remark_${r.id}`) || (r.on.place && r.on.place !== this.place) || (r.on.intel && !this.has(r.on.intel)) || (r.on.event && !this.did(r.on.event))) continue;
      const talkative = here.filter((m) => r.say[m.who]).sort((a, b) => this.world.minds[b.who].trust - this.world.minds[a.who].trust); if (!talkative.length) continue;
      const lead = talkative[[...this.world.topics].filter((t) => !t.startsWith('scene_')).length % talkative.length], back = here.find((m) => m !== lead && r.reply?.[m.who]); this.world.topics.add(`remark_${r.id}`); this.quiet = PAUSE;
      this.queue.push({ speaker: lead.who, text: r.say[lead.who]!, wait: 0.4 }); if (back) this.queue.push({ speaker: back.who, text: r.reply![back.who]!, wait: REPLY }); return;
    }
    this.quiet = 1;
  }

  // --- what the rest of the game reads ----------------------------------------------------------------------------
  hint(objective: string, or: string) { return this.rules.hints[objective]?.find((h) => h.when(this))?.text ?? or; }
  /** Where the objective of the moment leads. */ get marker() { const o = this.d.mission.current; return o ? this.rules.marker?.(this, o.id) ?? o.marker : undefined; }
  carried() { return this.rules.carried.filter((c) => c.when(this)).map((c) => c.text); }
  notes() { return [...this.world.intel].map((id) => ({ id, ...INTEL[id] })); }
  /** The people who matter to the mission and how they stand with the player. */
  standing() { const n = this.d.narrative; return [n.squad, n.fourth, n.officer].map((id) => ({ id, name: this.name(id), band: this.world.minds[id].band, mood: this.world.minds[id].mood })); }

  serialize(): WorldSave { return this.world.serialize(); }
  /** Older saves carry only flags and progress; what can be known from those is worked out here. */
  restore(s: WorldSave | undefined) { this.rebuild(s); this.news.length = 0; }
  private rebuild(s: WorldSave | undefined) {
    if (s) { this.world.restore(s); return; } const { narrative: n, encounter: x } = this.d, w = this.world;
    for (const [f, [e, d, v]] of Object.entries(this.rules.flags)) if (n.flags.has(f)) { w.decisions.set(d, v); w.events.add(e); for (const p of [n.officer, n.squad, n.fourth]) w.minds[p].learn(e, 0, true); }
    if (n.flags.has('asked_evacuation')) this.learn(['letters']); if (n.flags.has('asked_kestrel')) this.learn(['kestrel_cable']); if (n.flags.has('asked_civilians')) this.learn(['hearth']);
    if (x.outcome) { this.learn(['calendar']); w.events.add('list_read'); } for (const k of PEOPLE) { w.minds[k].strength = 0; w.minds[k].mood = 'neutral'; }
  }
}
