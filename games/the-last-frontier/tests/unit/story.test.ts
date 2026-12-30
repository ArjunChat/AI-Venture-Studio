import { afterEach, describe, expect, it } from 'vitest';
import { LEAVE, SMALL_TALK, TOPICS, VERDICT, type ValleyPerson } from '../../src/data/dialogue/living';
import type { DialogueChoice, DialogueLine } from '../../src/data/dialogue/mission01';
import { INTEL, type IntelId } from '../../src/data/story/intel';
import { OVERHEARD } from '../../src/data/story/overheard';
import { PEOPLE, STORY_EVENTS, TEMPER, band, type PersonId, type StoryEventId } from '../../src/data/story/people';
import { REMARKS } from '../../src/data/story/remarks';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { Simulation } from '../../src/game/core/Simulation';
import { parseSave } from '../../src/game/save/SaveManager';
import { parseWorld } from '../../src/game/save/worldSave';
import { Mind } from '../../src/game/story/Mind';
import { DECISIONS } from '../../src/game/story/WorldState';
import { face, makeSim, run } from './helpers';

let sim: Simulation | null = null; afterEach(() => { sim?.dispose(); sim = null; });
const at = async (index: number, who: CharacterId = 'aditya', finished = false) => { const s = (sim = await makeSim(who)); s.mission.restore({ missionId: 'm01_silent_valley', index, finished }, []); run(s, 0.1); return s; };
const WHO: CharacterId[] = ['aditya', 'nandita', 'rohan', 'vikram'];
/** Every way through a conversation. */
function paths(lines: DialogueLine[], so: { lines: DialogueLine[]; choices: DialogueChoice[] } = { lines: [], choices: [] }): (typeof so)[] {
  let ends = [so]; for (const l of lines) ends = ends.flatMap((e) => { const n = { lines: [...e.lines, l], choices: e.choices }; return l.choices ? l.choices.flatMap((c) => paths(c.reply, { lines: n.lines, choices: [...n.choices, c] })) : [n]; }); return ends;
}
/** Has a whole conversation the way the game does, picking the choice whose label matches. */
function talk(s: Simulation, npc: string, pick: RegExp = /./) {
  const n = s.people.get(npc)!, said: DialogueLine[] = []; s.player.teleport(n.x + 1.4, n.z + 0.6); run(s, 0.2); face(s, n.x, n.z); const i = s.beginInteraction(); expect(i?.target.id, `looking at ${npc}`).toBe(npc); const queue = [...i!.lines];
  while (queue.length) { const l = queue.shift()!; said.push(l); s.hear(l, i!.target); if (l.choices) { const c = l.choices.find((x) => pick.test(x.label)) ?? l.choices[0]; s.choose(c, i!.target); queue.unshift(...c.reply); } }
  s.endInteraction(i!.target); return said;
}

describe('character memory', () => {
  it('keeps what happened, once, with its time, and values what was seen above what was told', () => {
    const a = new Mind('vikram'), b = new Mind('vikram'), t = a.trust; expect(a.learn('helped_up', 40)).toBe(true); const once = a.trust; expect(once).toBeGreaterThan(t); expect(a.learn('helped_up', 90)).toBe(false); expect(a.trust).toBe(once); expect(a.memories).toEqual([{ event: 'helped_up', at: 40 }]);
    b.learn('helped_up', 40, true); expect(b.trust).toBeGreaterThan(t); expect(b.trust).toBeLessThan(once); expect(b.memories[0].told).toBe(true);
  });
  it('lets a mood fade without forgetting why', () => { const m = new Mind('elder'); m.learn('word_kept', 0); expect(m.mood).toBe('sad'); for (let i = 0; i < 4000; i++) m.update(0.5); expect(m.mood).toBe('neutral'); expect(m.knows('word_kept')).toBe(true); });
  it('only people who were there remember it first hand', async () => {
    const s = await at(5); s.player.teleport(0, 0); run(s, 1); s.story.happen('heard_elder', ['elder']); const { minds } = s.story.world; expect(minds.elder.knows('heard_elder')).toBe(true); for (const m of s.combat.squad.members) expect(minds[m.who].knows('heard_elder'), m.who).toBe(Math.hypot(m.pos.x - s.player.pos.x, m.pos.z - s.player.pos.z) < 26); expect(minds.sentry.knows('heard_elder')).toBe(false); expect(minds.aditya.memories).toEqual([]);
  });
});

