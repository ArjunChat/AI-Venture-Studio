import { expect } from 'vitest';
import type { DialogueChoice, DialogueLine } from '../../src/data/dialogue/mission01';
import { GHOST_SIGNAL } from '../../src/data/missions/mission02Package';
import { NavGrid } from '../../src/game/ai/NavGrid';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { Simulation } from '../../src/game/core/Simulation';
import type { SaveGame } from '../../src/game/save/SaveManager';
import { levelOf } from '../../src/game/world/Level';
import { face, run, walkTo } from './helpers';

const L = levelOf(GHOST_SIGNAL.level); export const NAV = new NavGrid(L.terrain, L.layout.colliders);
/** Walks Mission 02 with the inputs a player has. Conversations are heard line by line and every choice is made by its words. */
export class GhostRun {
  readonly done: string[] = []; readonly said: string[] = []; completed = false; /** Keeps low, whatever else is asked. */ quiet = false;
  private constructor(public s: Simulation) {}
  static async start(id: CharacterId, save?: SaveGame) {
    let r: GhostRun | null = null; const events = { onObjectiveComplete: (o: { id: string }) => void r?.done.push(o.id), onMissionComplete: () => { if (r) r.completed = true; } };
    const s = await Simulation.create(id, events, save, undefined, 'regular', save ? undefined : GHOST_SIGNAL); r = new GhostRun(s); const step = s.fixedUpdate.bind(s); s.fixedUpdate = (i, dt) => step(r!.quiet ? { ...i, crouch: true, sprint: false } : i, dt); return r;
  }
  get goal() { return this.s.mission.current?.id ?? null; }
  /** Straight ahead, through doors. */
  through(...pts: [number, number][]) { const { s } = this; for (const [x, z] of pts) { for (let i = 0; i < 4 && !walkTo(s, x, z, 0.4, 8); i++) { const d = s.interaction.targets.find((t) => t.kind === 'door' && Math.hypot(t.x - s.player.pos.x, t.z - s.player.pos.z) < 2.2); if (d && d.verb === 'Open') { s.useDoor(d); run(s, 1.2); } } expect(Math.hypot(s.player.pos.x - x, s.player.pos.z - z), `through to ${x},${z} from ${s.player.pos.x.toFixed(1)},${s.player.pos.z.toFixed(1)}`).toBeLessThan(0.7); } }
  /** Finds a way over the ground and walks it, opening what stands in the way. */
  go(x: number, z: number, within = 0.8) {
    const { s } = this, p = s.player.pos, path = NAV.path(p.x, p.z, x, z); expect(path, `a way from ${p.x.toFixed(0)},${p.z.toFixed(0)} to ${x},${z}`).toBeTruthy();
    for (const q of [...path!, { x, z }]) for (let i = 0; i < 6; i++) { if (walkTo(s, q.x, q.z, q === path![path!.length] ? within : 0.8, 14)) break; const d = s.interaction.current; if (d?.kind === 'door' && d.verb === 'Open') { s.useDoor(d); run(s, 1.2); } }
    expect(Math.hypot(p.x - x, p.z - z), `reach ${x},${z} (stopped at ${p.x.toFixed(1)},${p.z.toFixed(1)}, ${this.goal})`).toBeLessThan(within + 0.6);
  }
  /** Walks up to an object and uses it: the nearest open ground within reach, on a side from which it can be reached. */
  at(target: string, ...choices: RegExp[]) {
    const p = this.s.player.pos, o = this.s.pkg.objects.find((x) => x.id === target)!, spots = [1.1, 1.4, 1.7, 2].flatMap((d) => Array.from({ length: 16 }, (_, i) => ({ x: o.x + Math.cos((i * Math.PI) / 8) * d, z: o.z + Math.sin((i * Math.PI) / 8) * d }))).filter((q) => NAV.walkable(q.x, q.z) && NAV.straight(q.x, q.z, o.x + (q.x - o.x) * 0.6, o.z + (q.z - o.z) * 0.6)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
    for (const q of spots.slice(0, 5)) { this.go(q.x, q.z, 0.35); if (this.sees(target)) break; } this.use(target, ...choices);
  }
  private sees(target: string) { const { s } = this, t = s.interaction.get(target)!; run(s, 0.3); face(s, t.x, t.z); s.player.pitch = Math.atan2(t.y + (t.height ?? 1) - s.player.pos.y - s.player.eye, Math.hypot(t.x - s.player.pos.x, t.z - s.player.pos.z)); run(s, 0.1); return s.interaction.current?.id === target; }
  /** Looks at something or speaks to somebody, choosing by the given words where there is a choice. */
  use(target: string, ...choices: RegExp[]) {
    const { s } = this, npc = s.people.get(target), o = s.pkg.objects.find((x) => x.id === target); const at = () => npc ?? o!; run(s, 0.5);
    face(s, at().x, at().z); s.player.pitch = Math.atan2(s.interaction.get(target)!.y + (s.interaction.get(target)!.height ?? 1) - s.player.pos.y - s.player.eye, Math.hypot(at().x - s.player.pos.x, at().z - s.player.pos.z)); run(s, 0.1); this.press(target, ...choices);
  }
  private press(target: string, ...choices: RegExp[]) {
    const { s } = this;
    if (s.interaction.current?.id === target && s.interaction.current.kind === 'action') { expect(s.encounter.act(target)).toBe('done'); run(s, 0.3); return; }
    const i = s.beginInteraction(); expect(i?.target.id, `${target}, seen from ${s.player.pos.x.toFixed(1)},${s.player.pos.z.toFixed(1)}${s.combat.contact ? ' in a fight' : ''}${s.scene.current ? ` during ${s.scene.current.id}` : ''}, goal ${this.goal}`).toBe(target); const left = [...choices];
    const hear = (lines: DialogueLine[]) => { for (const l of lines) { this.said.push(l.text); s.hear(l, i!.target); if (l.choices) { const want = left.shift(), c: DialogueChoice | undefined = want ? l.choices.find((x) => want.test(x.label)) : l.choices[0]; expect(c, `${want} among ${l.choices.map((x) => x.label).join(' | ')}`).toBeTruthy(); s.choose(c!, i!.target); hear(c!.reply); } } };
    hear(i!.lines); expect(left, `every choice was offered by ${target}`).toHaveLength(0); s.endInteraction(i!.target); run(s, 0.7);
  }
  /** Turns to whichever companion is nearer. */
  squad(...choices: RegExp[]) {
    const { s } = this, p = s.player.pos; run(s, 2);
    for (let i = 0; i < 12; i++) {
      const near = () => [...s.combat.squad.members].sort((a, b) => Math.hypot(a.pos.x - p.x, a.pos.z - p.z) - Math.hypot(b.pos.x - p.x, b.pos.z - p.z))[0], m = near(), q = Array.from({ length: 24 }, (_, k) => ({ x: m.pos.x + Math.cos(k * 0.262) * 1.3, z: m.pos.z + Math.sin(k * 0.262) * 1.3 })).filter((o) => NAV.walkable(o.x, o.z) && NAV.straight(o.x, o.z, m.pos.x, m.pos.z)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; if (q && Math.hypot(m.pos.x - p.x, m.pos.z - p.z) > 1.8) this.go(q.x, q.z, 0.4);
      for (let w = 0; w < 10; w++) { const n = near(); if (Math.hypot(n.pos.x - p.x, n.pos.z - p.z) > 1.9) walkTo(s, n.pos.x, n.pos.z, 1.7, 1); if (this.sees(n.id)) return this.press(n.id, ...choices); } // stands still until somebody has come to rest
    }
    expect.fail(`nobody to talk to at ${p.x.toFixed(1)},${p.z.toFixed(1)}: ${s.combat.squad.members.map((m) => `${m.id} ${m.pos.x.toFixed(1)},${m.pos.z.toFixed(1)} ${s.people.get(m.id)!.target.disabled}`)} sees ${s.interaction.current?.id}`);
  }
}
export interface Plan { view?: RegExp; sent?: RegExp; phone?: RegExp; /** Which way over the ravine. */ cross?: 'ford' | 'bell' | 'west'; yard?: RegExp; karan?: RegExp; briefing?: RegExp; battery?: RegExp; dar?: RegExp; optional?: boolean }
/** From the road head to the headwall. */
export function playGhostSignal(r: GhostRun, p: Plan = {}, until?: string, from?: string) {
  let on = !from;
  const step = (id: string, f: () => void) => { if (id === from) on = true; if (!on) return; if (until === id || r.done.includes('stop')) { r.done.push('stop'); return; } f(); };
  step('m2_brief', () => { r.go(-56.5, 165); r.use('officer', /struck/); });
  step('m2_trail', () => r.go(-90.2, 104.6)); step('m2_signs', () => { r.at('trail_cairn'); r.at('trail_stone'); });
  step('m2_camp', () => r.go(-41, 47.6)); step('m2_search', () => { for (const id of ['camp_fire', 'camp_beds', 'camp_batteries', 'camp_aerial']) r.at(id); });
  step('m2_set', () => r.at('camp_radio')); step('m2_judge', () => { r.go(-41, 48); r.squad(p.view ?? /by themselves/); });
  step('m2_relay', () => r.go(97, 7)); step('m2_source', () => { r.at('relay_cable'); r.at('relay_rack'); r.at('relay_log'); });
  step('m2_tape', () => { r.at('relay_recorder', p.sent ?? /Keep it/); if (p.phone) r.at('relay_phone', p.phone); });
  step('m2_settlement', () => { if (p.phone) { run(r.s, 60); if (p.optional) r.at('gauge_e'); r.at('halt_sheet'); } if (p.optional) r.at('shed_waybill'); if (p.cross === 'bell') { r.at('bridge_bell'); run(r.s, 14); r.go(60, 6); } if (!p.phone && (p.cross ?? 'west') === 'west') { r.go(-84, 6); r.go(-86, -24); } if (p.yard) { r.quiet = true; r.go(-34, -66); r.at('yard_wall', p.yard); r.quiet = false; run(r.s, 45); } r.go(-64, -76); r.quiet = true; r.go(-63, -114); r.go(-44, -117.4); r.go(-32, -117.6); r.go(-22, -116.6); r.quiet = false; });
  step('m2_survivor', () => {
    r.quiet = true; r.go(-23.6, -110); r.through([-23.4, -106], [-22.6, -102.8], [-20.6, -102.8], [-20.1, -104.2]); r.quiet = false; run(r.s, 1); r.use('karan', p.karan ?? /Lie still/);
  });
  step('m2_report', () => { r.through([-20.4, -102.8], [-22.8, -102.8], [-24.6, -105.1]); r.use('clinic_radio', p.briefing ?? /frankly/); });
  step('m2_hide', () => { r.through([-23.5, -102], [-23.5, -98.8]); r.go(-119.6, -58); }); step('m2_dar', () => r.use('dar', p.battery ?? /Take the battery/, p.dar ?? /health post/));
  step('m2_dawn', () => r.at('hide_glasses'));
}
