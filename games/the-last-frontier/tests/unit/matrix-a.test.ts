import { describe, it } from 'vitest';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { type Campaign, playCampaign } from './matrixRun';

// Together with wholeCampaign.test.ts every character reaches every ending. Split over several files so that Vitest runs them side by side.
const ALL: [CharacterId, string, Campaign][] = [
  ['aditya', 'holds the door', { two: { dar: /./ }, three: { way: 'shaft' }, four: { shelter: /threshing/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'road', chain: 'round', works: 'crew' }, six: { finale: 'hold' }, instead: 'leave', ends: { ending: 'B', flood: false, people: 'safe', door: null }, coda: 'coda_valley' }],
  ['aditya', 'shuts the door and walks out by the shaft', { three: { way: 'tube', up: 'shaft', optional: true }, four: { shelter: /school/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'road', chain: 'round', warn: /Switch/, works: 'certificate' }, six: { finale: 'close', by: 'me' }, instead: 'leave', ends: { ending: 'C', flood: false, people: 'safe', door: 'walked' }, coda: 'coda_valley' }],
  ['nandita', 'lets the lake down slowly', { three: { way: 'tube', optional: true }, four: { shelter: /school/, guard: /cannot spare/, road: 'terraces' }, five: { show: /Show/, way: 'road', chain: 'round', works: 'crew' }, six: { finale: 'release' }, instead: 'hold', ends: { ending: 'A', flood: false, people: 'safe', door: null }, coda: 'coda_valley' }],
];
describe('a campaign from the first step to the last word', () => { it.each(ALL)('%s %s', async (who, name, c) => playCampaign(who, name, c), 240_000); });
