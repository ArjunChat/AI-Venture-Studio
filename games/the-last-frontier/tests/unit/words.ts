import { expect } from 'vitest';
import type { DialogueChoice, DialogueLine } from '../../src/data/dialogue/mission01';
import { INTEL, type IntelId } from '../../src/data/story/intel';
import { PEOPLE, STORY_EVENTS, type PersonId } from '../../src/data/story/people';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { Simulation } from '../../src/game/core/Simulation';
import type { MissionPackage } from '../../src/game/missions/MissionPackage';
import { DECISIONS, type DecisionId } from '../../src/game/story/WorldState';
import { run } from './helpers';

type Way = { lines: DialogueLine[]; choices: DialogueChoice[] };
function paths(lines: DialogueLine[], so: Way = { lines: [], choices: [] }): Way[] { let ends = [so]; for (const l of lines) ends = ends.flatMap((e) => { const n = { lines: [...e.lines, l], choices: e.choices }; return l.choices ? l.choices.flatMap((c) => paths(c.reply, { lines: n.lines, choices: [...n.choices, c] })) : [n]; }); return ends; }
/** Says everything a mission can say to one player: knowing nothing, knowing all, and with every answer to every decision. */
export async function checkWords(pkg: MissionPackage, player: CharacterId) {
  const s = await Simulation.create(player, {}, undefined, undefined, 'regular', pkg); run(s, 0.2);
  try {
    const w = s.story.world, problems = new Set<string>(), names = new Set(['Observation', 'Radio']); for (const p of PEOPLE) names.add(s.story.name(p)); for (const n of pkg.cast) if (n.label) names.add(n.label); for (const e of pkg.encounters) for (const c of e.crew) names.add(c.name); let ways = 0;
    const check = (id: string, lines: DialogueLine[]) => { const seen = new Set<DialogueLine>(); for (const r of paths(lines)) { ways++; for (const l of r.lines) { if (seen.has(l)) continue; seen.add(l); if (!l.text.trim() || /undefined|null|\[object|NaN/.test(l.text + l.speaker)) problems.add(`${id}: "${l.speaker}: ${l.text}"`); if (l.text.length > 330) problems.add(`${id}: too long for the screen, ${l.text.length}`); if (/[—–]/.test(l.text)) problems.add(`${id}: dash`); if (!names.has(l.speaker) && !/on the line|Sanyal|Voice|Lepcha|Guard|Driver|Man |Woman |Child|Girl|Boy/i.test(l.speaker)) problems.add(`${id}: who is ${l.speaker}?`); }
      for (const c of r.choices) for (const [k, v] of Object.entries(c.effect?.decide ?? {})) if (!(DECISIONS[k as DecisionId] as readonly string[]).includes(v!)) problems.add(`${id}: ${k}=${v}`); } };
    const most = Math.max(...Object.values(DECISIONS).map((v) => v.length)), S = pkg.story;
    for (let round = -1; round < most; round++) {
      if (round >= 0) { for (const i of Object.keys(INTEL) as IntelId[]) w.intel.add(i); if (round < 1) for (const e of STORY_EVENTS) if (!/hidden|forced|arrested|relieved/.test(e)) w.events.add(e); if (round === 1) for (const e of STORY_EVENTS) w.events.add(e); for (const [k, v] of Object.entries(DECISIONS)) w.decisions.set(k as DecisionId, v[Math.min(round, v.length - 1)]); }
      for (const o of pkg.def.objectives) for (const id of Object.keys(pkg.script)) check(`${id} at ${o.id}`, s.narrative.script(id, o.id, s.story));
      for (const npc of pkg.cast.map((n) => n.id)) { const who = s.story.who(npc)!; for (const t of S.topics.filter((x) => x.who.includes(who))) { const c = (s.story as unknown as { context(n: string, p: PersonId): never }).context(npc, who); if (t.both && !(c as { other: string | null }).other) continue; const l = t.lines(c); if (!l.length) problems.add(`${t.id} for ${who}: silent`); check(`${t.id} by ${who}`, l); } }
    }
    for (const r of S.remarks) { const said = Object.values(r.say); if (!said.length || new Set(said).size !== said.length) problems.add(`remark ${r.id}`); }
    for (const o of pkg.objects) { if (!o.action && !pkg.script[o.id]) problems.add(`${o.id} says nothing`); if (!pkg.hands[o.id]) problems.add(`${o.id}: what the hands do`); }
    expect([...problems]).toEqual([]); return ways;
  } finally { s.dispose(); }
}
