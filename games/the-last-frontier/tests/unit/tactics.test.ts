import { afterEach, describe, expect, it } from 'vitest';
import { INTERACTABLES } from '../../src/data/world/interactables';
import { JUNCTION, JUNCTION_CREW } from '../../src/data/missions/mission01Encounter';
import { SQUAD } from '../../src/data/combat/squad';
import { exposure, SENSES, stepNoise, type Sightable } from '../../src/game/ai/Perception';
import { getNav, Simulation } from '../../src/game/core/Simulation';
import { parseSave } from '../../src/game/save/SaveManager';
import type { DifficultyId } from '../../src/data/combat/difficulty';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { DT, face, run } from './helpers';

let sim: Simulation | null = null; afterEach(() => { sim?.dispose(); sim = null; });
/** A game with the squad along and the junction occupied, standing well away from it. */
async function field(who: CharacterId = 'aditya', d: DifficultyId = 'regular', x = 10, z = -20) {
  const s = (sim = await Simulation.create(who, {}, undefined, undefined, d)); s.mission.restore({ missionId: 'm01_silent_valley', index: 5, finished: false }, []); s.player.teleport(x, z); run(s, DT); return s;
}
const alone = (s: Simulation) => { for (const m of s.combat.squad.members) { m.walk.place(-100, 150, s.terrain.heightAt(-100, 150)); m.give('hold', null, 0, null, 0); } };
const crew = (s: Simulation, id: string) => s.combat.enemies.get(id)!;

describe('navigation', () => {
  it('finds ways between the places people need to reach', () => { const n = getNav(); for (const [a, b, c, d] of [[-11, 42, 58, -46], [5, 150, 104, -97], [58, -44, 98, -26], [0, 60, 127, 24], [0, 60, -118, 52], [0, 60, -58, -40]]) expect(n.path(a, b, c, d), `${a},${b} to ${c},${d}`).not.toBeNull(); });
  it('keeps every leg of a path walkable, posts clear and buildings closed', () => {
    const n = getNav(); let at = { x: -11, z: 42 }; for (const p of n.path(at.x, at.z, 58, -46)!) { expect(n.straight(at.x, at.z, p.x, p.z)).toBe(true); at = p; } expect(n.walkable(24, 47)).toBe(false);
    for (const c of JUNCTION_CREW) for (const s of [c.post, ...(c.route ?? [])]) expect(n.walkable(s.x, s.z), c.id).toBe(true); for (const i of INTERACTABLES) expect(n.nearest(i.x, i.z, 2.4), i.id).not.toBeNull();
  });
});

describe('senses', () => {
  const me = { pos: { x: 0, y: 0, z: 0 }, yaw: 0 }, t = (o: Partial<Sightable> & { z?: number }): Sightable => ({ id: 'p', side: 'player', eye: 1.66, standing: true, speed: 1.5, crouched: false, profile: 1, ...o, pos: { x: 0, y: 0, z: o.z ?? -15 } });
  it('see less at a distance, behind, crouched, still and among trees', () => {
    const e = exposure(me, t({}), 0); expect(e).toBeGreaterThan(0.5); expect(exposure(me, t({ z: -35 }), 0)).toBeLessThan(e); expect(exposure(me, t({ z: 15 }), 0)).toBe(0); expect(exposure(me, t({ z: -SENSES.range - 1 }), 0)).toBe(0);
    for (const v of [t({ crouched: true }), t({ speed: 0 })]) expect(exposure(me, v, 0)).toBeLessThan(e); expect(exposure(me, t({}), 1)).toBeLessThan(e); expect(exposure(me, t({ speed: 5 }), 0)).toBeGreaterThan(e); expect(stepNoise(1.5, true)).toBeLessThan(stepNoise(3, false)); expect(stepNoise(0, false)).toBe(0);
  });
});

