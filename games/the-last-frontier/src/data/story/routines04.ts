import type { LivingState } from '../../game/story/StoryDirector';
import { on } from '../world/devgarhPlan';
import type { Routine, Station } from './routines';

type Habits = NonNullable<Station['habits']>;
const at = (place: string, x: number, z: number, yaw: number, wait: number, habits: Habits = [], when?: Station['when']): Station => ({ place, x, z, yaw, wait, habits, ...(when ? { when } : {}) });
const hide = (x: number, z: number, yaw: number, speed = 2, react = 0.7) => ({ x, z, yaw, low: true, react, speed });
const stay = (place: string, x: number, z: number, yaw: number, habits: Habits = []): Routine => ({ pace: 0.9, stations: [at(place, x, z, yaw, 90, habits)], danger: hide(x, z, yaw) });
const wet = (s: LivingState) => !!s.decided('order'), hall = on('school', 3.2, -0.6);
/** Where each of them goes when there is shooting: under a roof, away from the road. */
export const ROUTINES_04: Record<string, Routine> = {
  sanyal: stay('the stove', -44.5, -1.5, 2.2, ['thoughtful', 'look2']), officer: stay('the kitchen window', -42.5, -1.6, 1.4, ['look', 'waiting']),
  squad: stay('the kitchen step', -40.6, 8.4, -2.4, ['dust', 'look']), fourth: stay('the yard', -38.8, 9.2, 1.0, ['look2', 'rollHead']),
  elder: { pace: 0.75, stations: [at('the fire', -41.2, 15.6, 1.4, 60, ['idle3', 'touchFace']), at('the flagpole', -33.2, 15.2, -0.6, 26, ['look2'], (s) => s.did('elder_met') && !wet(s)), at('the step', -37.4, 7.4, 3.0, 22, ['look'], (s) => s.did('elder_met') && !wet(s))], danger: hide(-36, 1, 0, 1.6, 1.1) },
  blankets: { pace: 0.9, stations: [at('the washing line', -48.6, 12.8, 1.4, 34, ['dust']), at('the hall door', -34.6, 6.6, 0.4, 28, ['waiting', 'look2']), at('the fire', -45.4, 16.0, -1.4, 24, ['dust'])], danger: hide(-34, 0.4, 0) },
  mender: { pace: 0.8, stations: [at('the bench', -35.2, 11.8, 2.6, 70, ['dust', 'thoughtful']), at('the wall', -30.4, 13.6, -1.2, 24, ['stretch', 'look'])], danger: hide(-39.4, 1.2, 0) },
  peeler: { pace: 0.85, stations: [at('the pot', -43.8, 18.2, 0.6, 50, ['dust']), at('the kitchen step', -43.6, 6.2, 3.1, 20, ['waiting', 'look2'])], danger: hide(-36.2, -0.6, 0) },
  lad: { pace: 1.1, stations: [at('the verandah post', -31.2, 8.6, 1.9, 34, ['look', 'look2']), at('the gate', -27.6, 16.4, -1.2, 30, ['waiting']), at('the fire', -39.6, 18.6, 0.8, 20, ['rollHead'])], danger: hide(-31.6, 1.2, 0, 2.6, 0.4) },
  granny: { pace: 0.6, stations: [at('the river wall', 31.2, -20.4, -1.5, 80, ['look', 'thoughtful']), at('the walk', 31.6, -28, -1.4, 40, ['look2'])], danger: hide(24, -24, 1.5, 1.3, 1.6) },
  cart: { pace: 1, stations: [at('Karim\'s crates', -4.4, -10.4, 1.2, 28, ['dust', 'stretch']), at('the tea stall', 4.2, 12.6, -1.4, 36, ['waiting']), at('the clinic step', -5.2, -33, 1.5, 18, ['look2']), at('the corner', 2.8, -29, 0.4, 16, ['look'])], danger: hide(-9.6, -13.6, 1.5, 2.6, 0.5) },
  teaman: { pace: 0.8, stations: [at('the stove', 8.3, 13.2, 1.5, 60, ['dust', 'thoughtful']), at('the bench', 4.6, 14.6, -1.2, 22, ['stretch', 'look'])], danger: hide(8.9, 15.6, 1.5) },
  padma: { pace: 0.95, stations: [at('the hall', hall.x, hall.z, 2.6, 40, ['thoughtful']), at('the verandah', -36.6, 5.4, 2.8, 26, ['waiting', 'look'])], danger: hide(-32.6, -1.4, 0) },
  tara: { pace: 1, stations: [at('the desk', -10.7, -31.6, -1.2, 44, ['dust', 'thoughtful']), at('the bed', -10.4, -36, 0, 24, ['dust']), at('the step', -5.4, -31.4, -1.4, 14, ['look2'])], danger: hide(-11.4, -36.2, 0) },
  karim: { pace: 0.8, stations: [at('the counter', -11.4, -11.4, -1.5, 60, ['dust', 'waiting']), at('the shelves', -10.3, -10.2, 1.5, 18, ['dust'])], danger: hide(-11.4, -11.4, -1.5, 1.6) },
  balbir: { pace: 0.95, stations: [at('the shelter', 16.6, 60.8, 2.8, 50, ['stretch', 'waiting']), at('his bus', 18.4, 66, -1.4, 26, ['dust', 'look'])], danger: hide(15.6, 58.2, 3) },
  sentry: { pace: 1, stations: [at('the barrier', 11.4, 74.4, 3, 30, ['look', 'look2']), at('the tent', 5, 68.4, -1, 26, ['rollHead', 'dust'])], danger: hide(13.4, 71.8, 3, 2.8, 0.4) },
  suri: { pace: 0.9, stations: [at('the desk', -12.9, 34.6, -1.5, 60, ['look', 'thoughtful']), at('the window', -9.4, 32.1, -1.5, 22, ['look2'], (s) => s.did('suri_met') && !wet(s))], danger: hide(-12.9, 34.6, -1.5) },
  lepcha: { pace: 0.9, stations: [at('the crate', 49.2, 134.6, 1.5, 90, ['thoughtful', 'look'])], danger: hide(49.4, 135.8, 1.5) },
};
