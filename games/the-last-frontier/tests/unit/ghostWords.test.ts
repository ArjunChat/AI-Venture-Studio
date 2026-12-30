import { afterEach, describe, expect, it } from 'vitest';
import type { DialogueChoice, DialogueLine } from '../../src/data/dialogue/mission01';
import { SMALL_TALK, TOPICS } from '../../src/data/dialogue/living';
import { DIALOGUE_02 } from '../../src/data/dialogue/mission02';
import { GHOST_SIGNAL } from '../../src/data/missions/mission02Package';
import { SILENT_VALLEY_MISSION } from '../../src/data/missions/mission01Package';
import { INTEL, type IntelId } from '../../src/data/story/intel';
import { PEOPLE, STORY_EVENTS, type PersonId } from '../../src/data/story/people';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { Simulation } from '../../src/game/core/Simulation';
import { DECISIONS } from '../../src/game/story/WorldState';
import { GhostRun } from './ghostRun';
import { run } from './helpers';

let s: Simulation | null = null; afterEach(() => { s?.dispose(); s = null; });
const WHO: CharacterId[] = ['aditya', 'nandita', 'rohan', 'vikram'], S = GHOST_SIGNAL.story;
type Way = { lines: DialogueLine[]; choices: DialogueChoice[] };
function paths(lines: DialogueLine[], so: Way = { lines: [], choices: [] }): Way[] { let ends = [so]; for (const l of lines) ends = ends.flatMap((e) => { const n = { lines: [...e.lines, l], choices: e.choices }; return l.choices ? l.choices.flatMap((c) => paths(c.reply, { lines: n.lines, choices: [...n.choices, c] })) : [n]; }); return ends; }

describe('what is said in Kuhasa', () => {
  it.each(WHO)('every text and topic works for %s, whatever is known and decided', async (player) => {
    s = (await GhostRun.start(player)).s; s.mission.restore({ missionId: 'm02_ghost_signal', index: 6, finished: false }, []); run(s, 0.2); const w = s.story.world, problems = new Set<string>(), names = new Set(['Observation', 'Radio']); for (const p of PEOPLE) names.add(s.story.name(p));
    for (const o of [...GHOST_SIGNAL.encounters[0].crew, ...GHOST_SIGNAL.encounters[1].crew]) names.add(o.name); let ways = 0;
    const check = (id: string, lines: DialogueLine[]) => { for (const r of paths(lines)) { ways++; for (const l of r.lines) { if (!l.text.trim() || /undefined|null|\[object|NaN/.test(l.text + l.speaker)) problems.add(`${id}: "${l.speaker}: ${l.text}"`); if (l.text.length > 330) problems.add(`${id}: too long for the screen, ${l.text.length}`); if (/[—–]/.test(l.text)) problems.add(`${id}: dash`); if (!names.has(l.speaker) && !/on the line|Sanyal|Recording|Voice|Lepcha|Kestrel|Wounded|Man in the/i.test(l.speaker)) problems.add(`${id}: who is ${l.speaker}?`); }
      for (const c of r.choices) { for (const [k, v] of Object.entries(c.effect?.decide ?? {})) if (!(DECISIONS[k as keyof typeof DECISIONS] as readonly string[]).includes(v!)) problems.add(`${id}: ${k}=${v}`); if (c.effect?.event && !STORY_EVENTS.includes(c.effect.event)) problems.add(`${id}: ${c.effect.event}`); } } };
    for (const full of [false, true]) {
      if (full) { for (const i of Object.keys(INTEL) as IntelId[]) w.intel.add(i); for (const e of STORY_EVENTS) w.events.add(e); w.decisions.set('sent', 'now').set('camp_view', 'open').set('searchers', 'talked'); }
      for (const o of GHOST_SIGNAL.def.objectives) for (const id of Object.keys(DIALOGUE_02)) check(id, s.narrative.script(id, o.id, s.story));
      for (const npc of GHOST_SIGNAL.cast.map((n) => n.id)) { const who = s.story.who(npc)!; for (const t of S.topics.filter((x) => x.who.includes(who))) { const c = (s.story as unknown as { context(n: string, p: PersonId): never }).context(npc, who); if (t.both && !(c as { other: string | null }).other) continue; if (npc === 'officer' && t.who.includes('rohan')) continue; /* what companions say to each other in the field */ const l = t.lines(c); if (!l.length) problems.add(`${t.id} for ${who}: silent`); check(`${t.id} by ${who}`, l); } }
    }
    expect([...problems]).toEqual([]); expect(ways).toBeGreaterThan(200);
  });
  it('is named once in the whole campaign, and belongs to one person', () => {
    const M = [SILENT_VALLEY_MISSION, GHOST_SIGNAL]; for (const ids of [M.flatMap((m) => m.story.topics.map((t) => t.id)), M.flatMap((m) => m.story.remarks.map((t) => t.id)), M.flatMap((m) => m.story.overheard.map((t) => t.id)), M.flatMap((m) => (m.scenes ?? []).map((t) => t.id)), M.flatMap((m) => [...m.def.objectives, ...(m.def.optional ?? [])].map((o) => o.id)), M.flatMap((m) => m.objects.map((o) => o.id))]) expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
    expect(M[0].story.topics).toBe(TOPICS);
    const by = new Map<string, string>(), twice: string[] = []; for (const [p, tones] of [...Object.entries(SMALL_TALK).map(([p, t]) => [p, t] as const), ...Object.entries(S.speech ?? {}).map(([p, t]) => [`${p} in Kuhasa`, t!.small] as const)]) for (const l of new Set(Object.values(tones).flat())) { if (by.has(l)) twice.push(`${p}: ${l}`); by.set(l, p); } expect(twice).toEqual([]);
    for (const r of S.remarks) { const said = Object.values(r.say); expect(said.length, r.id).toBeGreaterThan(0); expect(new Set(said).size, r.id).toBe(said.length); }
  });
  it('gives every object a text, and every piece of news a place where it is found', () => {
    for (const o of GHOST_SIGNAL.objects) if (!o.action) expect(DIALOGUE_02[o.id], o.id).toBeDefined(); for (const o of GHOST_SIGNAL.objects) expect(GHOST_SIGNAL.hands[o.id], `${o.id}: what the hands do`).toBeDefined();
  });
});
