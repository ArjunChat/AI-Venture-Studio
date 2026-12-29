import { afterEach, describe, expect, it } from 'vitest';
import { DIFFICULTY } from '../../src/data/combat/difficulty';
import { WEAPONS } from '../../src/data/combat/weapons';
import { Arsenal, type WeaponInput } from '../../src/game/combat/Arsenal';
import { hitBody, zoneDamage, type Body } from '../../src/game/combat/Ballistics';
import type { CombatEvent } from '../../src/game/combat/events';
import { Firearm } from '../../src/game/combat/Firearm';
import { HealthSystem } from '../../src/game/combat/Health';
import type { Simulation } from '../../src/game/core/Simulation';
import { DT, face, makeSim, run } from './helpers';

const FREE = { moving: 0, sprinting: false, crouched: false, grounded: true, blocked: false, hold: false }, NONE = { fire: false, aim: false, reload: false, select: null };
const spin = (f: Firearm, s: number) => { const cues: string[] = []; for (let i = 0; i < s / DT; i++) cues.push(...f.update(DT)); return cues; };
let sim: Simulation | null = null; afterEach(() => { sim?.dispose(); sim = null; });

describe('firearm', () => {
  it('fires no faster than its rate and never without rounds', () => {
    const f = new Firearm('rifle'); let n = 0; for (let i = 0; i < 60; i++) { if (f.fire()) n++; f.update(DT); } expect(n).toBeGreaterThanOrEqual(9); expect(n).toBeLessThanOrEqual(11);
    for (let i = 0; i < 600; i++) { f.fire(); f.update(DT); } expect(f.rounds).toBe(0); expect(f.fire()).toBe(false); expect(f.reserve).toBe(WEAPONS.rifle.reserve);
  });
  it('moves rounds from the reserve when the magazine seats, never more than there are', () => {
    const f = new Firearm('sidearm'); f.load(3, 5); expect(f.startReload()).toBe(true); expect(spin(f, 0.5)).toEqual(['magOut']); expect(f.rounds).toBe(3); f.cancelReload(); expect(f.rounds).toBe(3);
    f.startReload(); const cues = spin(f, 2); expect(cues).toEqual(['magOut', 'magIn', 'reloaded']); expect([f.rounds, f.reserve]).toEqual([8, 0]); expect(f.canReload).toBe(false);
  });
  it('takes longer from empty and works the action', () => { const f = new Firearm('marksman'); f.load(0, 20); f.startReload(); spin(f, WEAPONS.marksman.reload + 0.1); expect(f.reloading).toBeGreaterThan(0); expect(spin(f, 1)).toContain('reloaded'); expect(f.rounds).toBe(10); });
  it('gives the three categories clearly different handling', () => {
    const { rifle: r, marksman: m, sidearm: s } = WEAPONS; expect(m.damage).toBeGreaterThan(r.damage * 2); expect(m.aim).toBeGreaterThan(r.aim); expect(s.draw).toBeLessThan(r.draw); expect(m.spread.hip).toBeGreaterThan(r.spread.hip); expect(m.spread.aim).toBeLessThan(r.spread.aim); expect(s.range).toBeLessThan(r.range); expect(r.auto && !m.auto && !s.auto).toBe(true);
    const f = new Firearm('sidearm'); expect(f.damageAt(5)).toBe(23); expect(f.damageAt(80)).toBeLessThan(11); expect(f.spread(1, 0, true)).toBeLessThan(f.spread(0, 1, false));
  });
});

