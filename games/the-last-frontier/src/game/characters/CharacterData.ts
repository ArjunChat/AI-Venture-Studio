export type CharacterId = 'aditya' | 'nandita' | 'rohan' | 'vikram';
export type AttributeKey = 'leadership' | 'fieldcraft' | 'intelligence' | 'endurance';

/** Reserved for Stage 2; persisted now so saves stay compatible. */
export interface Customization { uniform: string }

export interface CharacterData {
  id: CharacterId; name: string; rank: string; shortRank: string; callsign: string; age: number; role: string; gender: 'm' | 'f';
  personality: string[]; biography: string; campaign: string; quote: string;
  attributes: Record<AttributeKey, number>;
  /** File stem under public/assets/characters. */
  model: string;
  customization: Customization;
}

import { CHARACTERS } from '../../data/characters/characters';

export const isCharacterId = (v: unknown): v is CharacterId => CHARACTERS.some((c) => c.id === v);
export const getCharacter = (id: CharacterId) => CHARACTERS.find((c) => c.id === id)!;
export const displayName = (c: CharacterData) => `${c.rank} ${c.name}`;