describe('enemies', () => {
  it('are absent until the junction opens, then patrol without leaving walkable ground', async () => {
    const s = (sim = await Simulation.create('aditya')); run(s, 0.1); expect(s.combat.enemies.list).toHaveLength(0); s.mission.restore({ missionId: 'm01_silent_valley', index: 5, finished: false }, []); s.player.teleport(10, -20); run(s, DT); alone(s);
    const far: Record<string, number> = {}; run(s, 60, {}, () => { for (const e of s.combat.enemies.list) { far[e.id] = Math.max(far[e.id] ?? 0, Math.hypot(e.pos.x - e.def.post.x, e.pos.z - e.def.post.z)); expect(getNav().walkable(e.pos.x, e.pos.z)).toBe(true); } });
    expect(Object.keys(far)).toHaveLength(4); for (const k in far) expect(far[k], k).toBeGreaterThan(3); for (const e of s.combat.enemies.list) { expect(e.state).toBe('patrol'); expect(e.awareness).toBe(0); expect(e.known).toBeNull(); }
  });
  it('do not know where a hidden player is', async () => { const s = await field(); alone(s); const e = crew(s, 'crew_older'); s.player.teleport(e.pos.x + 60, e.pos.z - 40); run(s, 5); expect(s.combat.enemies.awareness).toBe(0); });
  it('grow suspicious, recognise, call the others and open fire only after a pause', async () => {
    const s = await field(); alone(s); const e = crew(s, 'crew_older'), seen: string[] = []; e.walk.yaw = 1.6; s.player.teleport(e.pos.x - 16, e.pos.z); let first = -1, shot = -1, t = 0, alarm = 0;
    run(s, 9, {}, () => { t += DT; for (const v of s.combat.events) { if (v.type === 'enemy') { seen.push(`${v.id}:${v.state}`); if (v.state === 'alert' && first < 0) first = t; } if (v.type === 'shot' && shot < 0) shot = t; if (v.type === 'alarm') alarm = v.reached; } s.combat.health.get('player')!.health = 100; });
    expect(seen.some((x) => x.endsWith('suspicious'))).toBe(true); expect(first).toBeGreaterThan(0.4); expect(shot).toBeGreaterThan(first + 0.6); expect(alarm).toBeGreaterThan(0); expect(s.combat.enemies.list.filter((x) => x.awareness > 0.8).length).toBeGreaterThan(1); expect(s.encounter.flags.has('junction_seen')).toBe(true); expect(s.canSave).toBe(false);
  });
  it('take cover, stop short of walls and are beaten without anybody dying on screen', async () => {
    const s = await field(); alone(s); const e = crew(s, 'crew_older'); s.player.teleport(e.pos.x - 16, e.pos.z); let cover = false; run(s, 10, {}, () => { cover ||= s.combat.enemies.list.some((x) => x.state === 'cover'); s.combat.health.get('player')!.health = 100; for (const x of s.combat.enemies.list) expect(getNav().walkable(x.pos.x, x.pos.z)).toBe(true); });
    expect(cover).toBe(true); s.combat.health.hurt('crew_older', 500); e.fall(); expect(e.state).toBe('incapacitated'); const at = { ...e.pos }; run(s, 3); expect(e.pos.x).toBeCloseTo(at.x); expect(e.active).toBe(false);
  });
  it('lose contact, search, and go back to their rounds', async () => {
    const s = await field('aditya', 'recruit', 0, 60); alone(s); const e = crew(s, 'crew_older'); e.told({ x: e.pos.x - 8, y: e.pos.y, z: e.pos.z - 5 }); expect(e.state).toBe('investigating'); const states = new Set<string>(); run(s, 75, {}, () => states.add(e.state)); expect(states.has('patrol')).toBe(true); expect(e.state).toBe('patrol'); expect(e.known).toBeNull();
  });
  it('retreat when the fight is lost', async () => { const s = await field(); alone(s); const e = crew(s, 'crew_clerk'); e.pressed(1, { x: 30, y: 14, z: -44 }, 'player'); s.combat.health.hurt('crew_clerk', 75); s.player.teleport(e.pos.x - 12, e.pos.z); const seen = new Set<string>(); run(s, 30, {}, () => { seen.add(e.state); s.combat.health.get('player')!.health = 100; }); expect(seen.has('retreating')).toBe(true); expect(e.state).toBe('gone'); });
  it('a sound draws one of them away, and a shot alerts all of them', async () => {
    const s = await field(); alone(s); expect(s.encounter.act('junction_generator')).toBe('done'); expect(s.encounter.act('junction_generator')).toBeNull(); run(s, 3); expect(s.combat.enemies.list.filter((e) => e.state === 'suspicious' || e.state === 'investigating')).toHaveLength(1);
    s.combat.noise({ at: { x: 40, y: 14, z: -44 }, radius: 110, kind: 'shot', by: 'player' }); run(s, 3); expect(s.combat.enemies.list.every((e) => e.state !== 'patrol')).toBe(true);
  });
});