describe('arsenal', () => {
  const hold = (a: Arsenal, s: number, i: Partial<WeaponInput> = {}, c = {}) => { let shots = 0; for (let t = 0; t < s / DT; t++) if (a.update({ ...NONE, ...i, select: t === 0 ? i.select ?? null : null }, { ...FREE, ...c }, DT)) shots++; return shots; };
  it('starts slung, draws, switches and slings again', () => {
    const cues: CombatEvent[] = [], a = new Arsenal('rifle', (e) => cues.push(e)); expect(a.weapon).toBeNull(); expect(hold(a, 0.3, { fire: true })).toBe(0);
    hold(a, 0.2, { select: 'primary' }); expect(a.switching).toBe(true); expect(hold(a, 0.1, { fire: true })).toBe(0); hold(a, 1); expect([a.active, a.raised]).toEqual(['primary', 1]);
    hold(a, 1, { select: 'secondary' }); expect(a.weapon?.def.id).toBe('sidearm'); hold(a, 1, { select: 'secondary' }); expect(a.active).toBeNull(); expect(cues.filter((e) => e.type === 'cue').map((e) => (e as { cue: string }).cue)).toEqual(['draw', 'holster', 'draw', 'holster']);
  });
  it('repeats only automatic weapons while the trigger is held', () => { const a = new Arsenal(); hold(a, 1, { select: 'primary' }); expect(hold(a, 0.5, { fire: true })).toBeGreaterThan(3); hold(a, 0.5); hold(a, 1, { select: 'secondary' }); expect(hold(a, 0.5, { fire: true })).toBe(1); });
  it('does not fire while sprinting, blocked or on hold, and settles the aim over time', () => {
    const a = new Arsenal(); hold(a, 1, { select: 'primary' }); for (const c of [{ sprinting: true }, { blocked: true }, { hold: true }]) { expect(hold(a, 0.3, { fire: true }, c)).toBe(0); hold(a, 0.1); }
    hold(a, 0.1, { aim: true }); expect(a.aim).toBeGreaterThan(0.2); expect(a.aim).toBeLessThan(0.8); hold(a, 0.3, { aim: true }); expect(a.aim).toBe(1); hold(a, 0.1, { aim: true, reload: true }); expect(a.aim).toBe(1);
  });
  it('reloads by itself when an empty weapon is fired, and keeps rounds through a save', () => {
    const a = new Arsenal(); hold(a, 1, { select: 'primary' }); a.weapon!.load(1, 40); hold(a, 0.2, { fire: true }); hold(a, 0.1); hold(a, 0.05, { fire: true }); expect(a.weapon!.reloading).toBeGreaterThan(0); hold(a, 3.2); expect(a.weapon!.rounds).toBe(30);
    const b = new Arsenal(); b.restore(a.serialize()); expect(b.serialize()).toEqual(a.serialize()); a.equip('marksman'); expect(a.weapon?.def.id).toBe('marksman');
  });
});

describe('hits and health', () => {
  const body: Body = { id: 'x', side: 'enemy', pos: { x: 0, y: 0, z: -10 }, eye: 1.66, standing: true }, at = (y: number, x = 0) => hitBody({ x, y, z: 0 }, { x: 0, y: 0, z: -1 }, body, 100);
  it('tells head, torso and legs apart and misses beside them', () => { expect(at(1.68)?.zone).toBe('head'); expect(at(1.2)?.zone).toBe('torso'); expect(at(0.4)?.zone).toBe('limb'); expect(at(2)).toBeNull(); expect(at(1.2, 0.4)).toBeNull(); expect(at(1.2)!.t).toBeCloseTo(9.78, 1); expect(zoneDamage(10, 'head')).toBeGreaterThan(zoneDamage(10, 'limb')); });
  it('a crouching person is a smaller target', () => { const low = { ...body, eye: 1.06 }; expect(hitBody({ x: 0, y: 1.5, z: 0 }, { x: 0, y: 0, z: -1 }, low, 100)).toBeNull(); expect(hitBody({ x: 0, y: 1.07, z: 0 }, { x: 0, y: 0, z: -1 }, low, 100)?.zone).toBe('head'); });
  it('keeps everybody in one register: damage, incapacitation, recovery and help', () => {
    const ev: CombatEvent[] = [], h = new HealthSystem((e) => ev.push(e)), v = h.add('a', 100, { delay: 1, rate: 50 }); expect(h.hurt('a', 40)).toBe(false); h.update(0.5); expect(v.health).toBe(60); h.update(0.6); expect(v.health).toBeCloseTo(90); h.hurt('a', 500, { floor: 1 }); expect([v.health, v.down]).toEqual([1, false]);
    expect(h.hurt('a', 5)).toBe(true); expect(h.hurt('a', 5)).toBe(false); h.update(9); expect(v.health).toBe(0); expect(h.revive('a')).toBe(true); expect(v.health).toBe(45); expect(ev.map((e) => e.type)).toEqual(['hurt', 'hurt', 'hurt', 'down', 'up']);
  });
  it('offers three difficulty presets that get steadily harder', () => { const { recruit: a, regular: b, veteran: c } = DIFFICULTY; for (const [x, y] of [[a, b], [b, c]]) { expect(y.incoming).toBeGreaterThan(x.incoming); expect(y.enemySpread).toBeLessThan(x.enemySpread); expect(y.reaction).toBeLessThan(x.reaction); expect(y.sight).toBeGreaterThan(x.sight); expect(y.attackers).toBeGreaterThan(x.attackers); } expect(c.enemySpread).toBeGreaterThan(1.5); });
});

