import type { CharacterId } from '../../game/characters/CharacterData';
import type { Expression } from '../../game/characters/FaceController';

/** Everybody who can remember something. The player's own character is one of them but is never asked for an opinion. */
export type PersonId = CharacterId | 'sentry' | 'signaller' | 'elder';
export const PEOPLE: PersonId[] = ['aditya', 'nandita', 'rohan', 'vikram', 'sentry', 'signaller', 'elder'];

/** Something that happened and that people may hold an opinion about. */
export const STORY_EVENTS = [
  'asked_evacuation', 'asked_kestrel', 'asked_civilians', 'chose_quiet', 'chose_quick', 'plates_done',
  'heard_elder', 'promised_elder', 'pressed_elder', 'warned_elder', 'word_kept', 'aimed_at_elder', 'made_peace',
  'kestrel_trace', 'list_read', 'crew_unseen', 'crew_seen', 'crew_fought', 'crew_passed',
  'helped_up', 'left_waiting', 'squad_helped', 'gunfire', 'backed_caution', 'backed_action', 'men_treated', 'men_left',
  'shared_find', 'kept_quiet', 'relay_reached', 'told_officer', 'told_squad', 'told_nobody',
] as const;
export type StoryEventId = (typeof STORY_EVENTS)[number];
export const MOODS = ['neutral', 'focused', 'concerned', 'angry', 'sad', 'confident', 'surprised', 'determined'] as const satisfies readonly Expression[];

export interface Opinion { /** Change in trust. */ trust: number; mood: Expression; /** 0 to 1. */ strength: number }
const o = (trust: number, mood: Expression, strength = 0.6): Opinion => ({ trust, mood, strength });