describe('squad', () => {
  it('casts three different people around every playable character', async () => { for (const id of Object.keys(SQUAD) as CharacterId[]) { const s = await Simulation.create(id), n = s.narrative; expect(new Set([id, n.officer, n.squad, n.fourth]).size).toBe(4); s.dispose(); } expect(new Set(Object.values(SQUAD).map((r) => r.trait)).size).toBe(4); });
  it('joins after the briefing and keeps up on foot, spaced out and off the walls', async () => {
    const s = (sim = await Simulation.create('nandita')); run(s, 0.1); expect(s.combat.squad.active).toBe(false); s.mission.restore({ missionId: 'm01_silent_valley', index: 4, finished: false }, []); s.player.teleport(-8, 41); run(s, 0.1); expect(s.combat.squad.members.map((m) => m.who)).toEqual(['vikram', 'rohan']);
    let close = 9; for (const [x, z] of [[-1, 38], [0, 20], [-6, 0]]) { for (let i = 0; i < 1500 && Math.hypot(x - s.player.pos.x, z - s.player.pos.z) > 1; i++) { s.player.yaw = Math.atan2(s.player.pos.x - x, s.player.pos.z - z); s.fixedUpdate({ x: 0, z: -1, sprint: true, jump: false, crouch: false }, DT); const [a, b] = s.combat.squad.members; close = Math.min(close, Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z)); } }
    run(s, 4); for (const m of s.combat.squad.members) { expect(Math.hypot(m.pos.x - s.player.pos.x, m.pos.z - s.player.pos.z)).toBeLessThan(5.5); expect(m.fallbacks).toBe(0); expect(getNav().walkable(m.pos.x, m.pos.z)).toBe(true); } expect(close).toBeGreaterThan(0.45);
  });
  it('holds, moves to a point, takes cover and regroups', async () => {
    const s = await field('rohan', 'regular', 0, 0); const q = s.combat.squad; run(s, 6); expect(q.command('hold')).toBe(true); run(s, 1.5); const was = q.members.map((m) => ({ ...m.pos })); s.player.teleport(12, 14); run(s, 4); q.members.forEach((m, i) => expect(Math.hypot(m.pos.x - was[i].x, m.pos.z - was[i].z)).toBeLessThan(1.2));
    expect(q.command('move', { x: 20, z: 4 })).toBe(true); run(s, 14); for (const m of q.members) expect(Math.hypot(m.pos.x - 20, m.pos.z - 4)).toBeLessThan(4); expect(q.command('move', null)).toBe(false);
    q.command('cover'); run(s, 8); expect(q.members.every((m) => m.order === 'cover')).toBe(true); q.command('regroup'); run(s, 10); for (const m of q.members) expect(Math.hypot(m.pos.x - s.player.pos.x, m.pos.z - s.player.pos.z)).toBeLessThan(5.5);
  });
  it('never pushes or blocks the player', async () => { const s = await field('aditya', 'regular', 0, 0); run(s, 5); const m = s.combat.squad.members[0]; face(s, m.pos.x, m.pos.z); const x = s.player.pos.x, z = s.player.pos.z; run(s, 2, { z: -1 }); expect(Math.hypot(s.player.pos.x - x, s.player.pos.z - z)).toBeGreaterThan(4); });
  it('can be sent to the objective, and helped up after going down', async () => {
    const s = await field('aditya', 'regular', 47, -30); s.combat.enemies.list.forEach((e) => { s.combat.health.hurt(e.id, 999); e.fall(); }); run(s, 26); const p = s.player.pos, from = { x: p.x, y: p.y + 1.6, z: p.z }, L = Math.hypot(60.6 - p.x, -42.4 - p.z); expect(s.encounter.order('interact', from, { x: (60.6 - p.x) / L, y: -0.03, z: (-42.4 - p.z) / L })).toBe(true); run(s, 16); expect(s.mission.optionalState('junction')).toBe('done');
    const m = s.combat.squad.members[0]; s.combat.health.hurt(m.id, 999); run(s, 0.2); expect(m.down).toBe(true); s.player.teleport(m.pos.x + 1, m.pos.z); face(s, m.pos.x, m.pos.z); expect(s.interaction.current?.id).toBe(`revive_${m.id}`); s.encounter.act(s.interaction.current!.id); expect(m.down).toBe(false);
  });
});

