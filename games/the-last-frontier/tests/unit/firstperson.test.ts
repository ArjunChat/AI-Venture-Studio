import { describe, expect, it } from 'vitest';
import { INSPECT } from '../../src/game/combat/Arsenal';
import { Simulation } from '../../src/game/core/Simulation';
import { SENSES } from '../../src/game/ai/Perception';
import { DT, face, makeSim, run, walkTo } from './helpers';

const relay = async () => { const s = await makeSim(); s.player.teleport(104.6, -105); run(s, 0.3); face(s, 106.2, -105); return { s, door: s.doors.get('door_relay')! }; };
describe('doors', () => {
  it('stands in the way until somebody opens it, then swings away from them', async () => {
    const { s, door } = await relay(); expect(door.isOpen).toBe(false); s.player.yaw = -Math.PI / 2; run(s, 1.5, { z: -1 }); expect(s.player.pos.x).toBeLessThan(106.2);
    face(s, 106.2, -105); expect(s.interaction.current?.id).toBe('door_relay'); expect(s.beginInteraction()).toBeNull(); expect(s.useDoor(s.interaction.current!)).toBe(true); run(s, 1.2); expect(door.amount).toBe(1); expect(door.target.verb).toBe('Close');
    const tip = door.def.hinge[0] + Math.cos(door.yaw) * door.def.w; expect(tip).toBeGreaterThan(106.5); expect(walkTo(s, 108.5, -105)).toBe(true); s.dispose();
  });
  it('opens the other way from the other side, and waits for whoever stands in it', async () => {
    const { s, door } = await relay(); s.player.teleport(108, -105); run(s, 0.3); s.doors.get('door_relay')!.toggle(s.player.pos); run(s, 1.2); expect(door.def.hinge[0] + Math.cos(door.yaw) * door.def.w).toBeLessThan(105.8);
    s.player.teleport(106.2, -105); run(s, 0.2); door.toggle(s.player.pos); run(s, 2); expect(door.amount).toBeGreaterThan(0.05); expect(door.touching(s.player.pos)).toBe(false);
    s.player.teleport(110, -105); run(s, 1.2); expect(door.amount).toBe(0); s.dispose();
  });
  it('is remembered in a save and never closes on the player', async () => {
    const { s, door } = await relay(); door.toggle(s.player.pos); run(s, 1.2); const save = s.serialize(); expect(save.doors).toContain(door.side > 0 ? 'relay' : 'relay-');
    const r = await Simulation.create('aditya', {}, save); expect(r.doors.get('door_relay')!.amount).toBe(1); expect(r.doors.get('door_relay')!.side).toBe(door.side); r.dispose();
    const q = await Simulation.create('aditya', {}, { ...save, doors: [], player: { ...save.player, x: 106.2, z: -105 } }); expect(q.doors.get('door_relay')!.touching(q.player.pos)).toBe(false); q.dispose(); s.dispose();
  });
});

describe('doorways', () => {
  // Nothing but walking: a threshold that needs a jump is a bug.
  it.each([['relay', 104.2, -105], ['gate', 4.4, 97.9], ['command', -11.5, 62], ['house', -49.4, -40.9]] as const)('can be walked through without jumping: %s', async (id, x, z) => {
    const s = await makeSim(), d = s.doors.list.find((o) => o.def.id === id)!, p = s.player; d.set(true, (x - d.def.hinge[0]) * Math.sin(d.def.yaw) + (z - d.def.hinge[2]) * Math.cos(d.def.yaw) > 0 ? 1 : -1); p.teleport(x, z); run(s, 0.3);
    const dx = d.def.x - x, dz = d.def.z - z, l = Math.hypot(dx, dz), past = () => ((p.pos.x - d.def.x) * dx + (p.pos.z - d.def.z) * dz) / l;
    for (let i = 0; i < 60 && past() < 0.8; i++) { if (past() < -0.3) p.yaw = Math.atan2(-(d.def.x - p.pos.x), -(d.def.z - p.pos.z)); run(s, 0.1, { z: -1 }); } expect(past()).toBeGreaterThan(0.8); s.dispose();
  });
});

describe('interaction', () => {
  it('goes by what the eyes are on, not only by what is near', async () => {
    const s = await makeSim(); s.player.teleport(-18.2, 62); run(s, 0.3); face(s, -20, 62); expect(s.interaction.current?.id).toBe('briefing_table'); s.dispose();
  });
  it('does not reach through walls', async () => {
    const s = await makeSim(), t = s.interaction.get('relay_console')!; s.player.teleport(t.x, -111.9); run(s, 0.3); face(s, t.x, t.z); expect(Math.hypot(s.player.pos.x - t.x, s.player.pos.z - t.z)).toBeLessThan(4); expect(s.interaction.current?.id).not.toBe('relay_console'); s.dispose();
  });
});

describe('looking over the weapon', () => {
  it('takes its time, and anything urgent ends it', async () => {
    const s = await makeSim(), a = s.combat.arsenal; a.select('primary'); run(s, 1.5); expect(a.raised).toBe(1);
    run(s, DT, { inspect: true }); expect(a.inspecting).toBeGreaterThan(0); run(s, INSPECT.weapon / 2); expect(a.inspecting).toBeCloseTo(0.5, 1); run(s, INSPECT.weapon / 2 + 0.2); expect(a.inspecting).toBe(0);
    for (const stop of [{ aim: true }, { reload: true }, { fire: true }]) { run(s, 3); run(s, DT, { inspect: true }); run(s, 0.5); expect(a.inspecting).toBeGreaterThan(0); run(s, DT, stop); expect(a.inspecting, JSON.stringify(stop)).toBe(0); }
    s.dispose();
  });
  it('shows the hands when they are empty', async () => { const s = await makeSim(), a = s.combat.arsenal; expect(a.weapon).toBeNull(); run(s, DT, { inspect: true }); run(s, 1); expect(a.inspecting).toBeGreaterThan(0.2); run(s, INSPECT.hands); expect(a.inspecting).toBe(0); s.dispose(); });
});

it('a lit torch makes the player easier to notice', () => { expect(SENSES.torch).toBeGreaterThan(1); });
