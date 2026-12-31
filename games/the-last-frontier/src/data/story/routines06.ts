import type { Routine, Station } from './routines';

type Habits = NonNullable<Station['habits']>;
const stay = (place: string, x: number, z: number, yaw: number, habits: Habits = []): Routine => ({ pace: 0.9, stations: [{ place, x, z, yaw, wait: 90, habits }], danger: { x, z, yaw, low: true, react: 0.7, speed: 1.6 } });
/** Nobody has anywhere to go this morning. They stand where they have been standing since midnight. */
export const ROUTINES_06: Record<string, Routine> = {
  officer: stay('the fire', -60.8, 23.6, 2.2, ['look', 'thoughtful']), squad: stay('the crest', 30, -13.6, 0.4, ['look2', 'stretch']), fourth: stay('the crest', 26.2, -13.8, -0.4, ['look', 'dust']),
  meher: stay('the fire', -64.4, 23.4, -1.6, ['thoughtful', 'touchFace']), arvind: stay('the staff', 23.8, -34.6, 0.5, ['look', 'waiting']), pant: stay('the cut', 84, -17.2, -1.8, ['thoughtful', 'look2']), sarita: stay('the staff', 19.8, -33.8, 0.2, ['look', 'thoughtful']), lepcha: stay('the fire', -61.6, 26.4, 0.3, ['rollHead', 'thoughtful']),
};
