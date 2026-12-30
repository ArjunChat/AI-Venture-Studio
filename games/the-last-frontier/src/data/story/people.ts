import type { CharacterId } from '../../game/characters/CharacterData';
import type { Expression } from '../../game/characters/FaceController';

/** Everybody who can remember something. The player's own character is one of them but is never asked for an opinion. */
export type PersonId = CharacterId | 'sentry' | 'signaller' | 'elder' | 'sanyal' | 'dar' | 'karan' | 'pema' | 'gonbo';
export const PEOPLE: PersonId[] = ['aditya', 'nandita', 'rohan', 'vikram', 'sentry', 'signaller', 'elder', 'sanyal', 'dar', 'karan', 'pema', 'gonbo'];
/** Those who come into the story after Mission 01. A save mentions them once they know something. */
export const LATER: PersonId[] = ['sanyal', 'dar', 'karan', 'pema', 'gonbo'];
/** Names of those who are not one of the four. */
export const NAMES: Record<Exclude<PersonId, CharacterId>, string> = { sentry: 'Naik Harpreet Sodhi', signaller: 'Stanzin Wangdus', elder: 'Dhanraj Negi', sanyal: 'Lt Col Devika Sanyal', dar: 'Havildar Yusuf Dar', karan: 'Naik Karan Thapa', pema: 'Pema Lhamo', gonbo: 'Gonbo' };

