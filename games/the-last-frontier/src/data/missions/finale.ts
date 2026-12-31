import type { LivingState, StoryDirector } from '../../game/story/StoryDirector';
import { passed } from './mission03Story';

/** The player has said that they will wind Door Four shut themselves. */
export const windsHere = (s: LivingState) => s.decided('finale') === 'close' && s.decided('door_by') === (s as StoryDirector).cast?.player;
/** The steps of what is being done, in order: three valves, or four times thirteen turns. */
export const VALVES = ['valve_1', 'valve_2', 'valve_3'] as const, TURNS = ['door_13', 'door_26', 'door_39', 'door_52'] as const;
/** Seconds that a valve sings, and that a pair of arms needs, before the next step. */
export const REST = 6;
const last = (s: LivingState, list: readonly (typeof VALVES[number] | typeof TURNS[number])[]) => [...list].reverse().find((e) => s.did(e));
/** Half a turn, then listen. */
export const rests = (s: LivingState) => { const e = last(s, s.decided('finale') === 'hold' ? VALVES : TURNS); return !!e && passed(s, e) < REST; };
