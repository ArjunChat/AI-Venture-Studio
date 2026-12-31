import { describe, expect, it } from 'vitest';
import { THE_LAST_FRONTIER } from '../../src/data/missions/mission06Package';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { checkWords } from './words';

describe('what is said above Devgarh', () => { it.each(['aditya', 'nandita', 'rohan', 'vikram'] as CharacterId[])('works for %s, whatever is known and decided', async (who) => { expect(await checkWords(THE_LAST_FRONTIER, who)).toBeGreaterThan(300); }, 60000); });