/** Something that happened and that people may hold an opinion about. */
export const STORY_EVENTS = [
  'asked_evacuation', 'asked_kestrel', 'asked_civilians', 'chose_quiet', 'chose_quick', 'plates_done',
  'heard_elder', 'promised_elder', 'pressed_elder', 'warned_elder', 'word_kept', 'aimed_at_elder', 'made_peace',
  'kestrel_trace', 'list_read', 'crew_unseen', 'crew_seen', 'crew_fought', 'crew_passed',
  'helped_up', 'left_waiting', 'squad_helped', 'gunfire', 'backed_caution', 'backed_action', 'men_treated', 'men_left',
  'shared_find', 'kept_quiet', 'relay_reached', 'told_officer', 'told_squad', 'told_nobody',
  // Mission 02
  'camp_read', 'judged_willing', 'judged_taken', 'judged_open', 'tape_heard', 'sent_now', 'sent_held',
  'searchers_unseen', 'searchers_talked', 'searchers_seen', 'searchers_fought', 'searchers_passed', 'yard_unseen', 'yard_talked', 'yard_seen', 'yard_fought', 'yard_passed',
  'karan_helped', 'karan_pressed', 'karan_heard', 'told_sanyal', 'guarded_sanyal', 'battery_out', 'battery_argued', 'dar_heard', 'dar_called', 'dar_clinic', 'dar_sheltered', 'gonbo_heard', 'aimed_at_villager', 'first_shot',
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
    crew_unseen: o(10, 'confident'), crew_seen: o(1, 'focused'), crew_fought: o(-8, 'concerned', 0.8), crew_passed: o(3, 'focused'), helped_up: o(9, 'confident'), left_waiting: o(-9, 'concerned'), squad_helped: o(3, 'confident', 0.4), men_treated: o(9, 'confident'), men_left: o(-7, 'concerned'), shared_find: o(6, 'focused'), kept_quiet: o(-7, 'concerned'), relay_reached: o(5, 'determined'), told_officer: o(5, 'focused'), told_squad: o(3, 'focused'), told_nobody: o(-10, 'concerned', 0.8),
    judged_willing: o(3, 'focused'), judged_taken: o(-1, 'concerned', 0.4), judged_open: o(4, 'focused', 0.4), sent_now: o(3, 'determined'), sent_held: o(2, 'concerned', 0.5), searchers_unseen: o(8, 'confident'), searchers_talked: o(12, 'confident'), searchers_seen: o(0, 'concerned'), searchers_fought: o(-9, 'concerned', 0.8), yard_unseen: o(8, 'confident'), yard_talked: o(14, 'confident'), yard_seen: o(-1, 'concerned'), yard_fought: o(-10, 'concerned', 0.8), karan_helped: o(7, 'confident'), karan_pressed: o(-8, 'concerned'), told_sanyal: o(4, 'focused'), guarded_sanyal: o(-2, 'concerned'), battery_out: o(3, 'neutral'), dar_called: o(-7, 'concerned'), dar_clinic: o(4, 'focused'), dar_sheltered: o(7, 'confident'), aimed_at_villager: o(-16, 'angry', 0.9), first_shot: o(2, 'determined', 0.8) } },
  // Intelligence: evidence, and who is keeping it from whom.
  nandita: { start: 4, settles: 1, opinions: {
    asked_evacuation: o(7, 'confident'), asked_kestrel: o(4, 'sad', 0.5), heard_elder: o(5, 'focused'), promised_elder: o(-2, 'concerned', 0.4), warned_elder: o(3, 'neutral'), pressed_elder: o(-3, 'concerned'), word_kept: o(5, 'confident'), aimed_at_elder: o(-14, 'angry', 0.8), kestrel_trace: o(6, 'focused'), list_read: o(10, 'determined'),
    crew_unseen: o(12, 'confident'), crew_seen: o(-2, 'concerned'), crew_fought: o(-10, 'angry', 0.6), crew_passed: o(-4, 'concerned', 0.5), men_treated: o(6, 'focused'), men_left: o(-4, 'concerned'), shared_find: o(11, 'confident'), kept_quiet: o(-13, 'angry', 0.6), relay_reached: o(6, 'determined'), told_officer: o(12, 'determined'), told_squad: o(-6, 'concerned', 0.7), told_nobody: o(-14, 'angry', 0.7),
    judged_willing: o(6, 'focused'), judged_taken: o(-4, 'concerned', 0.4), judged_open: o(5, 'focused'), tape_heard: o(4, 'determined', 0.8), sent_now: o(-4, 'concerned'), sent_held: o(8, 'focused'), searchers_unseen: o(9, 'confident'), searchers_talked: o(11, 'confident'), searchers_seen: o(-3, 'concerned'), searchers_fought: o(-9, 'angry', 0.5), yard_unseen: o(9, 'confident'), yard_talked: o(9, 'confident'), yard_fought: o(-9, 'concerned', 0.7), karan_helped: o(3, 'focused'), karan_pressed: o(-2, 'concerned'), told_sanyal: o(3, 'neutral', 0.4), guarded_sanyal: o(5, 'concerned', 0.7), battery_out: o(3, 'focused'), dar_called: o(-9, 'concerned'), dar_clinic: o(-2, 'concerned', 0.5), dar_sheltered: o(10, 'determined'), aimed_at_villager: o(-14, 'angry', 0.8), first_shot: o(3, 'determined', 0.8) } },
  // First field command in waiting: Kestrel, courage, and being taken seriously.
  rohan: { start: 10, settles: 0.7, opinions: {
    asked_kestrel: o(10, 'determined'), asked_civilians: o(2, 'focused'), chose_quiet: o(-2, 'concerned', 0.4), chose_quick: o(8, 'confident'), plates_done: o(4, 'confident'), promised_elder: o(6, 'determined'), pressed_elder: o(-2, 'concerned'), word_kept: o(7, 'confident'), aimed_at_elder: o(-9, 'surprised', 0.8), kestrel_trace: o(10, 'sad', 0.9), list_read: o(4, 'angry', 0.6),
    crew_unseen: o(3, 'surprised', 0.5), crew_seen: o(3, 'determined'), crew_fought: o(4, 'concerned', 0.9), crew_passed: o(-8, 'angry', 0.6), helped_up: o(14, 'confident'), left_waiting: o(-12, 'sad'), squad_helped: o(7, 'confident'), men_treated: o(3, 'concerned', 0.5), men_left: o(-2, 'sad', 0.5), shared_find: o(5, 'focused'), kept_quiet: o(-9, 'angry', 0.5), relay_reached: o(8, 'determined'), told_officer: o(-4, 'concerned', 0.6), told_squad: o(12, 'determined'), told_nobody: o(-15, 'angry', 0.8),
    camp_read: o(3, 'sad', 0.6), judged_willing: o(-2, 'sad', 0.7), judged_taken: o(5, 'angry', 0.6), judged_open: o(1, 'concerned', 0.4), tape_heard: o(5, 'determined', 0.9), sent_now: o(7, 'determined'), sent_held: o(-5, 'concerned'), searchers_unseen: o(4, 'confident'), searchers_talked: o(9, 'surprised'), searchers_seen: o(1, 'focused'), searchers_fought: o(-1, 'concerned', 0.9), searchers_passed: o(-3, 'concerned', 0.4), yard_unseen: o(5, 'confident'), yard_talked: o(8, 'surprised'), yard_seen: o(1, 'determined'), yard_fought: o(-3, 'sad', 0.9), karan_helped: o(10, 'confident'), karan_pressed: o(-6, 'concerned'), told_sanyal: o(4, 'confident'), guarded_sanyal: o(-3, 'concerned'), battery_argued: o(-2, 'concerned', 0.4), dar_called: o(1, 'concerned', 0.5), dar_clinic: o(5, 'focused'), dar_sheltered: o(3, 'determined'), aimed_at_villager: o(-10, 'surprised', 0.8), first_shot: o(4, 'angry', 0.8) } },
  // Twenty-six years of walking home: patience, ground, and the valley's people.
  vikram: { start: 8, settles: 1.1, opinions: {
    asked_civilians: o(9, 'confident'), chose_quiet: o(8, 'confident'), chose_quick: o(-5, 'concerned', 0.5), plates_done: o(2, 'neutral'), heard_elder: o(7, 'confident'), promised_elder: o(8, 'concerned', 0.5), warned_elder: o(9, 'confident'), pressed_elder: o(-10, 'angry', 0.5), word_kept: o(16, 'confident'), aimed_at_elder: o(-28, 'angry', 1), kestrel_trace: o(3, 'focused'), list_read: o(3, 'concerned'),
    crew_unseen: o(12, 'confident'), crew_seen: o(2, 'focused'), crew_fought: o(-7, 'sad', 0.7), crew_passed: o(5, 'neutral'), helped_up: o(8, 'confident'), left_waiting: o(-6, 'concerned', 0.4), squad_helped: o(5, 'confident', 0.5), men_treated: o(8, 'confident', 0.5), men_left: o(-9, 'sad'), shared_find: o(4, 'focused'), kept_quiet: o(-3, 'concerned', 0.4), relay_reached: o(4, 'concerned'), told_officer: o(1, 'concerned', 0.4), told_squad: o(8, 'determined'), told_nobody: o(-8, 'concerned'),
    judged_willing: o(5, 'focused'), judged_taken: o(-1, 'neutral', 0.3), judged_open: o(7, 'confident', 0.5), sent_now: o(-5, 'concerned'), sent_held: o(6, 'confident', 0.5), searchers_unseen: o(9, 'confident'), searchers_talked: o(12, 'confident'), searchers_seen: o(1, 'focused'), searchers_fought: o(-8, 'sad', 0.7), searchers_passed: o(4, 'neutral'), yard_unseen: o(9, 'confident'), yard_talked: o(13, 'confident'), yard_fought: o(-11, 'sad', 0.8), karan_helped: o(8, 'confident'), karan_pressed: o(-9, 'angry', 0.5), told_sanyal: o(-1, 'concerned', 0.4), guarded_sanyal: o(4, 'neutral'), battery_out: o(7, 'confident'), battery_argued: o(-6, 'concerned'), dar_called: o(-14, 'angry', 0.7), dar_clinic: o(-2, 'concerned'), dar_sheltered: o(15, 'confident', 0.8), gonbo_heard: o(5, 'confident', 0.4), aimed_at_villager: o(-26, 'angry', 1), first_shot: o(2, 'sad', 0.8) } },
  sentry: { start: 6, settles: 1, opinions: { plates_done: o(3, 'confident', 0.4), gunfire: o(0, 'determined', 0.9), crew_fought: o(2, 'determined'), relay_reached: o(6, 'confident'), asked_civilians: o(2, 'neutral') } },
  signaller: { start: 2, settles: 0.8, opinions: { gunfire: o(0, 'surprised', 0.9), relay_reached: o(12, 'confident'), shared_find: o(9, 'confident'), kept_quiet: o(-6, 'sad', 0.5), list_read: o(4, 'surprised') } },
  elder: { start: -8, settles: 0.6, opinions: { heard_elder: o(14, 'neutral'), promised_elder: o(12, 'concerned', 0.5), warned_elder: o(10, 'confident', 0.5), pressed_elder: o(-10, 'angry', 0.5), word_kept: o(34, 'sad', 0.8), made_peace: o(16, 'neutral', 0.4), aimed_at_elder: o(-40, 'angry', 1), gunfire: o(-8, 'concerned', 1), crew_fought: o(-4, 'concerned') } },
  // Sector: warm, unhurried, and always a question ahead.
  sanyal: { start: 10, settles: 1, opinions: { told_sanyal: o(16, 'confident'), guarded_sanyal: o(-8, 'focused'), dar_called: o(9, 'confident'), dar_clinic: o(4, 'focused'), dar_sheltered: o(-6, 'concerned') } },
  dar: { start: -14, settles: 0.6, opinions: { battery_out: o(16, 'neutral', 0.5), battery_argued: o(-8, 'angry', 0.6), dar_heard: o(10, 'sad', 0.6), dar_called: o(-26, 'sad', 0.9), dar_clinic: o(6, 'concerned', 0.6), dar_sheltered: o(22, 'confident', 0.5), yard_fought: o(-4, 'concerned', 0.7), aimed_at_villager: o(-20, 'angry', 0.9) } },
  karan: { start: 6, settles: 0.9, opinions: { karan_helped: o(18, 'confident', 0.5), karan_pressed: o(-12, 'sad', 0.8), karan_heard: o(6, 'sad', 0.5), yard_talked: o(6, 'surprised'), yard_fought: o(-3, 'concerned', 0.9) } },
  pema: { start: -2, settles: 1, opinions: { karan_helped: o(12, 'confident', 0.4), karan_pressed: o(-14, 'angry', 0.6), yard_unseen: o(8, 'confident', 0.4), yard_talked: o(14, 'confident'), yard_seen: o(-4, 'concerned'), yard_fought: o(-16, 'angry', 0.7), dar_clinic: o(4, 'focused', 0.4), aimed_at_villager: o(-30, 'angry', 1) } },
  gonbo: { start: -4, settles: 0.8, opinions: { word_kept: o(18, 'confident', 0.5), made_peace: o(6, 'neutral'), aimed_at_elder: o(-24, 'angry', 0.8), gonbo_heard: o(8, 'confident', 0.4), yard_talked: o(10, 'confident'), yard_fought: o(-10, 'concerned', 0.8), searchers_talked: o(8, 'surprised'), dar_sheltered: o(14, 'determined'), dar_called: o(-8, 'sad', 0.6), aimed_at_villager: o(-30, 'angry', 1) } },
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
