import { readFileSync } from 'node:fs';
import path from 'node:path';
import RAPIER from '@dimforge/rapier3d-compat';
import { describe, expect, it } from 'vitest';
import { DIALOGUE } from '../../src/data/dialogue/mission01';
import { CHARACTERS } from '../../src/data/characters/characters';
import { HABITS, NPCS } from '../../src/data/world/npcs';
import { DEFAULT_OUTFITS, NPC_OUTFITS, optionsFor, partsFor, sanitizeOutfit, SLOTS } from '../../src/game/characters/Customization';
import { EXPRESSIONS, FACE_UNITS } from '../../src/game/characters/FaceController';
import { GAITS, gaitWeights, hipHeading, MotionMachine, type GaitTable } from '../../src/game/characters/motion';
import { arkitPose, DialoguePerformance, estimateSpeech, REACTION, TALK_CLIP, VISEMES } from '../../src/game/narrative/DialoguePerformance';
import { parseSave } from '../../src/game/save/SaveManager';
import { ROUTINES } from '../../src/data/story/routines';
import { getNav } from '../../src/game/core/Simulation';
import { makeSim, run } from './helpers';

const PUBLIC = path.resolve(import.meta.dirname, '../../public/assets/characters');
const glb = (f: string) => { const b = readFileSync(path.join(PUBLIC, f)); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()); };
const clips = (g: string) => [...glb(`anims_${g}.glb`).animations, ...glb(`emotes_${g}.glb`).animations] as { name: string; extras: Record<string, number>; channels: { target: { node: number; path: string } }[] }[];

describe('character assets', () => {
  it.each(CHARACTERS.map((c) => c.id))('%s has every part any outfit can ask for, on one skeleton', (id) => {
    const j = glb(`${id}.glb`), names = new Set(j.nodes.map((n: { name: string }) => n.name)); expect(j.skins).toHaveLength(1);
    for (const { slot } of SLOTS) for (const o of optionsFor(id, slot)) for (const hat of ['none', 'cap']) {
      const p = partsFor(id, sanitizeOutfit(id, { ...DEFAULT_OUTFITS[id], headgear: hat, [slot]: o.id })); for (const n of [...p.body, ...p.gear]) expect(names, `${id} ${slot}=${o.id}`).toContain(n);
    }
  });
  it.each(['sentry', 'elder'])('%s has every part of its outfit', (id) => { const names = new Set(glb(`${id}.glb`).nodes.map((n: { name: string }) => n.name)), p = partsFor(id, NPC_OUTFITS[id]); for (const n of [...p.body, ...p.gear]) expect(names).toContain(n); });
  it('carries all face units on the head', () => { for (const id of [...CHARACTERS.map((c) => c.id), 'sentry', 'elder']) { const j = glb(`${id}.glb`), head = j.meshes[j.nodes.find((n: { name: string }) => n.name === 'head').mesh]; expect(head.extras?.targetNames ?? j.nodes.find((n: { name: string }) => n.name === 'head').extras?.targetNames).toEqual([...FACE_UNITS]); } });
  it.each(['m', 'f'])('has every clip the code names, with root motion and measured gait speeds (%s)', (g) => {
    const all = new Map(clips(g).map((c) => [c.name, c])), root = glb(`anims_${g}.glb`).nodes.findIndex((n: { name: string }) => n.name === 'b_root'); expect(root).toBeGreaterThanOrEqual(0);
    let last = 0; for (const n of GAITS) { const c = all.get(n)!; expect(c.extras.speed).toBeGreaterThan(last); last = c.extras.speed; expect(c.extras.phase).toBeGreaterThanOrEqual(0); expect(c.channels.some((x) => x.target.node === root && x.target.path === 'translation')).toBe(true); }
    for (const n of [...Object.values(TALK_CLIP), ...Object.values(HABITS).flat(), 'idle', 'crouch', 'turnL', 'turnR', 'listen']) expect(all.has(n), n).toBe(true);
    const ctx = { player: 'rohan', playerName: '', officerName: '', squadName: '', flags: new Set<string>() } as const;
    for (const f of Object.values(DIALOGUE)) for (const objective of [null, 'enter_fob', 'speak_officer', 'speak_squad', 'visit_briefing', 'complete']) for (const l of f({ ...ctx, objective }).flatMap((l) => [l, ...(l.choices ?? []).flatMap((c) => c.reply)])) for (const n of [l.gesture, l.reactionGesture]) if (n) expect(all.has(n), n).toBe(true);
  });
});

