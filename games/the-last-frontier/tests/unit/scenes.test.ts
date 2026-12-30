import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { DIALOGUE } from '../../src/data/dialogue/mission01';
import { VERDICT } from '../../src/data/dialogue/living';
import { MISSION_01 } from '../../src/data/missions/mission01';
import { SCENES_01 } from '../../src/data/scenes/mission01';
import { FOUND_AT, INTEL } from '../../src/data/story/intel';
import { dressClues } from '../../src/data/world/clues01';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { Simulation } from '../../src/game/core/Simulation';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import { StructureBuilder } from '../../src/game/world/StructureBuilder';
import { getTerrain } from '../../src/game/world/terrainData';
import { face, makeSim, run } from './helpers';

const IDS: CharacterId[] = ['aditya', 'nandita', 'rohan', 'vikram'], CLUES = { gate_register: 'staff_car', relay_sign: 'half_sign', generator_tag: 'filed_tag' } as const;
let s: Simulation; const none = { dispose() {} } as Simulation; beforeEach(() => { s = none; }); afterEach(() => s.dispose());
/** Runs on and writes down every line that is said in a scene. */
const listen = (seconds: number, said: string[] = []) => { let last: unknown = said.length ? s.scene.line : null; run(s, seconds, {}, () => { const l = s.scene.line; if (l && l !== last) said.push(`${l.speaker}: ${l.text}`); last = l; }); return said; };
const talk = (id: string) => { const n = s.people.get(id)!; s.player.teleport(n.x + 1.3, n.z + 0.4); run(s, 0.3); face(s, n.x, n.z); const i = s.beginInteraction()!; expect(i?.target.id).toBe(id); for (const l of i.lines) s.hear(l, i.target); s.endInteraction(i.target); };
const look = (id: string) => { const o = s.interaction.get(id)!; s.player.yaw = Math.atan2(-(o.x - s.player.pos.x), -(o.z - s.player.pos.z)); s.player.pitch = Math.atan2(o.y + o.height! - s.player.pos.y - s.player.eye, Math.hypot(o.x - s.player.pos.x, o.z - s.player.pos.z)); run(s, 0.1); return s.interaction.current?.id; };

describe('scenes', () => {
  it.each(IDS)('are spoken by people who are there, as %s', (id) => {
    const o: Record<CharacterId, [CharacterId, CharacterId]> = { aditya: ['vikram', 'rohan'], nandita: ['vikram', 'rohan'], rohan: ['vikram', 'aditya'], vikram: ['rohan', 'aditya'] }, [squad, fourth] = o[id];
    for (const x of SCENES_01) for (const b of x.beats({ player: id, squad, fourth, officer: id === 'nandita' ? 'aditya' : 'nandita' })) if (b.say) expect(b.say.text?.length, `${x.id} ${b.say.who}`).toBeGreaterThan(10);
  });
  it('opens on the lower road and changes nothing the mission counts', async () => {
    s = await makeSim('aditya'); const before = s.serialize(); run(s, 0.1); expect(s.scene.current?.id).toBe('arrival'); expect(s.scene.look).toHaveLength(3); const said = listen(14); expect(said).toHaveLength(1); expect(said[0]).toMatch(/^Naik Harpreet Sodhi: /); expect(s.scene.current).toBeNull(); expect(s.scene.look).toBeNull();
    const after = s.serialize(); expect(after.mission).toEqual(before.mission); expect(after.flags).toEqual([]); expect(after.world!.intel).toEqual([]); expect(after.world!.talks).toEqual({}); expect(after.world!.topics).toEqual(['scene_arrival']); expect(after.player.x).toBeCloseTo(before.player.x, 3);
  });
  it('lets the sentry step out, speak, and go back to work', async () => {
    s = await makeSim('nandita'); s.player.teleport(1, 111); const n = s.people.get('sentry')!, from = n.z; const said = listen(4); expect(s.scene.current?.id).toBe('gate'); expect(n.z).toBeGreaterThan(from + 0.8); listen(12, said); expect(said).toHaveLength(2); expect(n.mark).toBeNull(); s.player.teleport(0, 60); run(s, 14); expect(Math.min(...n.routine.stations.map((g) => Math.hypot(g.x - n.x, g.z - n.z)))).toBeLessThan(3);
  });
  it('gives way to the player at once', async () => {
    s = await makeSim('aditya'); s.player.teleport(1, 104); run(s, 2.5); expect(s.scene.current?.id).toBe('gate'); talk('sentry'); expect(s.scene.current).toBeNull(); expect(s.people.get('sentry')!.mark).toBeNull(); run(s, 8); expect(s.scene.current, 'it does not start again').toBeNull();
    s.dispose(); s = await makeSim('aditya'); run(s, 1); s.player.teleport(0, 60); run(s, 0.1); expect(s.scene.current, 'walking off is enough').toBeNull();
    s.dispose(); s = await makeSim('aditya'); run(s, 1); s.scene.end(); expect(s.story.hush).toBe(false); expect(s.scene.played('arrival')).toBe(true);
  });
  it.each(IDS)('has the companions fall in and enter the relay as %s', async (id) => {
    s = await makeSim(id); s.player.teleport(0, 88); run(s, 1); talk('officer'); s.mission.handle({ type: 'inspect', object: 'briefing_table' }); talk('squad'); s.combat.events.length = 0;
    const said = listen(20); expect(said).toHaveLength(2); expect(s.combat.squad.active).toBe(true); const names = s.combat.squad.members.map((m) => m.name); expect(said.map((x) => x.split(':')[0]).sort()).toEqual([...names].sort());
    for (const l of ['village', 'forest', 'observation'] as const) s.mission.handle({ type: 'discover', location: l }); s.mission.handle({ type: 'enter', location: 'comms' }); expect(s.mission.current!.id).toBe('complete');
    s.player.teleport(111, -105.6); run(s, 0.2); for (const [i, m] of s.combat.squad.members.entries()) m.walk.place(109 + i, -104.4, s.player.pos.y); const inside = listen(16); expect(inside).toHaveLength(2); expect(s.mission.finished).toBe(false);
  });
  it('does not play again after loading, and older saves load as they are', async () => {
    s = await makeSim('rohan'); run(s, 14); const g = parseSave(JSON.parse(JSON.stringify(s.serialize())))!; s.dispose(); s = await Simulation.create('rohan', {}, { ...g, playSeconds: 1 }); run(s, 3); expect(s.scene.played('arrival')).toBe(true); expect(s.scene.current).toBeNull();
    for (const f of ['old-saves.json', 'saves-0.5.0.json']) for (const [name, raw] of Object.entries(JSON.parse(readFileSync(new URL(`../fixtures/${f}`, import.meta.url), 'utf8')) as Record<string, SaveGame>).filter(([, x]) => x.mission.finished)) { s.dispose(); const old = parseSave(raw)!; s = await Simulation.create(old.characterId, {}, old); run(s, 6); expect(s.scene.current, `${name}: nothing plays once it is over`).toBeNull(); }
  });
  it('leaves somebody alone who is reading the register behind a wall', async () => { s = await makeSim('aditya'); s.player.teleport(7.5, 97.4); run(s, 4); expect(s.scene.current).toBeNull(); expect(s.scene.played('gate')).toBe(false); });
  it('never talks over a fight', async () => { s = await makeSim('aditya'); s.player.teleport(1, 104); run(s, 2); expect(s.scene.current).not.toBeNull(); Object.defineProperty(s.combat, 'contact', { value: true }); run(s, 0.1); expect(s.scene.current).toBeNull(); });
});

