import { describe, expect, it } from 'vitest';
import { FORGOTTEN_STATION } from '../../src/data/missions/mission03Package';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { checkWords } from './words';

describe('what is said in the station', () => { it.each(['aditya', 'nandita', 'rohan', 'vikram'] as CharacterId[])('works for %s, whatever is known and decided', async (who) => { expect(await checkWords(FORGOTTEN_STATION, who)).toBeGreaterThan(400); }, 60000); });
