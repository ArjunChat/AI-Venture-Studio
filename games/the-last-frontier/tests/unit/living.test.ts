import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { PlayerCamera } from '../../src/game/camera/PlayerCamera';
import type { DifficultyId } from '../../src/data/combat/difficulty';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { Simulation } from '../../src/game/core/Simulation';
import { inLine, SENSE } from '../../src/game/squad/Squad';
import { DT, face, run } from './helpers';

let sim: Simulation | null = null; afterEach(() => { sim?.dispose(); sim = null; });
async function field(x: number, z: number, who: CharacterId = 'aditya', d: DifficultyId = 'regular') { const s = (sim = await Simulation.create(who, {}, undefined, undefined, d)); s.mission.restore({ missionId: 'm01_silent_valley', index: 5, finished: false }, []); s.player.teleport(x, z); run(s, 5); return s; }
const calm = (s: Simulation) => s.combat.enemies.list.forEach((e) => { s.combat.health.hurt(e.id, 999); e.fall(); });
const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('squad judgement', () => {
  it('keeps out of doorways and out of the line of a raised weapon', async () => {
    const s = await field(-9, 62), q = s.combat.squad; run(s, 6); const door = s.doors.list.find((d) => d.def.id === 'command')!.def; for (const m of q.members) expect(d2(m.pos, door)).toBeGreaterThan(1);
    s.player.teleport(0, 0); run(s, 6); const m = q.members[0]; run(s, DT, { select: 'primary' }); run(s, 1); m.walk.place(s.player.pos.x, s.player.pos.z - 4, m.pos.y); s.player.yaw = 0; run(s, 4, { aim: true }, () => { s.player.yaw = 0; }); expect(q.world.leader.raised).toBe(true); for (const x of q.members) expect(inLine(q.world.leader, x.pos.x, x.pos.z)).toBeGreaterThan(SENSE.line * 0.8);
  });
  it('takes cover under fire without an order and comes back when the leader moves on', async () => {
    const s = await field(44, -30); const seen = new Set<string>(), said: string[] = []; for (const e of s.combat.enemies.list) e.told({ ...s.player.pos }); run(s, 14, {}, () => { s.combat.health.get('player')!.health = 100; for (const m of s.combat.squad.members) { s.combat.health.get(m.id)!.health = Math.max(60, s.combat.health.get(m.id)!.health); if (m.shelter) seen.add(m.id); } for (const e of s.combat.events) if (e.type === 'bark') said.push(e.text); });
    expect(seen.size).toBeGreaterThan(0); s.player.teleport(0, 0); calm(s); run(s, 25); for (const m of s.combat.squad.members) { expect(m.shelter).toBeNull(); expect(d2(m.pos, s.player.pos)).toBeLessThan(6); }
  }, 20_000);
  it('helps a companion up without being told, remembers it, and does not run into fire to do it', async () => {
    const s = await field(0, 0); calm(s); const [a, b] = s.combat.squad.members, bond = s.story.world.bonds.between(a.who, b.who); s.combat.health.hurt(a.id, 999); run(s, 0.2); expect(a.down).toBe(true); run(s, 16); expect(a.down).toBe(false); expect(s.story.did('squad_helped')).toBe(true); expect(s.story.world.bonds.between(a.who, b.who)).toBeGreaterThan(bond); expect(s.story.world.minds[a.who].knows('squad_helped')).toBe(true);
  });
  it('finds its own way back after losing the route, without being teleported', async () => {
    const s = await field(0, 10); calm(s); const m = s.combat.squad.members[0]; for (const [x, z] of [[-4, 0], [-12, -8], [-20, -18]]) { while (d2(s.player.pos, { x, z }) > 1) { s.player.yaw = Math.atan2(s.player.pos.x - x, s.player.pos.z - z); run(s, DT, { z: -1 }); if (d2(m.pos, s.player.pos) > 10) break; } } m.walk.lost = true; run(s, 14); expect(m.walk.lost).toBe(false); expect(d2(m.pos, s.player.pos)).toBeLessThan(6); expect(m.fallbacks).toBe(0);
  });
  it('reports what it can see: how many, where and how far, and nothing it cannot see', async () => {
    const heard = async (x: number, z: number) => { const s = await field(x, z, 'aditya', 'recruit'), said: string[] = []; s.player.yaw = -1; run(s, 9, { crouch: true }, () => { for (const e of s.combat.events) if (e.type === 'bark') said.push(e.text); }); s.dispose(); sim = null; return said.join(' | '); };
    expect(await heard(0, 60)).not.toMatch(/metres|paces/); let near = ''; for (const [x, z] of [[20, -60], [14, -50], [24, -28], [30, -64]]) { near = await heard(x, z); if (/metres|paces/.test(near)) break; } expect(near).toMatch(/(one|two|three|four).*(north|south|east|west).*\d+ (metres|paces)/i);
  }, 20_000);
});

