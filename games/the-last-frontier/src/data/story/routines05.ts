import type { LivingState } from '../../game/story/StoryDirector';
import { on, type RoomId } from '../world/seedhiPlan';
import type { Routine, Station } from './routines';

type Habits = NonNullable<Station['habits']>;
const at = (place: string, x: number, z: number, yaw: number, wait: number, habits: Habits = [], when?: Station['when']): Station => ({ place, x, z, yaw, wait, habits, ...(when ? { when } : {}) });
const hide = (x: number, z: number, yaw: number, speed = 2, react = 0.7) => ({ x, z, yaw, low: true, react, speed });
const stay = (place: string, p: { x: number; z: number }, yaw: number, habits: Habits = []): Routine => ({ pace: 0.9, stations: [at(place, p.x, p.z, yaw, 90, habits)], danger: hide(p.x, p.z, yaw) });
const inside = (id: RoomId, place: string, lx: number, lz: number, yaw: number, wait: number, habits: Habits, when?: (s: LivingState) => boolean) => { const p = on(id, lx, lz); return at(place, p.x, p.z, yaw, wait, habits, when); };
const M = on('mess', 2.6, 1.6), C = on('mess', -2, 1.4);
/** Nobody walks far tonight: it is eleven below zero, and most of them have been told to stay where they are. */
export const ROUTINES_05: Record<string, Routine> = {
  officer: stay('the table', on('shed', -1.2, -1.7), -Math.PI / 2, ['look', 'thoughtful']), squad: stay('the shed door', on('shed', 2.6, 1.0), 2.4, ['stretch', 'look2']), fourth: stay('the tyres', on('shed', -3.0, 1.2), 0.6, ['look', 'dust']),
  pant: stay('the map', on('shed', 0.4, -0.9), 3, ['thoughtful', 'touchFace']), sarita: stay('the stove', on('shed', 2.9, -1.8), 1.9, ['look', 'waiting']), lepcha: stay('the wall', on('shed', -4.3, -2.2), 0.4, ['rollHead', 'thoughtful']),
  meher: stay('the shelves', on('core', -0.9, -0.7), 1.2, ['dust', 'thoughtful']), arvind: stay('the door of the core shed', on('core', 2.4, 0.9), 1.9, ['look2', 'stretch']), suri: stay('the desk', on('office', -0.9, 0.4), -1.4, ['thoughtful', 'touchFace']),
  boy: { pace: 0.7, stations: [at('the gap in the fence', 55.6, -43.6, 2.9, 70, ['look', 'look2'])], danger: hide(53.4, -46.6, 2.6, 1.4) },
  cook: { pace: 0.8, stations: [inside('mess', 'the stove', -1.6, -1.4, 0.6, 50, ['dust', 'waiting']), inside('mess', 'the table', 0.2, 0.4, 3, 20, ['thoughtful'])], danger: hide(C.x, C.z, 0) },
  miner: { pace: 0.8, stations: [inside('mess', 'the bench', 2.2, -0.8, 1.4, 80, ['rollHead', 'stretch'])], danger: hide(M.x, M.z, 0) },
  sleeper: stay('the bunk', on('bunk', 2.4, 0.3), 0.8, ['rollHead', 'stretch']), foreman: stay('the refuge', { x: 37.4, z: -99.6 }, 0.4, ['look', 'thoughtful']),
};