export interface Temper {
  /** Trust before anything has happened, -100 to 100. */ start: number; /** How fast a mood fades: 1 is average, less holds on longer. */ settles: number;
  /** What this person makes of each event. Missing means it leaves them cold. */ opinions: Partial<Record<StoryEventId, Opinion>>;
}
/** The same event, seven judgements. This table is where the characters differ; no code knows their names. */
export const TEMPER: Record<PersonId, Temper> = {
  // Command: people first, then the mission, then the clock.
  aditya: { start: 14, settles: 1.3, opinions: {
    asked_civilians: o(7, 'confident'), asked_evacuation: o(3, 'focused'), chose_quiet: o(6, 'confident', 0.4), chose_quick: o(-3, 'concerned', 0.4), promised_elder: o(4, 'concerned', 0.5), warned_elder: o(6, 'confident'), pressed_elder: o(-4, 'concerned'), word_kept: o(9, 'confident'), aimed_at_elder: o(-16, 'angry', 0.9),
    crew_unseen: o(10, 'confident'), crew_seen: o(1, 'focused'), crew_fought: o(-8, 'concerned', 0.8), crew_passed: o(3, 'focused'), helped_up: o(9, 'confident'), left_waiting: o(-9, 'concerned'), squad_helped: o(3, 'confident', 0.4), men_treated: o(9, 'confident'), men_left: o(-7, 'concerned'), shared_find: o(6, 'focused'), kept_quiet: o(-7, 'concerned'), relay_reached: o(5, 'determined'), told_officer: o(5, 'focused'), told_squad: o(3, 'focused'), told_nobody: o(-10, 'concerned', 0.8) } },
  // Intelligence: evidence, and who is keeping it from whom.
  nandita: { start: 4, settles: 1, opinions: {
    asked_evacuation: o(7, 'confident'), asked_kestrel: o(4, 'sad', 0.5), heard_elder: o(5, 'focused'), promised_elder: o(-2, 'concerned', 0.4), warned_elder: o(3, 'neutral'), pressed_elder: o(-3, 'concerned'), word_kept: o(5, 'confident'), aimed_at_elder: o(-14, 'angry', 0.8), kestrel_trace: o(6, 'focused'), list_read: o(10, 'determined'),
    crew_unseen: o(12, 'confident'), crew_seen: o(-2, 'concerned'), crew_fought: o(-10, 'angry', 0.6), crew_passed: o(-4, 'concerned', 0.5), men_treated: o(6, 'focused'), men_left: o(-4, 'concerned'), shared_find: o(11, 'confident'), kept_quiet: o(-13, 'angry', 0.6), relay_reached: o(6, 'determined'), told_officer: o(12, 'determined'), told_squad: o(-6, 'concerned', 0.7), told_nobody: o(-14, 'angry', 0.7) } },
  // First field command in waiting: Kestrel, courage, and being taken seriously.
  rohan: { start: 10, settles: 0.7, opinions: {
    asked_kestrel: o(10, 'determined'), asked_civilians: o(2, 'focused'), chose_quiet: o(-2, 'concerned', 0.4), chose_quick: o(8, 'confident'), plates_done: o(4, 'confident'), promised_elder: o(6, 'determined'), pressed_elder: o(-2, 'concerned'), word_kept: o(7, 'confident'), aimed_at_elder: o(-9, 'surprised', 0.8), kestrel_trace: o(10, 'sad', 0.9), list_read: o(4, 'angry', 0.6),
    crew_unseen: o(3, 'surprised', 0.5), crew_seen: o(3, 'determined'), crew_fought: o(4, 'concerned', 0.9), crew_passed: o(-8, 'angry', 0.6), helped_up: o(14, 'confident'), left_waiting: o(-12, 'sad'), squad_helped: o(7, 'confident'), men_treated: o(3, 'concerned', 0.5), men_left: o(-2, 'sad', 0.5), shared_find: o(5, 'focused'), kept_quiet: o(-9, 'angry', 0.5), relay_reached: o(8, 'determined'), told_officer: o(-4, 'concerned', 0.6), told_squad: o(12, 'determined'), told_nobody: o(-15, 'angry', 0.8) } },
  // Twenty-six years of walking home: patience, ground, and the valley's people.
  vikram: { start: 8, settles: 1.1, opinions: {
    asked_civilians: o(9, 'confident'), chose_quiet: o(8, 'confident'), chose_quick: o(-5, 'concerned', 0.5), plates_done: o(2, 'neutral'), heard_elder: o(7, 'confident'), promised_elder: o(8, 'concerned', 0.5), warned_elder: o(9, 'confident'), pressed_elder: o(-10, 'angry', 0.5), word_kept: o(16, 'confident'), aimed_at_elder: o(-28, 'angry', 1), kestrel_trace: o(3, 'focused'), list_read: o(3, 'concerned'),
    crew_unseen: o(12, 'confident'), crew_seen: o(2, 'focused'), crew_fought: o(-7, 'sad', 0.7), crew_passed: o(5, 'neutral'), helped_up: o(8, 'confident'), left_waiting: o(-6, 'concerned', 0.4), squad_helped: o(5, 'confident', 0.5), men_treated: o(8, 'confident', 0.5), men_left: o(-9, 'sad'), shared_find: o(4, 'focused'), kept_quiet: o(-3, 'concerned', 0.4), relay_reached: o(4, 'concerned'), told_officer: o(1, 'concerned', 0.4), told_squad: o(8, 'determined'), told_nobody: o(-8, 'concerned') } },
  sentry: { start: 6, settles: 1, opinions: { plates_done: o(3, 'confident', 0.4), gunfire: o(0, 'determined', 0.9), crew_fought: o(2, 'determined'), relay_reached: o(6, 'confident'), asked_civilians: o(2, 'neutral') } },
  signaller: { start: 2, settles: 0.8, opinions: { gunfire: o(0, 'surprised', 0.9), relay_reached: o(12, 'confident'), shared_find: o(9, 'confident'), kept_quiet: o(-6, 'sad', 0.5), list_read: o(4, 'surprised') } },
  elder: { start: -8, settles: 0.6, opinions: { heard_elder: o(14, 'neutral'), promised_elder: o(12, 'concerned', 0.5), warned_elder: o(10, 'confident', 0.5), pressed_elder: o(-10, 'angry', 0.5), word_kept: o(34, 'sad', 0.8), made_peace: o(16, 'neutral', 0.4), aimed_at_elder: o(-40, 'angry', 1), gunfire: o(-8, 'concerned', 1), crew_fought: o(-4, 'concerned') } },
};

/** How a pair in the task force stands with each other before the first step. Read both ways. */
export const REGARD: Record<string, number> = { 'aditya|nandita': 20, 'aditya|rohan': 5, 'aditya|vikram': 35, 'nandita|rohan': -5, 'nandita|vikram': 10, 'rohan|vikram': 12 };
export const pair = (a: string, b: string) => [a, b].sort().join('|');

/** Trust in words. The game never shows a number. */
export type Band = 'cold' | 'wary' | 'steady' | 'firm' | 'close';
export const band = (t: number): Band => (t < -25 ? 'cold' : t < 0 ? 'wary' : t < 26 ? 'steady' : t < 52 ? 'firm' : 'close');
const MIDDLE: Record<Band, number> = { cold: -62.5, wary: -12.5, steady: 13, firm: 39, close: 76 };
/** Trust between two missions: a third of the way to the middle of its band, so nobody changes their mind about the player overnight. */
export const settle = (t: number) => t + (MIDDLE[band(t)] - t) / 3;
