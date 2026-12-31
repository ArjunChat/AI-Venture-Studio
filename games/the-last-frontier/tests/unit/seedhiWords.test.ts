import { describe, expect, it } from 'vitest';
import { POINT_OF_NO_RETURN } from '../../src/data/missions/mission05Package';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { checkWords } from './words';

describe('what is said below the Cold Stair', () => { it.each(['aditya', 'nandita', 'rohan', 'vikram'] as CharacterId[])('works for %s, whatever is known and decided', async (who) => { expect(await checkWords(POINT_OF_NO_RETURN, who)).toBeGreaterThan(300); }, 60000); });