describe('relationships', () => {
  it('judge the same event differently: no two of the four leads agree about everything', () => {
    for (const a of WHO) for (const b of WHO) if (a < b) { const apart = STORY_EVENTS.filter((e) => Math.sign(TEMPER[a].opinions[e]?.trust ?? 0) !== Math.sign(TEMPER[b].opinions[e]?.trust ?? 0)); expect(apart.length, `${a} and ${b}`).toBeGreaterThan(2); }
    const after = (w: PersonId, e: StoryEventId) => { const m = new Mind(w); const t = m.trust; m.learn(e, 0); return m.trust - t; };
    expect(after('rohan', 'chose_quick')).toBeGreaterThan(0); expect(after('vikram', 'chose_quick')).toBeLessThan(0); expect(after('nandita', 'kept_quiet')).toBeLessThan(-8); expect(after('aditya', 'asked_civilians')).toBeGreaterThan(after('rohan', 'asked_civilians'));
  });
  it('stay within bounds and grow harder to move', () => { const m = new Mind('rohan'); let last = m.trust, step = Infinity; for (let i = 0; i < 40; i++) { m.shift(20); expect(m.trust - last).toBeLessThanOrEqual(step + 1e-9); step = m.trust - last; last = m.trust; } expect(m.trust).toBeLessThanOrEqual(100); expect(band(m.trust)).toBe('close'); m.shift(-1e6); expect(m.trust).toBe(-100); });
  it('trust shortens the wait for an order and changes how people greet you', async () => {
    const s = await at(5); s.player.teleport(0, 0); run(s, 5); const m = s.combat.squad.members[0], wait = (bond: number) => { s.story.world.minds[m.who].trust = bond; run(s, 0.6); m.order = 'follow'; s.combat.squad.command('hold'); let t = 0; while ((m.order as string) !== 'hold' && t < 6) { run(s, 1 / 60); t += 1 / 60; } s.combat.squad.command('follow'); run(s, 3); return t; };
    const cold = wait(-70), warm = wait(90); expect(warm).toBeLessThan(cold);
    const w = s.people.get('sentry')!; const seen = new Set<string>(); for (const t of [-60, 10, 80]) { s.story.world.minds.sentry.trust = t; seen.add(s.story.converse(w.def.id)![0].text); } expect(seen.size).toBe(3);
  });
  it('pointing a weapon at an unarmed man is remembered and spoken about', async () => {
    const s = await at(5); s.story.world.talks.set('elder', 1); const e = s.people.get('elder')!; s.player.teleport(e.x + 7, e.z + 2); run(s, 1 / 60, { select: 'primary' }); run(s, 1); const p = s.player;
    run(s, 3, { aim: true }, () => { p.yaw = Math.atan2(p.pos.x - e.x, p.pos.z - e.z); p.pitch = Math.atan2(e.y + 1.2 - p.pos.y - p.eye, Math.hypot(e.x - p.pos.x, e.z - p.pos.z)); });
    expect(s.story.did('aimed_at_elder')).toBe(true); expect(e.mood).toBe('threatened'); expect(s.story.world.minds.elder.trust).toBeLessThan(TEMPER.elder.start); expect(s.story.world.place('sonapani')).toBe('frightened'); run(s, 1); expect(e.mood).not.toBe('threatened'); expect(s.story.converse('elder')![0].text).toContain('put it away');
  });
});