describe('motion', () => {
  const table: GaitTable = { stroll: { speed: 0.9, stride: 1.3 }, walk: { speed: 1.2, stride: 1.4 }, walkFast: { speed: 1.7, stride: 1.75 }, run: { speed: 3.2, stride: 2.2 }, sprint: { speed: 6.5, stride: 3.8 } };
  it('blends neighbouring gaits, always to a full weight', () => {
    let prev = gaitWeights(0, table); expect(prev.idle).toBe(1);
    for (let v = 0; v <= 7; v += 0.05) { const g = gaitWeights(v, table), sum = g.idle + Object.values(g.gaits).reduce((a, b) => a + b!, 0); expect(sum).toBeCloseTo(1, 6); expect(Object.keys(g.gaits).length).toBeLessThanOrEqual(2); if (v > 0.1) expect(Math.abs(g.stride - prev.stride)).toBeLessThan(0.25); prev = g; }
  });
  it('walks backwards instead of spinning the hips round', () => { expect(hipHeading(Math.PI)).toEqual({ hips: 0, reverse: true }); expect(hipHeading(0.5)).toEqual({ hips: 0.5, reverse: false }); expect(Math.abs(hipHeading(1.7).hips)).toBeLessThanOrEqual(1.15); });
  it('moves through jump, fall, landing and recovery', () => {
    const m = new MotionMachine(), go = (i: Partial<Parameters<MotionMachine['step']>[0]>) => m.step({ state: 'idle', speed: 0, ...i }, 1 / 60);
    expect(go({})).toBe('idle'); expect(go({ state: 'air', vy: 4 })).toBe('rise'); expect(go({ state: 'air', vy: -2 })).toBe('fall'); expect(go({ landed: 6 })).toBe('land'); expect(m.impact).toBeGreaterThan(0.4);
    for (let i = 0; i < 30; i++) go({}); expect(m.state).toBe('idle'); expect(m.impact).toBe(0); for (let i = 0; i < 20; i++) go({ turnRate: 2 }); expect(m.state).toBe('turn');
    expect(go({ state: 'walk', speed: 3 })).toBe('move'); expect(go({ state: 'crouch', speed: 1.5 })).toBe('crouchMove'); expect(go({ state: 'crouch' })).toBe('crouch');
  });
});

describe('outfits', () => {
  it('repairs unknown values and keeps valid ones', () => { expect(sanitizeOutfit('rohan', { uniform: 'nope', vest: 7 })).toEqual(DEFAULT_OUTFITS.rohan); expect(sanitizeOutfit('rohan', { uniform: 'arid' }).uniform).toBe('arid'); expect(sanitizeOutfit('rohan', null)).toEqual(DEFAULT_OUTFITS.rohan); });
  it('gives the four people four different silhouettes', () => { const kit = CHARACTERS.map((c) => { const o = DEFAULT_OUTFITS[c.id]; return [o.vest, o.pack, o.headgear, o.comms, o.scarf, o.facialHair].join(); }); expect(new Set(kit).size).toBe(4); });
  it('reads Stage 1 saves, and round-trips an outfit', async () => {
    const s = await makeSim('vikram'); s.outfit = sanitizeOutfit('vikram', { ...DEFAULT_OUTFITS.vikram, uniform: 'slate' }); const g = s.serialize(); expect(parseSave(JSON.parse(JSON.stringify(g)))?.customization.uniform).toBe('slate');
    expect(parseSave({ ...g, customization: { uniform: 'highland' } })?.customization).toEqual({ ...DEFAULT_OUTFITS.vikram, uniform: 'highland' }); s.dispose();
  });
});

