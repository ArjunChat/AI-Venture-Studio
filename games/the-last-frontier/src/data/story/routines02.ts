import type { Routine } from './routines';

/** Everybody's morning in Kuhasa Meadow. */
export const ROUTINES_02: Record<string, Routine> = {
  officer: { pace: 0.95, stations: [
    { place: 'the supply crates', x: -55.6, z: 163.2, yaw: 0.6, wait: 40, habits: ['thoughtful', 'look2'] }, { place: 'the truck', x: -66.8, z: 166.4, yaw: 1.7, wait: 46, habits: ['thoughtful', 'touchFace'], when: 'after' }, { place: 'the trail', x: -64.4, z: 157.6, yaw: 0.2, wait: 22, habits: ['look', 'waiting'], when: 'after' },
  ], danger: { x: -66.6, z: 164.8, yaw: 0, low: true, react: 0.6, speed: 2.8 } },
  squad: { pace: 0.92, stations: [{ place: 'the trail head', x: -62.6, z: 163.6, yaw: -0.9, wait: 90 }], danger: { x: -64, z: 166, yaw: 0, low: true, react: 0.4, speed: 3 } },
  fourth: { pace: 1, stations: [{ place: 'the trail head', x: -64.6, z: 161.8, yaw: -2.4, wait: 90 }], danger: { x: -65, z: 164, yaw: 0, low: true, react: 0.4, speed: 3 } },
  karan: { pace: 0, stations: [{ place: 'the bed', x: -18.9, z: -105.75, yaw: Math.PI, wait: 999 }], danger: { x: -18.9, z: -105.75, yaw: Math.PI, low: false, react: 9, speed: 0 } },
  pema: { pace: 0.85, stations: [ // the sick man first, then the kettle, then the book
    { place: 'the ward', x: -20.1, z: -103.4, yaw: -0.7, wait: 38, habits: ['thoughtful', 'look2'] }, { place: 'the stove', x: -23.6, z: -102.3, yaw: 1.1, wait: 26, habits: ['dust', 'touchFace'], when: (s) => !!s.decided('yard') }, { place: 'the desk', x: -24.2, z: -105.4, yaw: 0.9, wait: 24, habits: ['thoughtful'], when: (s) => !!s.decided('yard') },
  ], danger: { x: -20.1, z: -103.0, yaw: -0.7, low: true, react: 0.7, speed: 2 } },
  gonbo: { pace: 0.8, stations: [ // stays by his fire and counts
    { place: 'the fire', x: -33.7, z: -93.1, yaw: -1.3, wait: 44, habits: ['waiting', 'dust'] }, { place: 'the pen', x: -34.2, z: -85.8, yaw: 0.5, wait: 30, habits: ['look', 'idle3'] }, { place: 'the lookout path', x: -47.4, z: -97.4, yaw: 1.2, wait: 20, habits: ['look2', 'waiting'], when: (s) => s.did('dar_heard') },
  ], danger: { x: -36.4, z: -96.4, yaw: 2.2, low: true, react: 0.8, speed: 2.2 } },
  dar: { pace: 1, stations: [ // where he is depends on what was decided about him
    { place: 'the lookout', x: -121.4, z: -57.6, yaw: -1.6, wait: 60, habits: ['look', 'look2'], when: (s) => !s.decided('dar') || s.decided('dar') === 'called' },
    { place: 'the health post', x: -24.6, z: -102.6, yaw: 2.4, wait: 90, habits: ['touchFace'], when: (s) => s.decided('dar') === 'clinic' },
    { place: 'behind the pens', x: -44.6, z: -87.0, yaw: 1.4, wait: 90, habits: ['look'], when: (s) => s.decided('dar') === 'sheltered' },
  ], danger: { x: -122.0, z: -58.6, yaw: -1.6, low: true, react: 0.3, speed: 2.4 } },
};
