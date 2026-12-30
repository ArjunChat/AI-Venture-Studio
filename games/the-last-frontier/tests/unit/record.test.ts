import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { missionById } from '../../src/data/campaign/missions';
import { DECIDED, EVIDENCE } from '../../src/data/story/record';
import { compareReplay, recordOf } from '../../src/game/campaign/record';
import { finishedSave } from '../../src/game/core/Simulation';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import { DECISIONS } from '../../src/game/story/WorldState';

const read = (f: string) => JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8')) as Record<string, SaveGame>;
const ALL = { ...read('old-saves.json'), ...read('saves-0.5.0.json') };
describe('the record', () => {
  it('has words for every answer of every decision, and for nothing else', () => { for (const [k, answers] of Object.entries(DECISIONS)) { const d = DECIDED[k as keyof typeof DECIDED]; expect(Object.keys(d.answers).sort(), k).toEqual([...answers].sort()); expect(missionById(d.mission), k).toBeDefined(); } });
  it.each(Object.keys(ALL))('can be read from %s', async (name) => {
    const save = parseSave(ALL[name])!, before = JSON.stringify(save), full = save.world ? save : await finishedSave(save), r = recordOf(full); expect(JSON.stringify(save), 'reading changes nothing').toBe(before);
    expect(r.decisions.map((d) => d.id)).toEqual(Object.keys(full.world!.decisions)); expect(r.findings.map((f) => f.id)).toEqual(full.world!.intel); expect(r.people.map((p) => p.id)).not.toContain(save.characterId); expect(r.people).toHaveLength(3);
    expect(r.evidence.map((e) => e.id).sort()).toEqual([full.world!.intel.includes('calendar') && 'junction_list', full.world!.intel.includes('kestrel_message') && 'kestrel_recording'].filter(Boolean)); for (const e of r.evidence) expect(EVIDENCE[e.id]).toBeDefined();
    expect(JSON.stringify(r), 'words, never numbers').not.toMatch(/trust":|\d+ ?%|score/i); recordOf(save); // a save without a story yet is no error either
  });
});
describe('a replay beside the campaign', () => {
  const base = parseSave(ALL['0.5.0-aditya-finished'])!, w = base.world!, other: SaveGame = { ...structuredClone(base), replay: true }; other.world!.decisions = { ...w.decisions, first_question: w.decisions.first_question === 'kestrel' ? 'civilians' : 'kestrel' }; delete other.world!.decisions.junction; other.world!.intel = [...w.intel.slice(1)];
  it('shows both under their own name and changes neither', () => {
    const a = JSON.stringify(base), b = JSON.stringify(other), c = compareReplay(base, other); expect([JSON.stringify(base), JSON.stringify(other)]).toEqual([a, b]);
    const q = c.decisions.find((d) => d.id === 'first_question')!; expect(q.same).toBe(false); expect(q.campaign).toBe(DECIDED.first_question.answers[w.decisions.first_question]); expect(c.decisions.find((d) => d.id === 'junction')).toMatchObject({ replay: 'Not decided', same: false }); expect(c.found).toEqual([]); expect(compareReplay(other, base).found).toHaveLength(1);
  });
  it('is all the same when nothing was different', () => expect(compareReplay(base, base).decisions.every((d) => d.same)).toBe(true));
});
