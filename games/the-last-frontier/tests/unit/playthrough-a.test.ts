import { describe, expect, it } from 'vitest';
import { playMission } from './playMission';

// Split over two files so Vitest runs them in parallel workers.
describe('Mission 01 playthrough', () => {
  it.each(['aditya', 'nandita'] as const)('can be completed on foot as %s', async (id) => {
    expect(await playMission(id)).toBeGreaterThan(90);
  }, 40_000);
});
