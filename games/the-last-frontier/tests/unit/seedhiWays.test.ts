import { afterEach, describe, expect, it } from 'vitest';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { MissionRun } from './missionRun';
import { NARROW, OPEN, playSeedhi, startSeedhi, type Plan5 } from './seedhiRun';
import type { Past } from './devgarhRun';

let r: MissionRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const ways: [string, CharacterId, Past, Plan5, Record<string, string | undefined>][] = [
  ['through the hill, with the drawing shown and the old line', 'rohan', OPEN, { show: /Show/, way: 'gallery', optional: true, warn: /handle/, works: 'crew' }, { way_up: 'gallery', drawing: 'shown', warning: 'line', works: 'crew' }],
  ['up the Cold Stair, silent, and for the certificate', 'nandita', OPEN, { show: /Keep/, way: 'stair', warn: /We cannot/, works: 'certificate' }, { way_up: 'stair', drawing: 'withheld', warning: 'silent', works: 'certificate' }],
  ['by the road and with the siren', 'aditya', OPEN, { way: 'road', chain: /three times/, optional: true, gate: /Sanyal/, warn: /Switch/, works: 'crew' }, { way_up: 'road', chain: 'talked', camp: 'talked', mouth: 'passed', warning: 'opened', drawing: 'withheld' }],
  ['round the chain, with next to nothing', 'rohan', NARROW, { way: 'road', chain: 'round', lamp: true, warn: /Switch/, works: 'certificate' }, { way_up: 'road', chain: 'unseen', warning: 'opened', works: 'certificate', drawing: undefined }],
];
describe('Mission 05 from end to end', () => {
  it.each(ways)('%s, as %s', async (_, who, past, plan, want) => {
    r = await startSeedhi(who, past); playSeedhi(r, plan); expect(r.completed).toBe(true);
    for (const [k, v] of Object.entries(want)) expect(r.s.story.decided(k as never), k).toBe(v);
  }, 90000);
});
