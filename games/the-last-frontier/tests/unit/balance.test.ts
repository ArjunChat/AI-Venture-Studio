import { afterEach, describe, expect, it } from 'vitest';
import { DIFFICULTY, type DifficultyId } from '../../src/data/combat/difficulty';
import { CONTROLS, DEFAULT_BINDINGS, rebind, sanitizeBindings } from '../../src/data/controls';
import { Simulation } from '../../src/game/core/Simulation';
import { sanitizeSettings } from '../../src/store/settingsStore';
import { DT, run } from './helpers';

let sim: Simulation | null = null; afterEach(() => { sim?.dispose(); sim = null; });
/** Seconds somebody lasts who stands in the open, 25 m from four alerted men, and does nothing at all. Also the biggest single hit. */
async function exposed(d: DifficultyId) {
  const s = (sim = await Simulation.create('aditya', {}, undefined, undefined, d)); s.mission.restore({ missionId: 'm01_silent_valley', index: 5, finished: false }, []); s.player.teleport(56, -14); run(s, DT);
  for (const m of s.combat.squad.members) { m.walk.place(-100, 150, s.terrain.heightAt(-100, 150)); m.give('hold', null, 0, null, 0); } s.combat.noise({ at: { ...s.player.pos }, radius: 80, kind: 'shot', by: 'player' });
  let t = 0, worst = 0, first = -1; while (t < 45 && !s.player.down) { run(s, DT); t += DT; for (const e of s.combat.events) { if (e.type === 'hurt' && e.id === 'player') worst = Math.max(worst, e.amount); if (e.type === 'shot' && first < 0) first = t; } } s.dispose(); sim = null; return { t, worst, first };
}
describe('fairness', () => {
  it('gives time to react on every preset, and never ends the mission with one round', async () => {
    const r = await exposed('recruit'), n = await exposed('regular'), v = await exposed('veteran'); expect(r.t).toBeGreaterThan(n.t); expect(n.t).toBeGreaterThan(v.t); expect(v.t).toBeGreaterThan(5); expect(n.t).toBeGreaterThan(9);
    for (const x of [r, n, v]) { expect(x.worst).toBeLessThan(35); expect(x.first).toBeGreaterThan(0.4); }
  }, 60_000);
});
describe('controls and settings', () => {
  it('changes a key, swaps when it is taken, and refuses walking keys', () => { const a = rebind(DEFAULT_BINDINGS, 'reload', 'KeyU'); expect(a.reload).toBe('KeyU'); const b = rebind(a, 'fire', 'KeyU'); expect(b.fire).toBe('KeyU'); expect(b.reload).toBe('Mouse0'); expect(rebind(b, 'fire', 'KeyW')).toBe(b); expect(new Set(Object.values(b)).size).toBe(CONTROLS.length); });
  it('repairs damaged values one by one', () => { expect(sanitizeBindings({ fire: 'KeyW', aim: 'KeyP' })).toEqual({ ...DEFAULT_BINDINGS, aim: 'KeyP' }); expect(sanitizeBindings({ fire: 'KeyP', aim: 'KeyP' })).toEqual(DEFAULT_BINDINGS); const s = sanitizeSettings({ difficulty: 'godlike', hudScale: 9, hudOpacity: 0, bindings: 'x', aimToggle: true }); expect(s.difficulty).toBe('regular'); expect(s.hudScale).toBe(1.3); expect(s.hudOpacity).toBe(0.4); expect(s.bindings).toEqual(DEFAULT_BINDINGS); expect(s.aimToggle).toBe(true); expect(Object.keys(DIFFICULTY)).toHaveLength(3); });
});
