import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { Simulation } from '../../src/game/core/Simulation';
import { parseSave } from '../../src/game/save/SaveManager';
import { face, run } from './helpers';

/** Written by the released code of each version (0.1.0 to 0.4.0), not by hand: mission step 6, outpost, after a careful briefing. */
const OLD = JSON.parse(readFileSync(new URL('../fixtures/old-saves.json', import.meta.url), 'utf8')) as Record<string, { characterId: CharacterId; player: { x: number; z: number }; playSeconds: number }>;
describe('saves made by earlier versions', () => {
  it('cover every version and every character', () => expect(Object.keys(OLD)).toHaveLength(16));
  it.each(Object.keys(OLD))('%s loads, remembers, can be finished and saved again', async (name) => {
    const raw = OLD[name], save = parseSave(raw)!; expect(save).not.toBeNull(); expect(save.world).toBeUndefined(); const s = await Simulation.create(raw.characterId, {}, save); run(s, 0.5);
    expect(s.narrative.player).toBe(raw.characterId); expect(s.mission.current?.id).toBe('locate_comms'); expect(Math.hypot(s.player.pos.x - raw.player.x, s.player.pos.z - raw.player.z)).toBeLessThan(0.5); expect(s.combat.squad.members).toHaveLength(2); expect(s.playSeconds).toBeGreaterThan(raw.playSeconds);
    expect(s.story.decided('first_question')).toBe('civilians'); expect(s.story.decided('approach')).toBe('quiet'); for (const m of s.combat.squad.members) expect(s.story.world.minds[m.who].knows('chose_quiet')).toBe(true);
    s.player.teleport(92, -103); run(s, 0.3); expect(s.mission.current?.id).toBe('complete'); s.player.teleport(113.2, -106.9); run(s, 0.4); face(s, 113.4, -108.5); const i = s.beginInteraction()!; expect(i.target.id).toBe('relay_console'); for (const l of i.lines) s.hear(l, i.target); s.endInteraction(i.target); run(s, 1); expect(s.mission.finished).toBe(true); expect(s.story.did('relay_reached')).toBe(true);
    const again = parseSave(JSON.parse(JSON.stringify(s.serialize())))!; const r = await Simulation.create(raw.characterId, {}, again); expect(r.mission.finished).toBe(true); expect(r.story.serialize()).toEqual(again.world); r.dispose(); s.dispose();
  });
});
