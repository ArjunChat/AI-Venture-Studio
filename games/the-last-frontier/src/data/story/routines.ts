import type { ClipName } from '../../game/characters/motion';
import type { LivingState } from '../../game/story/StoryDirector';

/** A designated place and what somebody does there. `yaw` follows the player convention: 0 faces north. */
export interface Station { place: string; x: number; z: number; yaw: number; /** Seconds spent here. */ wait: number; habits?: ClipName[]; /** Seconds they are willing to wait here for somebody to turn up. */ hope?: number; /** Only once the task force has been briefed, or only before, or what the story has to be like. */ when?: 'before' | 'after' | ((s: LivingState) => boolean) }
export interface Routine {
  /** The first station is the post, where the mission expects this person. */ stations: Station[];
  /** What they do when shots are fired in the valley. */ danger: { x: number; z: number; yaw: number; low: boolean; /** Seconds until they react, and metres per second. */ react: number; speed: number };
  pace: number;
}
/** Everybody's evening. The mission covers a few hours of fading light, so a watch is told in minutes, not in a full day and night. */
export const ROUTINES: Record<string, Routine> = {
  sentry: { pace: 0.95, stations: [ // watches the road first, warms up second
    { place: 'the barrier', x: 3.6, z: 98.4, yaw: Math.PI, wait: 20, habits: ['look', 'look2'] }, { place: 'the inner gate', x: 3.6, z: 94.6, yaw: 0.5, wait: 32, habits: ['rollHead', 'look'] },
    { place: 'the barrier', x: 3.6, z: 98.4, yaw: Math.PI, wait: 40, habits: ['look', 'look2'] }, { place: 'the brazier', x: 5.4, z: 91.2, yaw: -2.35, wait: 26, habits: ['dust', 'stretch'] },
  ], danger: { x: 2.6, z: 92.8, yaw: 0, low: true, react: 0.5, speed: 3 } },
  signaller: { pace: 1.05, stations: [ // never far from a set for long
    { place: 'the signals desk', x: -22.2, z: 59.7, yaw: 1.45, wait: 46, habits: ['thoughtful', 'touchFace'] }, { place: 'the command post door', x: -12.2, z: 59.8, yaw: -0.9, wait: 12, habits: ['look2', 'rollHead'] },
    { place: 'the brazier', x: 7.9, z: 91, yaw: 0.75, wait: 24, habits: ['dust', 'waiting'], hope: 150 }, { place: 'the signals desk', x: -22.2, z: 59.7, yaw: 1.45, wait: 60, habits: ['thoughtful', 'touchFace'] }, { place: 'the generator', x: -26.2, z: 55, yaw: 2.3, wait: 14, habits: ['look', 'thoughtful'] },
  ], danger: { x: -18.4, z: 65, yaw: 0.8, low: true, react: 0.35, speed: 3.4 } },
  officer: { pace: 1, stations: [ // waits outside until everybody is briefed, then goes back to the board and thinks
    { place: 'the command post', x: -10.5, z: 64.5, yaw: -1.9, wait: 34 }, { place: 'the terrain board', x: -19.4, z: 64.5, yaw: 0, wait: 40, habits: ['thoughtful', 'look2'], when: 'after' }, { place: 'the north gate road', x: -3.4, z: 44, yaw: 0, wait: 18, habits: ['look', 'thoughtful'], when: 'after' },
  ], danger: { x: -11.4, z: 57.4, yaw: 0, low: false, react: 0.6, speed: 2.8 } },
  squad: { pace: 0.92, stations: [
    { place: 'the motor pool', x: -11, z: 42, yaw: -2.2, wait: 14 }, { place: 'the truck', x: -11, z: 45.6, yaw: 1.4, wait: 11 },
  ], danger: { x: -11, z: 42, yaw: 0, low: true, react: 0.4, speed: 3 } },
  fourth: { pace: 1, stations: [
    { place: 'the motor pool', x: -8.6, z: 38.6, yaw: 1.2, wait: 26 }, { place: 'the weapon rack', x: 9.6, z: 64.6, yaw: -2, wait: 16, habits: ['look', 'dust'] }, { place: 'the north gate road', x: -2.6, z: 39.6, yaw: 0, wait: 16, habits: ['look2', 'stretch'] },
  ], danger: { x: -7.6, z: 40.4, yaw: 0, low: true, react: 0.4, speed: 3 } },
  elder: { pace: 0.72, stations: [ // the fire, the water, the path he watches
    { place: 'the door stone', x: -51.5, z: -38.5, yaw: -1.9, wait: 30 }, { place: 'the terrace', x: -54.4, z: -33.6, yaw: 1.7, wait: 24, habits: ['look2', 'idle3'] }, { place: 'the well', x: -58.2, z: -43.2, yaw: 1.2, wait: 16, habits: ['dust', 'touchFace'] }, { place: 'the hearth', x: -45.6, z: -43.4, yaw: -0.8, wait: 34, habits: ['idle3', 'thoughtful'] },
  ], danger: { x: -46.4, z: -42.6, yaw: 2.2, low: true, react: 1.1, speed: 1.5 } },
};
