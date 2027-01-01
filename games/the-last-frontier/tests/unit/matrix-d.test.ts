import { describe, it } from 'vitest';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { type Campaign, playCampaign } from './matrixRun';

const ALL: [CharacterId, string, Campaign][] = [
  ['vikram', 'lets the lake down slowly', { three: { way: 'tube', water: 'archive' }, four: { shelter: /school/, guard: /cannot spare/, road: 'terraces' }, five: { show: /Show/, way: 'road', chain: 'round', works: 'crew' }, six: { finale: 'release' }, instead: 'leave', ends: { ending: 'A', flood: false, people: 'safe', door: null }, coda: 'coda_valley' }],
  ['vikram', 'holds the door', { three: { way: 'tube' }, four: { shelter: /threshing/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'gallery', works: 'certificate' }, six: { finale: 'hold' }, instead: 'leave', ends: { ending: 'B', flood: false, people: 'safe', door: null }, coda: 'coda_valley' }],
  ['vikram', 'lets the lake out over a gallery', { three: { way: 'tube', water: 'archive' }, four: { shelter: /school/, truth: /precaution/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'road', chain: 'round', warn: /Switch/, works: 'crew' }, six: { finale: 'release', press: /I will do it/ }, instead: 'leave', ends: { ending: 'C', flood: true, people: 'late', door: null }, coda: 'coda_buried' }],
];
describe('a campaign from the first step to the last word', () => { it.each(ALL)('%s %s', async (who, name, c) => playCampaign(who, name, c), 240_000); });