describe('the junction', () => {
  it('can be finished without being seen, and remembers how', async () => { const s = await field('nandita'); alone(s); s.mission.handle({ type: 'inspect', object: 'junction_ledger' }); expect(s.encounter.outcome).toBe('unseen'); expect(s.mission.current?.id).toBe('locate_comms'); });
  it('can be left alone: the mission still ends', async () => { const s = await field('vikram'); s.mission.handle({ type: 'enter', location: 'comms' }); s.mission.handle({ type: 'inspect', object: 'relay_console' }); run(s, 0.1); expect(s.mission.finished).toBe(true); expect(s.encounter.outcome).toBeNull(); });
  it('a crouched approach from behind stays unnoticed for long enough to act; running in does not', async () => {
    const far = Math.max(...[0].map(() => JUNCTION.notice)); expect(far).toBeGreaterThan(SENSES.range); // described before it can see the player
    const s = await field(); alone(s); const e = crew(s, 'crew_older'); e.walk.yaw = 1.6; s.player.teleport(e.pos.x + 9, e.pos.z + 5); s.player.yaw = Math.atan2(9, 5); run(s, 4, { z: -1, crouch: true }); expect(e.awareness).toBeLessThan(0.65);
    run(s, 5, { z: -1, sprint: true }); expect(s.combat.enemies.awareness).toBeGreaterThan(0.35);
  });
});

describe('saving combat', () => {
  it('restores weapons, squad, defeated enemies and optional work', async () => {
    const s = await field('rohan'); s.combat.arsenal.equip('marksman'); run(s, DT, { select: 'secondary' }); run(s, 1); s.combat.arsenal.weapon!.load(5, 9); s.mission.finishOptional('range'); s.combat.health.hurt('crew_tall', 999); crew(s, 'crew_tall').fall(); run(s, 5);
    const save = parseSave(JSON.parse(JSON.stringify(s.serialize('fps'))))!; expect(save.combat).toEqual(s.serialize('fps').combat); const r = await Simulation.create('rohan', {}, save); run(r, DT);
    expect(r.combat.arsenal.slots.primary.def.id).toBe('marksman'); expect([r.combat.arsenal.weapon!.rounds, r.combat.arsenal.weapon!.reserve]).toEqual([5, 9]); expect(r.combat.squad.members).toHaveLength(2); expect(r.combat.enemies.active).toHaveLength(3); expect(crew(r, 'crew_tall').state).toBe('incapacitated'); expect(r.mission.optionalState('range')).toBe('done'); r.dispose();
  });
  it('loads a save made before Stage 3 and puts the squad where the story is', async () => {
    const s = await field(); const old = JSON.parse(JSON.stringify(s.serialize('tps'))); delete old.combat; const save = parseSave(old)!; expect(save.combat).toBeUndefined(); const r = await Simulation.create('aditya', {}, save); run(r, 0.1); expect(r.combat.squad.active).toBe(true); expect(r.combat.arsenal.slots.primary.def.id).toBe('rifle'); expect(r.combat.enemies.list).toHaveLength(4); r.dispose();
    expect(parseSave({ ...old, combat: { loadout: { primary: 'laser', rounds: { primary: ['x', 1e9] } }, squad: 7, enemies: { a: 'zombie' }, optional: [3] } })!.combat).toEqual({ loadout: { primary: 'rifle', active: null, rounds: { primary: [999, 999], secondary: [999, 999] } }, squad: null, enemies: {}, optional: [], plates: [] });
  });
});
