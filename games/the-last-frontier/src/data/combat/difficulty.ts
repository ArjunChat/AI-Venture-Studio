export type DifficultyId = 'recruit' | 'regular' | 'veteran';
/** Every number an encounter is balanced with, apart from the weapons themselves. */
export interface Difficulty {
  id: DifficultyId; label: string; note: string;
  playerHealth: { max: number; regenDelay: number; regenRate: number }; squadHealth: number; enemyHealth: number;
  /** Multiplier on damage the task force takes, and on squad damage dealt. */ incoming: number; squadDamage: number;
  /** Cone half-angle of an average enemy shot, degrees. Bigger misses more. */ enemySpread: number;
  /** Seconds between recognising somebody and opening fire. */ reaction: number;
  /** Multipliers on how quickly sight builds awareness, how far things are heard, and enemy walking speed. */ sight: number; hearing: number; speed: number;
  /** Seconds before a new contact is shared, and before the search is given up. */ callDelay: number; searchFor: number;
  /** How many opponents may shoot at the same moment. */ attackers: number;
}
export const DIFFICULTY: Record<DifficultyId, Difficulty> = {
  recruit: { id: 'recruit', label: 'Recruit', note: 'Slower, less accurate opponents and quick recovery. For the story.', playerHealth: { max: 130, regenDelay: 4, regenRate: 12 }, squadHealth: 150, enemyHealth: 80, incoming: 0.55, squadDamage: 1.1, enemySpread: 4.4, reaction: 1.7, sight: 0.6, hearing: 0.75, speed: 0.92, callDelay: 3.2, searchFor: 14, attackers: 1 },
  regular: { id: 'regular', label: 'Regular', note: 'The intended balance. Cover matters.', playerHealth: { max: 100, regenDelay: 6, regenRate: 6 }, squadHealth: 120, enemyHealth: 100, incoming: 0.85, squadDamage: 0.8, enemySpread: 3.1, reaction: 1.1, sight: 1, hearing: 1, speed: 1, callDelay: 2, searchFor: 22, attackers: 2 },
  veteran: { id: 'veteran', label: 'Veteran', note: 'Alert opponents and little margin for error.', playerHealth: { max: 100, regenDelay: 9, regenRate: 3.5 }, squadHealth: 100, enemyHealth: 110, incoming: 1.2, squadDamage: 0.65, enemySpread: 2.2, reaction: 0.75, sight: 1.35, hearing: 1.2, speed: 1.08, callDelay: 1.3, searchFor: 32, attackers: 3 },
};
export const isDifficulty = (v: unknown): v is DifficultyId => typeof v === 'string' && v in DIFFICULTY;