describe('enemies stay fair', () => {
  it('do not know what nobody saw or heard', async () => { const s = await field(0, 60); run(s, 30); for (const e of s.combat.enemies.list) { expect(e.known).toBeNull(); expect(e.engaged).toBe(false); } });
  it('hear a door only from close by', async () => { const s = await field(0, 60); const e = s.combat.enemies.list[0]; s.combat.noise({ at: { x: e.pos.x + 40, y: e.pos.y, z: e.pos.z }, radius: 13, kind: 'door', by: 'player' }); run(s, 1); expect(e.known).toBeNull(); s.combat.noise({ at: { x: e.pos.x + 6, y: e.pos.y, z: e.pos.z }, radius: 13, kind: 'door', by: 'player' }); run(s, 1); expect(e.state).not.toBe('patrol'); expect(e.engaged).toBe(false); });
  it('miss a comrade who stops answering, and go to look where he should be, not where the player is', async () => {
    const s = await field(0, 60), gone = s.combat.enemies.get('crew_tall')!; s.combat.health.hurt(gone.id, 999); gone.fall(); const looked: { x: number; z: number }[] = []; let engaged = false; run(s, 110, {}, () => { for (const e of s.combat.enemies.list) { if (e.engaged) engaged = true; if (e !== gone && e.known) looked.push({ x: e.known.x, z: e.known.z }); } }); expect(looked.length).toBeGreaterThan(0); expect(engaged).toBe(false); for (const p of looked) expect(d2(p, s.player.pos)).toBeGreaterThan(40);
  }, 20_000);
});

describe('first person only', () => {
  it('has one camera, no other view and no switch anywhere in the game', () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(d, f.name)) : /\.tsx?$/.test(f.name) ? [join(d, f.name)] : [])), bad: string[] = [];
    for (const f of files('src')) if (/third.?person|thirdPerson|cameraMode|toggleView|OrbitControls|shoulderCam/i.test(readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))) bad.push(f); expect(bad).toEqual([]);
  });
  it('stays at the player\'s eyes while talking, fighting and lying hurt', async () => {
    const s = await field(44, -30), p = s.player, view = new PlayerCamera(new THREE.PerspectiveCamera(70, 1.6), s.physics); let off = 0; const look = () => { view.update(p, 1, DT, 70, 1); off = Math.max(off, Math.hypot(view.camera.position.x - p.pos.x, view.camera.position.z - p.pos.z)); expect(view.camera.position.y).toBeGreaterThan(p.pos.y); };
    for (const e of s.combat.enemies.list) e.told({ ...p.pos }); run(s, 6, { aim: true, fire: true }, look); s.combat.health.hurt('player', 999); run(s, 1, {}, look); expect(off).toBeLessThan(0.3);
    const o = s.people.get('elder')!; p.teleport(o.x + 1.4, o.z + 0.5); run(s, 0.3); face(s, o.x, o.z); s.beginInteraction(); off = 0; run(s, 1, {}, look); expect(off).toBeLessThan(0.3);
  });
});
