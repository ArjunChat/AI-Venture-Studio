import { afterEach, describe, expect, it } from 'vitest';
import { ROUTINES } from '../../src/data/story/routines';
import { getNav, Simulation } from '../../src/game/core/Simulation';
import { DT, makeSim, run } from './helpers';

let sim: Simulation | null = null; afterEach(() => { sim?.dispose(); sim = null; });
async function field(x: number, z: number) { const s = (sim = await Simulation.create('aditya')); s.mission.restore({ missionId: 'm01_silent_valley', index: 5, finished: false }, []); s.player.teleport(x, z); run(s, 5); return s; }
const calm = (s: Simulation) => s.combat.enemies.list.forEach((e) => { s.combat.health.hurt(e.id, 999); e.fall(); });
/** A shot from somewhere, heard by whoever could hear it. */
const shot = (s: Simulation, x: number, z: number) => { s.combat.events.push({ type: 'shot', by: 'player', from: { x, y: 15, z }, to: { x, y: 15, z: z - 5 }, surface: 'earth' } as never); s.story.update(DT, null); run(s, 0.1); };
const d2 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('residents', () => {
  it('keep their own hours: everybody visits their places, nobody waits in a doorway or walks through a wall', async () => {
    const s = (sim = await makeSim()); s.player.teleport(0, 130); const been = new Map([...s.people.keys()].map((k) => [k, new Set<string>()])), blocked = new Map<string, number>(); let worst = 0, off = 0;
    run(s, 330, {}, () => { for (const [k, p] of s.people) { if (p.settled) been.get(k)!.add(p.station.place); const door = !p.walk.moving && s.doors.list.some((d) => Math.hypot(d.def.x - p.x, d.def.z - p.z) < 1); const t = door ? (blocked.get(k) ?? 0) + DT : 0; blocked.set(k, t); worst = Math.max(worst, t); if (!getNav().nearest(p.x, p.z, 0.8)) off++; } });
    expect(been.get('sentry')!.size).toBe(3); expect(been.get('signaller')!.size).toBeGreaterThan(2); expect(been.get('fourth')!.size).toBe(3); expect(been.get('elder')!.size).toBe(4); expect([...been.get('officer')!]).toEqual(['the command post']); expect(worst).toBeLessThan(3); expect(off).toBe(0);
  }, 30_000);
  it('wait where the mission needs them, and get on with their evening when it does not', async () => { const s = (sim = await makeSim()); s.mission.restore({ missionId: 'm01_silent_valley', index: 1, finished: false }, []); s.player.teleport(0, 80); run(s, 60); expect(s.people.get('officer')!.atPost).toBe(true); s.mission.restore({ missionId: 'm01_silent_valley', index: 4, finished: false }, []); const o = s.people.get('officer')!, seen = new Set<string>(); run(s, 150, {}, () => { if (o.settled) seen.add(o.station.place); }); expect(seen.has('the terrain board')).toBe(true); }, 20_000);
  it('go to cover at a shot they could hear, stay down, and come out when it has been quiet', async () => {
    const s = await field(-30, -20); s.story.world.talks.set('elder', 1); const e = s.people.get('elder')!, far = s.people.get('sentry')!; calm(s); const g = ROUTINES.elder.danger; shot(s, -30, -20); expect(e.mood).toBe('danger'); 
    run(s, 20); expect(d2(e, g)).toBeLessThan(1); expect(e.low).toBe(true); expect(far.mood).toBe('danger'); run(s, 25); expect(e.mood).toBe('routine'); expect(e.low).toBe(false); expect(s.story.did('gunfire')).toBe(true);
  }, 20_000);
  it('do not hear what is too far away, and practice on the range alarms nobody', async () => {
    const s = await field(0, 60); calm(s); shot(s, 13.4, 69); expect([...s.people.values()].some((p) => p.mood === 'danger')).toBe(false); shot(s, 150, -190); expect(s.people.get('sentry')!.mood).not.toBe('danger');
  });
  it('turn to each other when they meet, and are overheard once', async () => {
    const s = (sim = await makeSim()); s.player.teleport(-9, 57); let faced = false; const heard: string[] = []; run(s, 130, {}, () => { const a = s.people.get('officer')!, b = s.people.get('signaller')!; if (a.company === b && b.company === a) faced = true; for (const e of s.combat.events) if (e.type === 'bark') heard.push(e.text); });
    expect(faced).toBe(true); expect(heard.filter((t) => t === 'Read me 02:10 again.')).toHaveLength(1);
  }, 20_000);
});
