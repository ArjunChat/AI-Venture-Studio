import type { Routine } from './routines';

const stay = (place: string, x: number, z: number, yaw: number, habits: NonNullable<Routine['stations'][number]['habits']> = []): Routine => ({ pace: 0.9, stations: [{ place, x, z, yaw, wait: 90, habits }], danger: { x, z, yaw, low: true, react: 0.7, speed: 2 } });
export const ROUTINES_03: Record<string, Routine> = {
  officer: { pace: 0.95, stations: [{ place: 'the crates', x: 1.2, z: 104.2, yaw: 2.6, wait: 40, habits: ['thoughtful', 'look2'] }, { place: 'the edge of the trees', x: 4.6, z: 98, yaw: 0.2, wait: 26, habits: ['look', 'waiting'], when: 'after' }], danger: { x: 0.4, z: 105, yaw: 0, low: true, react: 0.6, speed: 2.8 } },
  squad: stay('the fire', -4.4, 103.6, -2.2), fourth: stay('the fire', -5.8, 101.2, -1.2),
  joshi: { pace: 0, stations: [{ place: 'the bed', x: -9.6, z: -49.9, yaw: Math.PI, wait: 999 }], danger: { x: -9.6, z: -49.9, yaw: Math.PI, low: false, react: 9, speed: 0 } },
  sarita: { pace: 0.85, stations: [{ place: 'the sick room', x: -7.4, z: -46.4, yaw: 0.9, wait: 46, habits: ['waiting', 'look2'] }, { place: 'the kettle', x: -4.4, z: -44.5, yaw: 0, wait: 30, habits: ['dust', 'touchFace'], when: (s) => s.did('joshi_heard') }], danger: { x: -7.4, z: -46.4, yaw: 0.9, low: true, react: 0.7, speed: 2 } },
  pant: { pace: 0.75, stations: [{ place: 'the floats', x: -21.6, z: -50.6, yaw: Math.PI, wait: 50, habits: ['thoughtful', 'touchFace'] }, { place: 'the desk', x: -22.7, z: -53.2, yaw: 1.2, wait: 34, habits: ['thoughtful', 'look2'], when: (s) => s.did('pant_heard') }], danger: { x: -22.7, z: -53.2, yaw: 1.2, low: true, react: 1, speed: 1.6 } },
};
