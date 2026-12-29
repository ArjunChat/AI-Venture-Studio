import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { INTERACTABLES } from '../../src/data/world/interactables';
import { DIALOGUE } from '../../src/data/dialogue/mission01';
import { MISSION_01 } from '../../src/data/missions/mission01';
import { NPCS } from '../../src/data/world/npcs';
import { CHARACTERS } from '../../src/data/characters/characters';
import { CameraController } from '../../src/game/camera/CameraController';
import { MissionManager } from '../../src/game/missions/MissionManager';
import { parseSave, SaveManager } from '../../src/game/save/SaveManager';
import { Simulation } from '../../src/game/core/Simulation';
import { DT, makeSim, run } from './helpers';

describe('missions', () => {
  it('ignores events that do not match the current objective', () => {
    const m = new MissionManager(MISSION_01); m.handle({ type: 'inspect', object: 'relay_console' }); m.handle({ type: 'talk', npc: 'officer' }); expect(m.index).toBe(0);
  });
  it('credits exploration done before the objective was active', () => {
    const m = new MissionManager(MISSION_01); m.handle({ type: 'discover', location: 'village' }); m.handle({ type: 'discover', location: 'forest' });
    m.handle({ type: 'enter', location: 'fob' }); m.handle({ type: 'talk', npc: 'officer' }); m.handle({ type: 'inspect', object: 'briefing_table' }); m.handle({ type: 'talk', npc: 'squad' });
    expect(m.current?.id).toBe('locate_comms');
  });
});

describe('content', () => {
  it('has dialogue for every interactable and NPC', () => { for (const id of [...INTERACTABLES, ...NPCS].map((x) => x.id)) expect(DIALOGUE[id], id).toBeTypeOf('function'); });
  it('never casts the player as their own officer or squad mate', async () => {
    for (const c of CHARACTERS) { const s = await makeSim(c.id); expect(s.narrative.officer).not.toBe(c.id); expect(s.narrative.squad).not.toBe(c.id); s.dispose(); }
  });
  it('mission targets all exist', () => {
    const ids = new Set([...INTERACTABLES, ...NPCS].map((x) => x.id));
    for (const { goal: g } of MISSION_01.objectives) { if (g.type === 'talk') expect(ids.has(g.npc)).toBe(true); if (g.type === 'inspect') expect(ids.has(g.object)).toBe(true); }
  });
});

describe('saves', () => {
  it('round-trips a game through IndexedDB', async () => {
    const s = await makeSim('rohan'); s.player.teleport(0, 60); run(s, 0.2); s.narrative.flags.add('asked_kestrel');
    const save = s.serialize('fps'), db = new SaveManager('t1'); expect(await db.saveGame(save)).toBe(true);
    const loaded = await new SaveManager('t1').loadGame(); expect(loaded).toEqual(save);
    const r = await Simulation.create(loaded!.characterId, {}, loaded!); run(r, 0.2);
    expect(r.mission.index).toBe(s.mission.index); expect(r.mission.index).toBe(1); expect(Math.hypot(r.player.pos.x - save.player.x, r.player.pos.z - save.player.z)).toBeLessThan(0.05); expect(r.narrative.flags.has('asked_kestrel')).toBe(true);
    await db.clearGame(); expect(await db.loadGame()).toBeNull(); s.dispose(); r.dispose();
  });
  it('rejects missing, corrupted and out-of-range data', async () => {
    const s = await makeSim(), good = s.serialize('tps'); s.dispose(); expect(parseSave(good)).not.toBeNull();
    const bad = [undefined, null, 'x', 42, [], {}, { ...good, version: 99 }, { ...good, characterId: 'nobody' }, { ...good, player: { ...good.player, x: NaN } }, { ...good, player: { ...good.player, z: 9999 } }, { ...good, mission: null }, { ...good, discovered: [1] }];
    for (const b of bad) expect(parseSave(b)).toBeNull();
  });
});

describe('cameras', () => {
  it('switches FPS/TPS without moving or turning the player', async () => {
    const s = await makeSim(); s.player.teleport(4, 130); run(s, 0.3); s.player.yaw = 0.7; const cam = new CameraController(new THREE.PerspectiveCamera(70, 1.6), s.physics); cam.set('fps', true);
    const tick = (n: number) => { for (let i = 0; i < n; i++) cam.update(s.player, 1, DT, 75, 1); }, before = { ...s.player.pos }, flat = () => Math.hypot(cam.camera.position.x - before.x, cam.camera.position.z - before.z);
    tick(60); expect(flat()).toBeLessThan(0.3); expect(cam.camera.position.y - before.y).toBeCloseTo(1.67, 1); expect(cam.hideBody).toBe(true);
    cam.toggle(); tick(150); expect(flat()).toBeGreaterThan(1.8); expect(cam.hideBody).toBe(false);
    cam.toggle(); tick(150); expect(flat()).toBeLessThan(0.3); expect(s.player.pos).toEqual(before); expect(s.player.yaw).toBe(0.7); s.dispose();
  });
  it('pulls the third-person camera in front of walls', async () => {
    const s = await makeSim(); s.player.teleport(-20, 67.4); run(s, 0.2); s.player.yaw = Math.PI; // back against the command block
    const cam = new CameraController(new THREE.PerspectiveCamera(70, 1.6), s.physics); cam.set('tps', true); for (let i = 0; i < 200; i++) cam.update(s.player, 1, DT, 75, 1);
    expect(cam.camera.position.z).toBeGreaterThan(66.5); s.dispose();
  });
});
