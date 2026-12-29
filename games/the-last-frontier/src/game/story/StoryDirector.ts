import { LEAVE, OPENERS, SMALL_TALK, TOPICS, VERDICT, type Talk, type Topic } from '../../data/dialogue/living';
import type { DialogueChoice, DialogueLine, StoryEffect } from '../../data/dialogue/mission01';
import { BOARD, CARRIED, HINTS } from '../../data/story/briefing';
import { FOUND_AT, INTEL, type IntelId } from '../../data/story/intel';
import { PEOPLE, type PersonId, type StoryEventId } from '../../data/story/people';
import { OVERHEARD } from '../../data/story/overheard';
import { REMARKS } from '../../data/story/remarks';
import { RANGE } from '../../data/missions/mission01Encounter';
import type { CharacterId } from '../characters/CharacterData';
import { displayName, getCharacter } from '../characters/CharacterData';
import type { CombatSystem } from '../combat/CombatSystem';
import type { CombatEvent } from '../combat/events';
import type { EncounterDirector } from '../missions/EncounterDirector';
import type { MissionManager } from '../missions/MissionManager';
import type { NarrativeManager } from '../narrative/NarrativeManager';
import type { NPCMotion } from '../npcs/Patrol';
import type { PlayerController } from '../player/PlayerController';
import { DECISIONS, WorldState, type DecisionId, type WorldSave } from './WorldState';

export interface StoryDeps { mission: MissionManager; narrative: NarrativeManager; combat: CombatSystem; encounter: EncounterDirector; people: ReadonlyMap<string, NPCMotion>; player: PlayerController; now(): number; canSee(id: string): boolean }
/** The questions briefing texts may ask. */
export interface LivingState { has(i: IntelId): boolean; did(e: StoryEventId): boolean; decided(d: DecisionId): string | undefined }

/** Choices that already existed as flags, as decisions with a memory. */
const FLAGS: Record<string, [StoryEventId, DecisionId, string]> = {
  asked_evacuation: ['asked_evacuation', 'first_question', 'evacuation'], asked_kestrel: ['asked_kestrel', 'first_question', 'kestrel'], asked_civilians: ['asked_civilians', 'first_question', 'civilians'], approach_quiet: ['chose_quiet', 'approach', 'quiet'], approach_quick: ['chose_quick', 'approach', 'quick'],
};
const LABELS: Partial<Record<PersonId, string>> = { sentry: 'Naik Harpreet Sodhi', signaller: 'Stanzin Wangdus', elder: 'Dhanraj Negi' };
/** Companions this close saw or heard it themselves. */ const PRESENT = 26;
/** A rifle shot carries this far through the valley. */ const HEARD = 240;
/** Seconds between two remarks, so nobody chatters. */ const PAUSE = 13;
const REPLY = 3.4, NOTHING: string[] = [];

/** Turns what happens into memories, opinions, conversations and lasting changes. Headless, and the only writer of WorldState. */
export class StoryDirector implements LivingState {
  readonly world = new WorldState();
  private readonly queue: { speaker: CharacterId; text: string; wait: number }[] = []; private quiet = 6; private aimed = 0; /** Who the player points a weapon at right now. */ threatened: string | null = null; private talk: { lines: [string, string][]; wait: number; at: { x: number; z: number } } | null = null; private overhearIn = 5; private slow = 0; private calm = 0; private place: string | null = null;
  constructor(private readonly d: StoryDeps) { d.mission.gate = (id) => this.open(id); }

