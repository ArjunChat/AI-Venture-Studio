import type { Point } from './NavGrid';
import type { Difficulty } from '../../data/combat/difficulty';
import type { CombatEvent, Vec3 } from '../combat/events';
import type { HealthSystem } from '../combat/Health';
import { EnemyBrain, type EnemyDef, type EnemyWorld } from './EnemyBrain';
import { stepNoise, type Noise, type Sightable } from './Perception';
import type { Neighbour } from './Walker';

/** Looks per second near the player, and far away. */
const NEAR = 6, FAR = 30, SHARE = 0.32;
export type EnemySave = Record<string, 'down' | 'gone'>;

/** All opponents in the valley: when they look, what they share and who may shoot. */
export class EnemyForce {
  readonly list: EnemyBrain[] = []; /** Who belongs together. Nobody knows of people in another place. */ private readonly groups = new Map<string, EnemyBrain[]>(); private tick = 0; private readonly shooters = new Set<EnemyBrain>(); private readonly due: number[] = []; private stepIn = 0; private quiet = 99;
  readonly world: EnemyWorld; private rules: Difficulty;
  constructor(base: Omit<EnemyWorld, 'raise' | 'claim' | 'release' | 'comrades'>, private readonly health: HealthSystem, private readonly emit: (e: CombatEvent) => void) {
    this.rules = base.rules; const self = this as EnemyForce;
    this.world = Object.assign(Object.create(base) as EnemyWorld, {
      raise: (by: EnemyBrain, p: Vec3) => { let n = 0; for (const e of this.list) if (e !== by && e.active && e.group === by.group) { e.told(p); n++; } this.emit({ type: 'alarm', by: by.id, reached: n }); },
      claim: (e: EnemyBrain) => { if (this.shooters.has(e)) return true; if (this.shooters.size >= self.rules.attackers) return false; this.shooters.add(e); return true; },
      release: (e: EnemyBrain) => { this.shooters.delete(e); }, comrades: (of: EnemyBrain) => this.groups.get(of.group)!,
    });
  }
  /** Those who give up make for `exit`. */ spawn(defs: readonly EnemyDef[], exit: Point, saved: EnemySave = {}, group = '') { for (const d of defs) { if (this.list.some((e) => e.id === d.id)) continue; const e = new EnemyBrain(d, exit, this.world, this.health.add(d.id, this.world.rules.enemyHealth), group); const mates = this.groups.get(group); if (mates) mates.push(e); else this.groups.set(group, [e]); if (saved[d.id]) e.settleAs(saved[d.id]); this.list.push(e); this.due.push(0); } }
  clear() { for (const e of this.list) this.health.remove(e.id); this.list.length = 0; this.groups.clear(); this.due.length = 0; this.shooters.clear(); }
  get(id: string) { return this.list.find((e) => e.id === id); }
  get active() { return this.list.filter((e) => e.active); }
  /** Somebody is fighting right now, or was a moment ago. */ get contact() { return this.quiet < 4 && this.list.some((e) => e.active) && this.list.length > 0; }
  /** The most certain enemy, 0 to 1. */ get awareness() { return this.list.reduce((m, e) => (e.active ? Math.max(m, e.awareness) : m), 0); }
  noise(n: Noise) { if (n.kind === 'power') { const c = this.active.sort((a, b) => Math.hypot(a.pos.x - n.at.x, a.pos.z - n.at.z) - Math.hypot(b.pos.x - n.at.x, b.pos.z - n.at.z))[0]; c?.hear(n); return; } for (const e of this.list) e.hear(n); }

  update(dt: number, people: readonly Neighbour[]) {
    this.rules = this.world.rules; this.tick++; this.quiet = this.list.some((e) => e.state === 'alert' || e.state === 'cover') ? 0 : this.quiet + dt; if (!this.list.length) return;
    const threats = this.world.threats(), lead = threats[0];
    if ((this.stepIn -= dt) <= 0) { this.stepIn = SHARE; for (const t of threats as readonly Sightable[]) { const r = stepNoise(t.speed, t.crouched) * t.profile; if (r > 0) this.noise({ at: t.pos, radius: r, kind: 'steps', by: t.id }); } }
    this.list.forEach((e, i) => {
      if (e.state === 'gone') return; const d = lead ? Math.hypot(e.pos.x - lead.pos.x, e.pos.z - lead.pos.z) : 0, every = d < 90 ? NEAR : FAR; this.due[i] += dt;
      if ((this.tick + i * 2) % every === 0) { e.think(this.due[i]); this.due[i] = 0; }
      const near: Neighbour[] = []; for (const o of this.list) if (o !== e && o.active && Math.abs(o.pos.x - e.pos.x) < 2 && Math.abs(o.pos.z - e.pos.z) < 2) near.push({ x: o.pos.x, z: o.pos.z, radius: 0.5 }); for (const p of people) if (Math.abs(p.x - e.pos.x) < 2 && Math.abs(p.z - e.pos.z) < 2) near.push(p);
      e.update(dt, near);
    });
  }
  serialize(): EnemySave { const s: EnemySave = {}; for (const e of this.list) if (!e.active || e.state === 'retreating') s[e.id] = e.state === 'incapacitated' ? 'down' : 'gone'; return s; }
}
