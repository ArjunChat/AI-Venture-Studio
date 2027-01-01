import { describe, it } from 'vitest';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { type Campaign, playCampaign } from './matrixRun';

const ALL: [CharacterId, string, Campaign][] = [
  ['rohan', 'holds the door', { three: { way: 'tube' }, four: { shelter: /school/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'road', chain: 'round', works: 'crew' }, six: { finale: 'hold' }, instead: 'leave', ends: { ending: 'B', flood: false, people: 'safe', door: null }, coda: 'coda_valley' }],
  ['rohan', 'leaves, and nobody had been told', { three: { way: 'bolt', stanzin: /Relieve/, pant: /arrest/, water: 'archive' }, four: { answer: /^Yes/, truth: /precaution/, guard: /cannot spare/, road: 'terraces' }, five: { way: 'road', chain: 'round', works: 'crew', warn: /We cannot/ }, six: { finale: 'leave' }, instead: 'close', ends: { ending: 'C', flood: true, people: 'lost', door: null }, coda: 'coda_buried' }],
];
describe('a campaign from the first step to the last word', () => { it.each(ALL)('%s %s', async (who, name, c) => playCampaign(who, name, c), 240_000); });
