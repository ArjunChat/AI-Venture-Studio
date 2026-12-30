import { describe, expect, it } from 'vitest';
import { LINES_OF_TRUST } from '../../src/data/missions/mission04Package';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { checkWords } from './words';

describe('what is said in Devgarh', () => { it.each(['aditya', 'nandita', 'rohan', 'vikram'] as CharacterId[])('works for %s, whatever is known and decided', async (who) => { expect(await checkWords(LINES_OF_TRUST, who)).toBeGreaterThan(400); }, 60000); });