describe('weapons in the valley', () => {
  const draw = (s: Simulation) => { run(s, DT, { select: 'primary' }); run(s, 1); };
  it('hits the range plates, and only there are weapons off safe inside the wire', async () => {
    const s = (sim = await makeSim()); s.mission.restore({ missionId: 'm01_silent_valley', index: 4, finished: false }, []);
    s.player.teleport(0, 60); s.player.yaw = -1.57; draw(s); run(s, 0.3, { fire: true }); expect(s.combat.hold).toBe('zone'); expect(s.combat.arsenal.weapon!.rounds).toBe(30);
    s.player.teleport(13.4, 69); for (const p of s.combat.plates) { const e = { x: s.player.pos.x, y: s.player.pos.y + s.player.eye, z: s.player.pos.z }; run(s, 0.6, { aim: true }); s.player.yaw = Math.atan2(e.x - p.x, e.z - p.z); s.player.pitch = Math.atan2(p.y - e.y, Math.hypot(p.x - e.x, p.z - e.z)); run(s, 0.05, { aim: true, fire: true }); run(s, 0.5, { aim: true }); }
    expect(s.encounter.platesHit).toBe(3); expect(s.mission.optionalState('range')).toBe('done'); expect(s.combat.arsenal.weapon!.rounds).toBeLessThan(30);
  });
  it('recoils, recovers part of it and never shoots a friend', async () => {
    const s = (sim = await makeSim()); s.player.teleport(-20, -20); draw(s); run(s, 0.4, { aim: true }); const p0 = s.player.pitch; run(s, 0.3, { aim: true, fire: true }); const top = s.player.pitch; expect(top).toBeGreaterThan(p0 + 0.01); run(s, 1, { aim: true }); expect(s.player.pitch).toBeLessThan(top - 0.004); expect(s.player.pitch).toBeGreaterThan(p0);
    const elder = s.people.get('elder')!; s.player.teleport(elder.x + 6, elder.z + 1); face(s, elder.x, elder.z); s.player.pitch = -0.05; const n = s.combat.arsenal.weapon!.rounds; run(s, 0.5, { aim: true, fire: true }, () => { s.player.yaw = Math.atan2(s.player.pos.x - elder.x, s.player.pos.z - elder.z); }) /* he has heard the shots and is on his way indoors */; expect(s.combat.hold).toBe('friend'); expect(s.combat.arsenal.weapon!.rounds).toBe(n);
  });
  it('scenery stops rounds and reports what was hit; events never pile up', async () => {
    const s = (sim = await makeSim()); s.player.teleport(-20, -20); draw(s); s.player.pitch = -0.6; let hit: CombatEvent | undefined, most = 0; run(s, 0.4, { fire: true }, () => { most = Math.max(most, s.combat.events.length); hit ??= s.combat.events.find((e) => e.type === 'shot'); }); expect(hit && hit.type === 'shot' && hit.surface).toBe('earth'); expect(most).toBeLessThan(6); run(s, 0.1); expect(s.combat.events.length).toBe(0);
  });
  it('a long fall hurts but cannot end the mission', async () => { const s = (sim = await makeSim()); s.combat.health.hurt('player', 500, { floor: 1 }); expect(s.player.down).toBe(false); expect(s.player.health).toBeCloseTo(1); run(s, 8); expect(s.player.health).toBeGreaterThan(5); s.combat.health.hurt('player', 500); expect(s.player.down).toBe(true); const x = s.player.pos.x; run(s, 0.5, { z: -1 }); expect(s.player.pos.x).toBeCloseTo(x, 2); expect(s.canSave).toBe(false); });
});