describe('dialogue performance', () => {
  it('estimates speech from text and ends with a closed mouth', () => { const s = estimateSpeech('Radios cut out past the north gate. If you need us, use a flare.'); expect(s.duration).toBeGreaterThan(2); expect(s.duration).toBeLessThan(8); expect(s.visemes.length).toBeGreaterThan(20); expect(s.visemes.at(-1)!.v).toBe('rest'); for (let i = 1; i < s.visemes.length; i++) expect(s.visemes[i].t).toBeGreaterThanOrEqual(s.visemes[i - 1].t); });
  it('follows recorded timing, emotions and audio when a voice exists', () => {
    const log: string[] = [], p = new DialoguePerformance('Hello there.', { emotion: 'confident' }, { audio: 'a.ogg', duration: 2, emotions: [{ t: 1, emotion: 'sad' }] }, { onAudio: (a) => log.push(a), onEmotion: (e) => log.push(e), onEnd: () => log.push('end') });
    expect(p.emotion).toBe('confident'); for (let i = 0; i < 130; i++) p.update(1 / 60); expect(log).toEqual(['a.ogg', 'sad', 'end']); expect(p.mouth).toEqual({});
  });
  it('accepts ARKit curves from external lip-sync tools', () => { const p = new DialoguePerformance('Hm.', {}, { duration: 1, curves: { fps: 2, names: ['jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'tongueOut'], frames: [[0.2, 0.1, 0.4, 1], [0.6, 0, 0, 0]] } }); expect(p.mouth).toEqual({ jawOpen: 0.2, mouthSmile: 0.4 }); p.update(0.6); expect(p.mouth.jawOpen).toBe(0.6); expect(arkitPose(['browDown_L'], [0.5]).browDown).toBe(0.5); });
  it('uses only face units that exist', () => { for (const pose of [...Object.values(EXPRESSIONS), ...Object.values(VISEMES)]) for (const u of Object.keys(pose)) expect(FACE_UNITS).toContain(u); expect(Object.keys(REACTION).sort()).toEqual(Object.keys(EXPRESSIONS).sort()); });
});

describe('patrols', () => {
  it('keep every leg clear of obstacles and on level ground', async () => {
    const s = await makeSim(), world = s.physics.world;
    const people = new Set(s.interaction.targets.filter((t) => t.kind === 'npc').map((t) => `${t.x.toFixed(2)},${t.z.toFixed(2)}`)), doors = new Set(s.doors.list.map((d) => d.collider.handle));
    // A trunk is 0.24 m to each side. The old hand-drawn legs were tested with 0.34; paths come from the half-metre grid everybody shares now, which cuts four corners closer than 0.3.
    for (const n of NPCS) {
      const st = ROUTINES[n.id].stations, nav = getNav(), pts: { x: number; z: number }[] = [st[0]]; expect([st[0].x, st[0].z], n.id).toEqual([n.x, n.z]);
      for (const b of [...st.slice(1), st[0], ROUTINES[n.id].danger, st[0]]) { const a = pts[pts.length - 1], way = nav.path(a.x, a.z, b.x, b.z); expect(way, `${n.id} to ${b.x},${b.z}`).not.toBeNull(); pts.push(...way!); }
      let floor = s.surfaceAt(n.x, n.z, s.people.get(n.id)!.y);
      for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], N = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25)); for (let k = 0; k <= N; k++) {
        const x = a.x + ((b.x - a.x) * k) / N, z = a.z + ((b.z - a.z) * k) / N, y = s.surfaceAt(x, z, floor); expect(Math.abs(y - floor), `step for ${n.id} at ${x.toFixed(1)},${z.toFixed(1)}`).toBeLessThan(0.42); floor = y;
        expect(world.intersectionWithShape({ x, y: y + 1.05, z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(0.45, 0.24), undefined, undefined, undefined, undefined, (c) => !doors.has(c.handle) && !people.has(`${c.translation().x.toFixed(2)},${c.translation().z.toFixed(2)}`)) === null, `${n.id} at ${x.toFixed(1)},${z.toFixed(1)}`).toBe(true); } }
    }
    s.dispose();
  });
  it('walk while alone, stop for the player, and stay put when the mission needs them', async () => {
    const s = await makeSim(), squad = s.people.get('squad')!, sentry = s.people.get('sentry')!, t = s.interaction.targets.find((x) => x.id === 'squad')!; let far = 0;
    run(s, 25, {}, () => { far = Math.max(far, Math.abs(squad.z - 42)); }); expect(far).toBeGreaterThan(3); expect(t.z).toBeCloseTo(squad.z, 5);
    s.player.teleport(squad.x + 1.6, squad.z); run(s, 1); const { x, z } = squad; run(s, 20); expect(Math.hypot(squad.x - x, squad.z - z)).toBeLessThan(0.05);
    expect(sentry.x).toBeCloseTo(3.6, 1); s.dispose();
  });
});