describe('the three clues', () => {
  it('are asked for by nobody', () => {
    const goals = JSON.stringify([MISSION_01, readFileSync('src/data/missions/mission01Story.ts', 'utf8'), readFileSync('src/data/dialogue/living.ts', 'utf8')]);
    for (const [object, intel] of Object.entries(CLUES)) { expect(FOUND_AT[object]).toEqual([intel]); expect(INTEL[intel].text.length).toBeGreaterThan(20); expect(VERDICT[intel], 'no report waits for it').toBeUndefined(); expect(goals).not.toContain(object); expect(goals).not.toContain(intel); }
    const text = (id: string) => DIALOGUE[id]({ player: 'aditya', playerName: '', officerName: '', squadName: '', objective: null, flags: new Set() }).map((l) => l.text).join(' '); expect(text('relay_sign')).toContain('KEY OUT BEFORE SH'); expect(text('generator_tag')).toContain('HW 07'); expect(text('gate_register')).toMatch(/staff car from Sector.*same hand/);
  });
  it('are only looked at and never walked into', () => { const b = new StructureBuilder(); dressClues(b, getTerrain()); expect(b.colliders).toEqual([]); expect(b.doors).toEqual([]); expect(b.signs.map((x) => x.style)).toEqual(['register', 'enamel', 'tag']); });
  it.each([['gate_register', 7.5, 97.4], ['relay_sign', 108, -106.6], ['generator_tag', 49.2, -35.6]] as const)('%s can be read, is remembered, and moves no objective', async (id, x, z) => {
    s = await makeSim('nandita'); s.player.teleport(x, z); run(s, 0.4); expect(look(id)).toBe(id); const before = s.mission.serialize(), i = s.beginInteraction()!; for (const l of i.lines) s.hear(l, i.target); s.endInteraction(i.target); run(s, 1);
    expect(s.story.has(CLUES[id])).toBe(true); expect(s.mission.serialize()).toEqual(before); expect(s.story.unreported()).toEqual([]); const g = parseSave(JSON.parse(JSON.stringify(s.serialize())))!; expect(g.world!.intel).toContain(CLUES[id]);
  });
  it('leaves the generator switch exactly as easy to reach as it was', async () => {
    s = await makeSim('aditya'); const g = s.interaction.get('junction_generator')!, tag = s.interaction.get('generator_tag')!; let reach = 0;
    for (const d of [1.2, 1.5, 1.8]) for (let a = 0; a < 12; a++) { const an = (a * Math.PI) / 6; s.player.teleport(g.x + Math.cos(an) * d, g.z + Math.sin(an) * d); run(s, 0.2); tag.disabled = true; const without = look('junction_generator'); tag.disabled = false; expect(look('junction_generator'), `${d} m, ${a}`).toBe(without); if (without === 'junction_generator') reach++; }
    expect(reach).toBeGreaterThan(12);
  });
});