describe('dialogue continuity', () => {
  it('every topic can be had by everybody it is written for, says who speaks, and is marked as had on every way through', async () => {
    const names = new Set<string>(), problems: string[] = []; let routes = 0;
    for (const player of WHO) { const s = await at(5, player); for (const p of PEOPLE) names.add(s.story.name(p)); names.add('Observation');
      for (const npc of ['officer', 'squad', 'fourth', 'sentry', 'signaller', 'elder']) { const who = s.story.who(npc)!; for (const t of TOPICS.filter((x) => x.who.includes(who))) for (const full of [false, true]) {
        for (const i of full ? Object.keys(INTEL) as IntelId[] : ['calendar'] as IntelId[]) s.story.world.intel.add(i); if (full) for (const e of STORY_EVENTS) s.story.world.events.add(e);
        const c = (s.story as unknown as { context(n: string, w: PersonId): never }).context(npc, who), other = (c as { other: string | null }).other; if (t.both && !other) continue; const lines = t.lines(c); if (!lines.length) problems.push(`${t.id} for ${who}: silent`);
        for (const r of paths(lines)) { routes++; for (const l of r.lines) { if (!l.text.trim() || /undefined|null|\[object/.test(l.text + l.speaker)) problems.push(`${t.id} for ${who} with ${player}: "${l.text}"`); if (!names.has(l.speaker)) problems.push(`${t.id}: unknown speaker ${l.speaker}`); }
          for (const ch of r.choices) for (const [k, v] of Object.entries(ch.effect?.decide ?? {})) if (!(DECISIONS[k as keyof typeof DECISIONS] as readonly string[]).includes(v!)) problems.push(`${t.id}: ${k}=${v}`);
          const had = [...r.lines, ...r.choices].some((x) => x.effect?.topic === t.id); if (!t.again && !had) problems.push(`${t.id} for ${who}: a way through does not count as had`); } } }
      s.dispose(); sim = null; }
    expect([...new Set(problems)]).toEqual([]); expect(routes).toBeGreaterThan(200);
  });
  it('is written: no line is used by two people, and nobody runs out of small talk', () => {
    const by = new Map<string, string>(), twice: string[] = []; for (const p of Object.keys(SMALL_TALK) as ValleyPerson[]) for (const tone of ['warm', 'plain', 'cool'] as const) { expect(SMALL_TALK[p][tone].length, `${p} ${tone}`).toBeGreaterThan(0); for (const l of SMALL_TALK[p][tone]) { if (by.has(l)) twice.push(l); by.set(l, p); } } expect(twice).toEqual([]);
    for (const r of REMARKS) { expect(Object.keys(r.say).length, r.id).toBeGreaterThan(0); expect(new Set(Object.values(r.say)).size, r.id).toBe(Object.keys(r.say).length); } expect(new Set(REMARKS.map((r) => r.id)).size).toBe(REMARKS.length); expect(new Set(TOPICS.map((t) => t.id)).size).toBe(TOPICS.length); expect(new Set(OVERHEARD.map((t) => t.id)).size).toBe(OVERHEARD.length);
  });
  it('the elder remembers a promise, and keeps it apart from the news that it was kept', async () => {
    const s = await at(5); talk(s, 'elder', /find|promise|will/i); const how = s.story.decided('elder'); expect(DECISIONS.elder).toContain(how); s.story.apply({ event: 'promised_elder', decide: { elder: 'promised' } }, 'elder'); run(s, 1); expect(s.mission.optionalState('word')).toBe('open'); expect(s.mission.optionalState('word_home')).not.toBe('done');
    expect(talk(s, 'elder').map((l) => l.text).join(' ')).not.toContain('Forty-one'); s.story.learn(['head_counts']); run(s, 1); expect(s.mission.optionalState('word')).toBe('done'); expect(s.mission.optionalState('word_home')).toBe('open');
    const said: string[] = []; for (let i = 0; i < 5 && !s.story.did('word_kept'); i++) said.push(...talk(s, 'elder').map((l) => l.text)); expect(said.join(' ')).toContain('Forty-one'); run(s, 1); expect(s.mission.optionalState('word_home')).toBe('done'); expect(s.story.world.place('sonapani')).toBe('reassured');
  });
  it('companions disagree, taking a side is remembered by both, and it is not raised again', async () => {
    const results = []; for (const n of [0, 1]) { const s = await at(5, 'aditya'); s.player.teleport(-14, -70); run(s, 6); const talkers = ['squad', 'fourth']; let topic: DialogueLine[] | null = null, who = ''; for (const t of talkers) { const l = s.story.converse(t); if (l && paths(l).some((r) => r.choices.some((c) => c.effect?.decide?.relay_plan))) { topic = l; who = t; } }
      expect(topic, 'somebody raises the plan').not.toBeNull(); const c = topic!.find((l) => l.choices)!.choices!, speakers = new Set(topic!.map((l) => l.speaker)); expect(speakers.size).toBeGreaterThan(1); const before = [s.story.world.minds.vikram.trust, s.story.world.minds.rohan.trust]; for (const l of topic!) s.story.hear(l, who); s.story.choose(c[n], who); for (const l of c[n].reply) s.story.hear(l, who);
      results.push([Math.sign(s.story.world.minds.vikram.trust - before[0]), Math.sign(s.story.world.minds.rohan.trust - before[1])]); expect(s.story.decided('relay_plan')).toBeTruthy(); for (const t of talkers) expect(paths(s.story.converse(t) ?? []).some((r) => r.choices.some((x) => x.effect?.decide?.relay_plan))).toBe(false); s.dispose(); sim = null; }
    expect(results[0]).not.toEqual(results[1]);
  });
  it('what is found becomes news for the officer once, and changes what is said', async () => {
    const s = await at(5); s.story.learn(['calendar', 'spliced_line']); run(s, 1); expect(s.mission.optionalState('report')).toBe('open'); expect(s.story.unreported()).toHaveLength(2);
    const said = talk(s, 'officer', /report/i).map((l) => l.text).join(' '); expect(said).toContain(VERDICT.calendar![0].slice(0, 20)); run(s, 1);
    if (s.story.did('shared_find')) { expect(s.story.unreported()).toHaveLength(0); expect(s.mission.optionalState('report')).toBe('done'); } expect(LEAVE.reply).toEqual([]);
  });
});

describe('consequences', () => {
  it('reach the briefing, the board and the end of the mission', async () => {
    const s = await at(5), text = s.mission.current!.hint, plain = s.story.carried(); s.story.world.decisions.set('approach', 'quiet'); s.story.learn(['calendar', 'clean_boots', 'under_forest', 'spliced_line']); s.story.apply({ report: true }); s.story.happen('crew_fought'); s.story.world.decisions.set('junction', 'fought'); s.story.apply({ decide: { wounded: 'treated' } });
    expect(s.story.carried()).not.toEqual(plain); expect(s.story.carried().join(' ')).toContain('were treated'); const before = [{ speaker: 'Observation', text: 'The board.' }, { speaker: 'Observation', text: 'Last.' }]; expect(s.story.notice('briefing_table', before).length).toBeGreaterThan(before.length); expect(s.story.hint('locate_comms', text)).toBeTypeOf('string'); expect(new Set(s.story.standing().map((x) => x.id)).size).toBe(3);
  });
  it('of the junction are recorded once and decide how people speak of it', async () => {
    const s = await at(5); s.mission.handle({ type: 'inspect', object: 'junction_ledger' }); s.story.inspected('junction_ledger'); run(s, 1.2); expect(s.story.decided('junction')).toBe('unseen'); expect(s.story.world.outcomes.get('junction')).toBe('unseen'); expect(s.story.has('calendar')).toBe(true); const v = s.story.world.minds.vikram; expect(v.memories.filter((m) => m.event === 'crew_unseen').length).toBeLessThan(2);
  });
  it('survive a save: minds, bonds, places, decisions, talks and intelligence', async () => {
    const s = await at(5, 'rohan'); talk(s, 'elder'); s.story.learn(['calendar']); s.story.apply({ event: 'asked_civilians', decide: { relay_plan: 'caution' }, bond: ['aditya', 'vikram', 9] }); run(s, 1); const save = parseSave(JSON.parse(JSON.stringify(s.serialize())))!; expect(save.world).toEqual(s.serialize().world);
    const r = await makeSim('rohan'); r.dispose(); const { Simulation } = await import('../../src/game/core/Simulation'); const q = await Simulation.create('rohan', {}, save); expect(q.story.serialize()).toEqual(save.world); expect(q.story.decided('relay_plan')).toBe('caution'); expect(q.story.takeNews()).toEqual([]); run(q, 1); expect(q.story.world.talks.get('elder')).toBe(1); q.dispose();
  });
  it('a save from before Stage 4 loads and is given what can be known from it', async () => {
    const s = await at(5); s.narrative.flags.add('asked_civilians'); s.narrative.flags.add('approach_quiet'); const old = JSON.parse(JSON.stringify(s.serialize())); delete old.world; const save = parseSave(old)!; expect(save.world).toBeUndefined();
    const { Simulation } = await import('../../src/game/core/Simulation'), r = await Simulation.create('aditya', {}, save); expect(r.story.decided('first_question')).toBe('civilians'); expect(r.story.decided('approach')).toBe('quiet'); expect(r.story.world.minds.vikram.knows('asked_civilians')).toBe(true); run(r, 1); expect(r.mission.current?.id).toBe('locate_comms'); r.dispose();
  });
  it('a damaged record is repaired entry by entry instead of losing the game', () => {
    const w = parseWorld({ events: ['helped_up', 'moon_landing', 4], intel: ['calendar', 'calendar', '__proto__', {}], topics: 'no', decisions: { elder: 'promised', approach: 'sideways', toString: 'x' }, places: { junction: 'taken', relay: 9 }, talks: { elder: -4, sentry: 'a' }, minds: { vikram: { trust: 1e9, mood: 'hungry', strength: NaN, memories: [{ event: 'helped_up' }, { event: 'helped_up' }, null] }, rohan: 7 }, bonds: { 'rohan|vikram': -900, 'x|y': 4 } })!;
    expect(w.events).toEqual(['helped_up']); expect(w.intel).toEqual(['calendar']); expect(w.topics).toEqual([]); expect(w.decisions).toEqual({ elder: 'promised' }); expect(w.places).toEqual({ junction: 'taken' }); expect(w.talks.elder).toBe(0); expect(w.minds.vikram).toEqual({ trust: 100, mood: 'neutral', strength: 0, memories: [{ event: 'helped_up', at: 0 }] }); expect(w.minds.rohan.trust).toBe(TEMPER.rohan.start); expect(w.bonds['rohan|vikram']).toBe(-100); expect(w.bonds['x|y']).toBeUndefined(); expect(parseWorld(null)).toBeNull(); expect(parseWorld([1])).toBeNull();
  });
});
