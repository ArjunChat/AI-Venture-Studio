import { describe, it } from 'vitest';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { type Campaign, playCampaign } from './matrixRun';

const ALL: [CharacterId, string, Campaign][] = [
  ['nandita', 'shuts the door and is hurt on the way out', { three: { way: 'tube' }, four: { shelter: /school/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'road', chain: 'round', warn: /Switch/, works: 'crew' }, six: { finale: 'close', by: 'me' }, instead: 'leave', ends: { ending: 'C', flood: false, people: 'safe', door: 'hurt' }, coda: 'coda_valley' }],
  ['nandita', 'leaves, and the town is reached in time', { three: { way: 'tube' }, four: { shelter: /school/, truth: /lake above/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'road', chain: 'round', warn: /Switch/, works: 'crew' }, six: { finale: 'leave' }, instead: 'close', ends: { ending: 'C', flood: true, people: 'moved', door: null }, coda: 'coda_buried' }],
  ['rohan', 'lets the lake down slowly', { three: { way: 'tube', optional: true }, four: { shelter: /threshing/, guard: /cannot spare/, road: 'terraces' }, five: { show: /Show/, way: 'road', chain: 'round', works: 'certificate' }, six: { finale: 'release' }, instead: 'leave', ends: { ending: 'A', flood: false, people: 'safe', door: null }, coda: 'coda_valley' }],
];
describe('a campaign from the first step to the last word', () => { it.each(ALL)('%s %s', async (who, name, c) => playCampaign(who, name, c), 240_000); });