  has = (i: IntelId) => this.world.intel.has(i); did = (e: StoryEventId) => this.world.events.has(e); decided = (k: DecisionId) => this.world.decisions.get(k);
  /** Which character fills a place in the valley. */
  who(npc: string): PersonId | null { const n = this.d.narrative; return npc === 'officer' ? n.officer : npc === 'squad' ? n.squad : npc === 'fourth' ? n.fourth : npc === 'sentry' || npc === 'signaller' || npc === 'elder' ? npc : null; }
  mind(npc: string) { const w = this.who(npc); return w ? this.world.minds[w] : null; }
  name(id: PersonId) { return LABELS[id] ?? displayName(getCharacter(id as CharacterId)); }
  private member(id: PersonId) { return this.d.combat.squad.members.find((m) => m.who === id); }
  private present() { const p = this.d.player.pos; return this.d.combat.squad.members.filter((m) => !m.down && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) < PRESENT); }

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
    if (e.event === 'heard_elder' && w.place('sonapani') === 'hidden') w.places.set('sonapani', 'found'); if (e.event === 'word_kept' || e.event === 'made_peace') w.places.set('sonapani', 'reassured');
  }
  /** Called when a line is spoken, whoever speaks it. */ hear(l: DialogueLine, npc: string | null) { this.apply(l.effect, npc); }
  choose(c: DialogueChoice, npc: string | null) {
    this.apply(c.effect, npc); const f = c.flag && FLAGS[c.flag]; if (!f) return; const n = this.d.narrative; this.world.decisions.set(f[1], f[2]);
    // a question put to the officer goes round the outpost before the squad has finished packing
    const to = npc ? this.who(npc) : null; this.happen(f[0], to ? [to] : []); for (const p of [n.officer, n.squad, n.fourth]) if (p !== to) this.tell(p, [f[0]]);
  }
  /** Something was looked at, by the player or by a companion on their behalf. */
  inspected(id: string) {
    this.learn(FOUND_AT[id] ?? []); if (id === 'recon_pack' || id === 'recon_fire') this.happen('kestrel_trace'); if (id === 'junction_ledger') this.happen('list_read', this.d.combat.squad.members.map((m) => m.who));
    if (this.has('spliced_line') && this.has('under_forest') && !this.d.combat.squad.active) this.learn(['one_line']);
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
    return TOPICS.filter((x) => x.who.includes(t.who) && (x.again || !this.world.topics.has(x.id)) && (!x.both || together) && x.when(t)).sort((p, q) => q.weight - p.weight);
  }
  /** What a person says now. Null leaves it to the mission's own script. */
  converse(npc: string): DialogueLine[] | null {
    const who = this.who(npc), { mission: m } = this.d; if (!who) return null; const goal = m.current?.goal, first = !this.world.talks.get(npc), before = !m.finished && m.index <= m.def.objectives.findIndex((o) => o.id === 'speak_squad');
    const scripted = (goal?.type === 'talk' && goal.npc === npc) || (npc === 'elder' && first) || (npc === 'sentry' && m.current?.id === 'enter_fob') || (before && (npc === 'officer' || npc === 'squad' || npc === 'fourth'));
    if (scripted) return null; const t = this.context(npc, who), list = this.topics(t), forced = list.find((x) => !x.ask); if (forced) return forced.lines(t);
    const tone = t.band === 'cold' || t.band === 'wary' ? 'cool' : t.band === 'steady' ? 'plain' : 'warm', mood = this.world.minds[who], asks = list.filter((x): x is Topic & { ask: string } => !!x.ask).slice(0, 3);
    if (asks.length) return [{ speaker: t.me, text: OPENERS[who][tone], emotion: mood.strength > 0.3 ? mood.mood : 'neutral', strength: 0.6, gesture: 'talkRelaxed', choices: [...asks.map((x) => ({ label: x.ask, reply: x.lines(t) })), LEAVE] }];
    const pool = SMALL_TALK[who][tone]; return [{ speaker: t.me, text: pool[t.times % pool.length], emotion: mood.strength > 0.3 ? mood.mood : tone === 'cool' ? 'concerned' : 'neutral', strength: 0.55, gesture: tone === 'cool' ? 'talk' : 'talkRelaxed' }];
  }
  /** What the player notices in a thing because of what they already know. */
  notice(object: string, lines: DialogueLine[]): DialogueLine[] {
    const note = (text: string, intel?: IntelId): DialogueLine => ({ speaker: 'Observation', text, ...(intel ? { effect: { intel } } : {}) });
    if (object === 'junction_ledger' && this.did('heard_elder')) return [...lines, note('Under it lies an older page. Sonapani, two lorries, forty-one persons. Received at the old school, Devgarh. Forty-one ticks, in the same careful hand.', 'head_counts')];
    if (object === 'briefing_table' && this.d.mission.current?.id !== 'visit_briefing') { const pins = BOARD.filter(([i]) => this.world.topics.has(`told_${i}`)); return pins.length ? [...lines.slice(0, -1), ...pins.slice(-4).map(([, text]) => note(text))] : lines; }
    return lines;
  }
  /** Counts the visit. */ met(npc: string) { this.world.talks.set(npc, (this.world.talks.get(npc) ?? 0) + 1); }

  /** People who are waited for at their post although the mission does not name them. */
  expects(npc: string, distance: number) {
    if (npc === 'elder') return distance < 55 && !this.world.talks.get('elder'); if (npc !== 'officer') return false; const m = this.d.mission; if (m.current && m.index <= m.def.objectives.findIndex((o) => o.id === 'speak_squad')) return true;
    return distance < 60 && (m.optionalState('report') === 'open' || m.optionalState('recording') === 'open');
  }

  // --- every step ------------------------------------------------------------------------------------------------
  update(dt: number, place: string | null) {
    const { combat: c, mission: m } = this.d; this.calm = c.contact ? 0 : this.calm + dt;
    for (const e of c.events) this.on(e);
    this.watchAim(dt); this.speak(dt, place); this.overhear(dt);
    if ((this.slow -= dt) > 0) return; this.slow = 0.5; const w = this.world; for (const k of PEOPLE) w.minds[k].update(0.5);
    if (m.optionalDone.has('range') && !this.did('plates_done')) this.happen('plates_done', ['sentry', ...(['squad', 'fourth'] as const).map((r) => this.d.narrative[r])]);
    this.junction();
    if (m.finished && !this.did('relay_reached')) { w.places.set('relay', 'reached'); w.outcomes.set(m.def.id, 'completed'); this.learn(['kestrel_message']); this.happen('relay_reached', ['sentry', 'signaller', this.d.narrative.officer]); }
    for (const s of c.squad.members) { if (s.down) w.status.set(s.who, 'hurt'); s.bond = w.minds[s.who].trust; }
    for (const e of c.enemies.list) if (e.state === 'incapacitated') w.status.set(e.id, 'hurt');
    if (this.has('head_counts') && this.did('promised_elder')) m.finishOptional('word'); if (this.did('word_kept')) m.finishOptional('word_home'); if (this.decided('recording')) m.finishOptional('recording'); if (this.did('shared_find') && !this.unreported().length) m.finishOptional('report');
    m.refresh();
  }
  private junction() {
    const { combat: c, encounter: x, mission: m } = this.d, w = this.world, was = this.decided('junction'), fought = x.flags.has('junction_fought');
    if (!x.powerOn) w.places.set('generator', 'off'); if (x.flags.has('junction_noticed') && w.place('junction') === 'unknown') w.places.set('junction', 'guarded'); if (x.flags.has('junction_seen') && w.place('junction') !== 'taken') w.places.set('junction', 'alerted');
    if (fought && was !== 'fought' && this.calm > 5 && c.enemies.list.every((e) => e.state === 'incapacitated' || e.state === 'gone' || e.state === 'retreating')) { w.places.set('junction', 'taken'); this.conclude('fought'); return; }
    if (was === 'fought') return; const o = x.outcome; if (o && o !== 'fought' && was !== o && was !== 'seen') this.conclude(o); else if (!o && !was && m.finished) this.conclude('passed');
  }
  private conclude(o: 'unseen' | 'seen' | 'fought' | 'passed') { this.world.decisions.set('junction', o); this.world.outcomes.set('junction', o); this.happen(`crew_${o}`, this.d.combat.squad.members.map((s) => s.who)); }
  private on(e: CombatEvent) {
    if (e.type === 'shot') { const b = RANGE.box, practice = e.from.x > b.x0 - 1 && e.from.x < b.x1 + 1 && e.from.z > b.z0 - 1 && e.from.z < b.z1 + 1; for (const p of this.d.people.values()) { const d = Math.hypot(p.x - e.from.x, p.z - e.from.z); if (d < (practice ? 45 : HEARD)) p.hear(e.from, !practice); } if (practice || this.did('gunfire')) return; this.happen('gunfire', ['sentry', 'signaller', 'elder', this.d.narrative.officer]); if (this.world.place('sonapani') !== 'reassured') this.world.places.set('sonapani', 'frightened'); this.world.status.set('elder', 'sheltering'); }
    if (e.type !== 'up') return; const s = this.d.combat.squad.get(e.id); if (!s) return; const by = e.by ?? null, other = this.d.combat.squad.members.find((m) => m !== s);
    if (by === 'player') this.happen('helped_up', [s.who]); else if (by && other) { this.happen('squad_helped', [s.who, other.who]); this.world.bonds.shift(s.who, other.who, 7); }
    if (by !== 'player' && s.waiting > 14 && !this.d.player.down) { this.world.events.add('left_waiting'); this.world.minds[s.who].learn('left_waiting', this.d.now()); }
  }
  /** Pointing a weapon at an unarmed person is remembered, even if nothing happens. */
  private watchAim(dt: number) {
    const { combat: c, player: p } = this.d, e = this.d.people.get('elder'); this.threatened = null; if (!e) return; const dx = e.x - p.pos.x, dz = e.z - p.pos.z, d = Math.hypot(dx, dz);
    const at = c.arsenal.weapon && c.arsenal.aim > 0.6 && d < 30 && (-Math.sin(p.yaw) * dx - Math.cos(p.yaw) * dz) / (d || 1) > Math.cos(Math.max(0.05, 0.6 / d)) && Math.abs(p.pitch - Math.atan2(e.y + 1.2 - p.pos.y - p.eye, d)) < 0.12 + 0.7 / Math.max(1, d) && this.d.canSee('elder');
    this.aimed = at ? this.aimed + dt : 0; if (this.aimed > 0.35) this.threatened = 'elder'; if (this.aimed > 1.1 && !this.did('aimed_at_elder')) { this.happen('aimed_at_elder', ['elder']); if (this.world.place('sonapani') !== 'reassured') this.world.places.set('sonapani', 'frightened'); }
  }
  /** Two people with a moment to spare talk to each other, and anybody near enough hears it. */
  private overhear(dt: number) {
    const { people, player: { pos }, combat: c, mission: m } = this.d; if (this.talk) { const t = this.talk; if (c.contact || Math.hypot(pos.x - t.at.x, pos.z - t.at.z) > 18) { this.talk = null; return; } if ((t.wait -= dt) > 0) return; const l = t.lines.shift(); if (!l) { this.talk = null; this.overhearIn = 25; return; } t.wait = 1.6 + l[1].length * 0.045; c.emit({ type: 'bark', speaker: l[0], text: l[1] }); return; }
    if ((this.overhearIn -= dt) > 0) return; this.overhearIn = 1; const state = Object.assign(Object.create(this) as LivingState, { finished: m.finished });
    for (const x of OVERHEARD) { if (this.world.topics.has(`overheard_${x.id}`) || !(x.when?.(state) ?? true)) continue; const [a, b] = x.between.map((id) => people.get(id)!); if (a.company !== b || b.company !== a || Math.hypot(a.x - pos.x, a.z - pos.z) > 13) continue;
      this.world.topics.add(`overheard_${x.id}`); const names = x.between.map((id) => this.name(this.who(id)!)); this.talk = { lines: x.lines.map(([w, t]) => [names[w], t]), wait: 0.6, at: { x: a.x, z: a.z } }; return; }
  }
  private speak(dt: number, place: string | null) {
    const { combat: c } = this.d; this.place = place; const next = this.queue[0]; this.quiet -= dt;
    if (c.contact) { this.queue.length = 0; return; } if (next) { if ((next.wait -= dt) <= 0) { this.queue.shift(); if (this.member(next.speaker) && !this.member(next.speaker)!.down) c.emit({ type: 'bark', speaker: this.name(next.speaker), text: next.text }); } return; }
    if (this.quiet > 0 || !c.squad.active) return; const here = this.present(); if (!here.length) { this.quiet = 1; return; }
    for (const r of REMARKS) {
      if (this.world.topics.has(`remark_${r.id}`) || (r.on.place && r.on.place !== this.place) || (r.on.intel && !this.has(r.on.intel)) || (r.on.event && !this.did(r.on.event))) continue;
      const talkative = here.filter((m) => r.say[m.who]).sort((a, b) => this.world.minds[b.who].trust - this.world.minds[a.who].trust); if (!talkative.length) continue;
      const lead = talkative[this.world.topics.size % talkative.length], back = here.find((m) => m !== lead && r.reply?.[m.who]); this.world.topics.add(`remark_${r.id}`); this.quiet = PAUSE;
      this.queue.push({ speaker: lead.who, text: r.say[lead.who]!, wait: 0.4 }); if (back) this.queue.push({ speaker: back.who, text: r.reply![back.who]!, wait: REPLY }); return;
    }
    this.quiet = 1;
  }

  // --- what the rest of the game reads ----------------------------------------------------------------------------
  /** Whether optional work that depends on the story is on offer. */
  private open(id: string) { const f = this.d.mission.finished; return id === 'word' ? this.did('promised_elder') : id === 'word_home' ? this.did('promised_elder') && this.has('head_counts') : id === 'report' ? this.unreported().length >= 2 : id === 'recording' ? f : true; }
  hint(objective: string, or: string) { return HINTS[objective]?.find((h) => h.when(this))?.text ?? or; }
  carried() { return CARRIED.filter((c) => c.when(this)).map((c) => c.text); }
  notes() { return [...this.world.intel].map((id) => ({ id, ...INTEL[id] })); }
  /** The people who matter to the mission and how they stand with the player. */
  standing() { const n = this.d.narrative; return [n.squad, n.fourth, n.officer].map((id) => ({ id, name: this.name(id), band: this.world.minds[id].band, mood: this.world.minds[id].mood })); }

  serialize(): WorldSave { return this.world.serialize(); }
  /** Older saves carry only flags and progress; what can be known from those is worked out here. */
  restore(s: WorldSave | undefined) { this.rebuild(s); this.news.length = 0; }
  private rebuild(s: WorldSave | undefined) {
    if (s) { this.world.restore(s); return; } const { narrative: n, encounter: x } = this.d, w = this.world;
    for (const [f, [e, d, v]] of Object.entries(FLAGS)) if (n.flags.has(f)) { w.decisions.set(d, v); w.events.add(e); for (const p of [n.officer, n.squad, n.fourth]) w.minds[p].learn(e, 0, true); }
    if (n.flags.has('asked_evacuation')) this.learn(['letters']); if (n.flags.has('asked_kestrel')) this.learn(['kestrel_cable']); if (n.flags.has('asked_civilians')) this.learn(['hearth']);
    if (x.outcome) { this.learn(['calendar']); w.events.add('list_read'); } for (const k of PEOPLE) { w.minds[k].strength = 0; w.minds[k].mood = 'neutral'; }
  }
}
