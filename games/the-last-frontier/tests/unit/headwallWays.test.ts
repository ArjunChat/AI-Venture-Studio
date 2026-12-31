import { afterEach, describe, expect, it } from 'vitest';
import { outcomeOf } from '../../src/data/campaign/rules';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { Past } from './devgarhRun';
import { BEST, playHeadwall, SPRUNG, startHeadwall, WORST, type Plan6 } from './headwallRun';
import type { MissionRun } from './missionRun';

let r: MissionRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const blind: Past = { ...BEST, decided: { ...BEST.decided, drawing: 'withheld' } }, alone: Past = { ...WORST, has: ['the_lake'] };
const ways: [string, CharacterId, Past, Plan6, Partial<NonNullable<ReturnType<typeof outcomeOf>>>][] = [
  ['lets the lake out over rock', 'rohan', BEST, { finale: 'release', optional: true }, { ending: 'A', flood: false, door: null, people: 'safe' }],
  ['lets the lake out over a gallery', 'aditya', { ...blind, decided: { ...blind.decided, shelter: 'school' } }, { finale: 'release', press: /I will do it/ }, { ending: 'C', flood: true, people: 'moved' }],
  ['holds the door and takes the weight off it', 'nandita', BEST, { finale: 'hold', optional: true, lamp: /Leave it/ }, { ending: 'B', flood: false }],
  ['closes the door and climbs out over ice', 'vikram', SPRUNG, { finale: 'close', by: 'me', optional: true }, { ending: 'C', flood: false, door: 'hurt' }],
  ['closes the door and walks out by a shaft that was found', 'aditya', { ...SPRUNG, has: [...SPRUNG.has!, 'shaft'] }, { finale: 'close', by: 'me' }, { ending: 'C', door: 'walked' }],
  ['closes the door, and there is no way out', 'rohan', alone, { finale: 'close', by: 'me' }, { ending: 'C', door: 'lost' }],
  ['lets somebody else close it, and waits at the top', 'rohan', SPRUNG, { finale: 'close', by: /Vikram|Rawat/ }, { ending: 'C', door: 'hurt' }],
  ['lets somebody else close it, and hears them knock', 'nandita', alone, { finale: 'close', by: /Rohan|Deshmukh/ }, { ending: 'C', door: 'lost' }],
  ['leaves, and nobody has been told', 'vikram', alone, { finale: 'leave', optional: true }, { ending: 'C', flood: true, people: 'lost' }],
  ['leaves, and everybody is above the water', 'nandita', BEST, { finale: 'leave' }, { ending: 'C', flood: true, people: 'safe' }],
];
describe('the last hour', () => {
  it.each(ways)('%s', async (_, who, past, plan, want) => {
    r = await startHeadwall(who, past); playHeadwall(r, plan); expect(r.completed).toBe(true); expect(r.goal).toBe(null); const { s } = r, out = outcomeOf(s.story)!; expect(out).toMatchObject(want);
    const c = s.serialize().campaign; expect(c.ending).toBe(out.ending); const w = s.story.decided('door_by') as CharacterId | undefined; if (w && out.door !== 'walked') expect(c.people[w]).toBe(out.door); if (out.door !== 'lost') expect(Object.values(c.people)).not.toContain('lost');
    if (plan.optional) for (const id of ['m6_call', 'm6_names', 'm6_lamp', 'm6_goodbye']) expect(s.mission.optionalState(id), id).toBe('done');
  }, 90000);
});
