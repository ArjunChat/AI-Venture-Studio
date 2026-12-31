import { expect } from 'vitest';
import type { DialogueChoice, DialogueLine } from '../../src/data/dialogue/mission01';
import { NavGrid } from '../../src/game/ai/NavGrid';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { Simulation } from '../../src/game/core/Simulation';
import type { MissionPackage } from '../../src/game/missions/MissionPackage';
import type { SaveGame } from '../../src/game/save/SaveManager';
import { levelOf } from '../../src/game/world/Level';
import { DT, face, run, walkTo } from './helpers';

const grids = new Map<MissionPackage, NavGrid>();
/** The ground of a mission as somebody sees it who has not yet met a locked door. */
export function navOf(pkg: MissionPackage) { let n = grids.get(pkg); if (!n) { const l = levelOf(pkg.level); grids.set(pkg, (n = new NavGrid(l.terrain, l.layout.colliders))); } return n; }
type Box = { pos: readonly number[]; half: readonly number[]; quat: readonly number[] };
/** How much room there is around a place, for somebody whose feet are at `y`. */
function room(boxes: readonly Box[], x: number, y: number, z: number) {
  let best = 1;
  for (const { pos, half, quat: [qx, qy, qz, qw] } of boxes) {
    if (pos[1] + half[1] < y + 0.4 || pos[1] - half[1] > y + 1.6 || Math.abs(pos[0] - x) > half[0] + half[2] + 1 || Math.abs(pos[2] - z) > half[0] + half[2] + 1 || Math.abs(qx) > 0.05 || Math.abs(qz) > 0.05) continue;
    const a = 2 * Math.atan2(qy, qw), dx = x - pos[0], dz = z - pos[2], u = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) - half[0], v = Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) - half[2]; best = Math.min(best, u > 0 || v > 0 ? Math.hypot(Math.max(u, 0), Math.max(v, 0)) : 0);
  }
  return best;
}
/** Walks a mission with the inputs a player has. Conversations are heard line by line and every choice is made by its words. */
export class MissionRun {
  readonly done: string[] = []; readonly said: string[] = []; completed = false; /** Keeps low, whatever else is asked. */ quiet = false;
  protected constructor(public s: Simulation, private readonly nav: NavGrid) {}
  static async begin(pkg: MissionPackage, id: CharacterId, save?: SaveGame) {
    let r: MissionRun | null = null; const events = { onObjectiveComplete: (o: { id: string }) => void r?.done.push(o.id), onMissionComplete: () => { if (r) r.completed = true; } };
    const s = await Simulation.create(id, events, save, undefined, 'regular', save ? undefined : pkg); r = new MissionRun(s, navOf(pkg)); const step = s.fixedUpdate.bind(s); s.fixedUpdate = (i, dt) => step(r!.quiet ? { ...i, crouch: true, sprint: false } : i, dt); return r;
  }
  get goal() { return this.s.mission.current?.id ?? null; }
  /** Straight ahead, through doors. */
  through(...pts: [number, number][]) { const { s } = this; for (const [x, z] of pts) { for (let i = 0; i < 4 && !walkTo(s, x, z, 0.4, 8); i++) { const d = s.interaction.targets.find((t) => t.kind === 'door' && Math.hypot(t.x - s.player.pos.x, t.z - s.player.pos.z) < 2.2); if (d && d.verb === 'Open') { s.useDoor(d); run(s, 1.2); } } expect(Math.hypot(s.player.pos.x - x, s.player.pos.z - z), `through to ${x},${z} from ${s.player.pos.x.toFixed(1)},${s.player.pos.z.toFixed(1)}`).toBeLessThan(0.7); } }
  /** Finds a way over the ground and walks it, opening what stands in the way. */
  go(x: number, z: number, within = 0.8, again = true): void {
    const { s } = this, p = s.player.pos, path = (s.pkg.level.under ? s.level.nav : this.nav).path(p.x, p.z, x, z); expect(path, `a way from ${p.x.toFixed(0)},${p.z.toFixed(0)} to ${x},${z}`).toBeTruthy();
    // indoors along the middle of passages and doorways, as anybody would walk
    const boxes = s.layout.colliders as unknown as Box[], way: { x: number; z: number; tight: boolean }[] = []; let a = { x: p.x, z: p.z };
    const clear = (q: { x: number; z: number }) => { const y = s.terrain.heightAt(q.x, q.z), here = room(boxes, q.x, y, q.z); if (here > 0.46) return { ...q, tight: here < 0.8 }; let best = { x: q.x, z: q.z, tight: true }, most = here; for (const d of [0.15, 0.3, 0.45]) for (let k = 0; k < 12; k++) { const x = q.x + Math.cos(k * 0.5236) * d, z = q.z + Math.sin(k * 0.5236) * d, c = room(boxes, x, y, z); if (c > most + 0.02) { most = c; best = { x, z, tight: true }; } } return best; };
    if (!s.pkg.level.under) way.push(...path!.map((q) => ({ ...q, tight: false }))); else for (const b of path!) { const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.6)); for (let k = 1; k <= n; k++) { const q = clear({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n }); if (q.tight || k === n) way.push(q); } a = b; }
    way.push({ x, z, tight: false });
    for (const q of way) for (let i = 0; i < 6; i++) { if (walkTo(s, q.x, q.z, q === way[way.length - 1] ? within : q.tight ? 0.22 : 0.8, 14)) break; const d = s.interaction.current; if (d?.kind === 'door' && d.verb === 'Open') { s.useDoor(d); run(s, 1.2); } else if (i && s.doors.list.some((e) => Math.hypot(e.def.x - p.x, e.def.z - p.z) < 2.4)) { const a = Math.atan2(q.x - p.x, q.z - p.z) + (i % 2 ? 1.57 : -1.57); walkTo(s, p.x + Math.sin(a) * 1.5, p.z + Math.cos(a) * 1.5, 0.3, 3); } } // round a leaf that stands open into the street
    if (again && !s.pkg.level.under && Math.hypot(p.x - x, p.z - z) > within + 0.6) return this.go(x, z, within, false); // stepped aside into a doorway: look for the way once more
    expect(Math.hypot(p.x - x, p.z - z), `reach ${x},${z} (stopped at ${p.x.toFixed(1)},${p.z.toFixed(1)}, ${this.goal})`).toBeLessThan(within + 0.6);
  }
  /** Walks up to an object and uses it: the nearest open ground within reach, on a side from which it can be reached. */
  at(target: string, ...choices: RegExp[]) {
    const npc = this.s.people.get(target), from = npc && { x: npc.x, z: npc.z }; this.near(target); for (let i = 0; i < 5 && npc && from && Math.hypot(npc.x - from.x, npc.z - from.z) > 0.6; i++) { from.x = npc.x; from.z = npc.z; if (this.sees(target)) break; this.near(target); } this.use(target, ...choices); // whoever is on their way somewhere has to be followed
  }
  private near(target: string) {
    const p = this.s.player.pos, o = this.s.pkg.objects.find((x) => x.id === target) ?? this.s.people.get(target)!, spots = [1.1, 1.4, 1.7, 2].flatMap((d) => Array.from({ length: 16 }, (_, i) => ({ x: o.x + Math.cos((i * Math.PI) / 8) * d, z: o.z + Math.sin((i * Math.PI) / 8) * d }))).filter((q) => this.nav.walkable(q.x, q.z) && this.nav.straight(q.x, q.z, o.x + (q.x - o.x) * 0.6, o.z + (q.z - o.z) * 0.6)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (const q of spots.filter((v) => (this.s.pkg.level.under ? this.s.level.nav : this.nav).path(p.x, p.z, v.x, v.z)).slice(0, 5)) { this.go(q.x, q.z, 0.35); if (this.sees(target)) break; }
  }
  private sees(target: string) { const { s } = this, t = s.interaction.get(target)!; run(s, 0.3); face(s, t.x, t.z); s.player.pitch = Math.atan2(t.y + (t.height ?? 1) - s.player.pos.y - s.player.eye, Math.hypot(t.x - s.player.pos.x, t.z - s.player.pos.z)); run(s, 0.1); return s.interaction.current?.id === target; }
  /** Looks at something or speaks to somebody, choosing by the given words where there is a choice. */
  use(target: string, ...choices: RegExp[]) {
    const { s } = this, npc = s.people.get(target), o = s.pkg.objects.find((x) => x.id === target); const at = () => npc ?? o!; run(s, 0.5);
    face(s, at().x, at().z); s.player.pitch = Math.atan2(s.interaction.get(target)!.y + (s.interaction.get(target)!.height ?? 1) - s.player.pos.y - s.player.eye, Math.hypot(at().x - s.player.pos.x, at().z - s.player.pos.z)); run(s, 0.1); this.press(target, ...choices);
  }
  private press(target: string, ...choices: RegExp[]) {
    const { s } = this;
    if (s.interaction.current?.id === target && s.interaction.current.kind === 'action') { expect(['done', 'moved'], target).toContain(s.act(target)); run(s, 0.3); return; }
    const i = s.beginInteraction(); expect(i?.target.id, `${target}, seen from ${s.player.pos.x.toFixed(1)},${s.player.pos.z.toFixed(1)}${s.combat.contact ? ' in a fight' : ''}${s.scene.current ? ` during ${s.scene.current.id}` : ''}, goal ${this.goal}`).toBe(target); const left = [...choices];
    const hear = (lines: DialogueLine[]) => { for (const l of lines) { this.said.push(l.text); s.hear(l, i!.target); if (l.choices) { const want = left.shift(), c: DialogueChoice | undefined = want ? l.choices.find((x) => want.test(x.label)) : l.choices[0]; expect(c, `${want} among ${l.choices.map((x) => x.label).join(' | ')}`).toBeTruthy(); s.choose(c!, i!.target); hear(c!.reply); } } };
    hear(i!.lines); expect(left, `every choice was offered by ${target}`).toHaveLength(0); s.endInteraction(i!.target); run(s, 0.7);
  }
  /** Turns to whichever companion is nearer. */
  squad(...choices: RegExp[]) {
    const { s } = this, p = s.player.pos; run(s, 2);
    for (let i = 0; i < 12; i++) {
      const near = () => [...s.combat.squad.members].sort((a, b) => Math.hypot(a.pos.x - p.x, a.pos.z - p.z) - Math.hypot(b.pos.x - p.x, b.pos.z - p.z))[0], m = near(), q = Array.from({ length: 24 }, (_, k) => ({ x: m.pos.x + Math.cos(k * 0.262) * 1.3, z: m.pos.z + Math.sin(k * 0.262) * 1.3 })).filter((o) => this.nav.walkable(o.x, o.z) && this.nav.straight(o.x, o.z, m.pos.x, m.pos.z)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; if (q && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) > 1.8) this.go(q.x, q.z, 0.4);
      for (let w = 0; w < 10; w++) { const n = near(); if (Math.hypot(n.pos.x - p.x, n.pos.z - p.z) > 1.9) walkTo(s, n.pos.x, n.pos.z, 1.7, 1); if (this.sees(n.id)) return this.press(n.id, ...choices); } // stands still until somebody has come to rest
    }
    expect.fail(`nobody to talk to at ${p.x.toFixed(1)},${p.z.toFixed(1)}: ${s.combat.squad.members.map((m) => `${m.id} ${m.pos.x.toFixed(1)},${m.pos.z.toFixed(1)} ${s.people.get(m.id)!.target.disabled}`)} sees ${s.interaction.current?.id}`);
  }
}
/** Fights the way a player does: aims at whoever can be seen and fires, until it is over or time is up. */
export function fightOver(m: MissionRun, pkg: MissionPackage, id: string, seconds: number) {
  const { s } = m, mine = pkg.encounters.find((e) => e.id === id)!.crew.map((c) => c.id); s.combat.health.get('player')!.health = 100; run(s, DT, { select: 'primary' } as never); run(s, 1);
  for (let t = 0; t < seconds && !s.story.decided(id as never); t++) {
    const p = s.player, eye = () => ({ x: p.pos.x, y: p.pos.y + p.eye, z: p.pos.z }), foes = s.combat.enemies.list.filter((e) => mine.includes(e.id) && e.active).sort((a, b) => Math.hypot(a.pos.x - p.pos.x, a.pos.z - p.pos.z) - Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z)), foe = foes.find((e) => s.combat.shots.clear(eye(), { x: e.pos.x, y: e.pos.y + 1.2, z: e.pos.z })) ?? foes[0]; if (!foe) { run(s, 1); continue; }
    s.combat.health.get('player')!.health = Math.max(60, s.combat.health.get('player')!.health);
    run(s, 0.5, { aim: true }, () => aim()); run(s, 0.5, { aim: true, fire: t % 2 === 0 }, () => aim());
    function aim() { const e = eye(); p.yaw = Math.atan2(e.x - foe!.pos.x, e.z - foe!.pos.z); p.pitch = Math.atan2(foe!.pos.y + 1.15 - e.y, Math.hypot(foe!.pos.x - e.x, foe!.pos.z - e.z)); }
  }
}
