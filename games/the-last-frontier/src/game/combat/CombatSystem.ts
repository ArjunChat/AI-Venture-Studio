import type RAPIER from '@dimforge/rapier3d-compat';
import { DIFFICULTY, type DifficultyId } from '../../data/combat/difficulty';
import type { WeaponId } from '../../data/combat/weapons';
import { clamp, mulberry32 } from '../../utils/math';
import type { EnemyBrain } from '../ai/EnemyBrain';
import { EnemyForce } from '../ai/EnemyForce';
import type { NavGrid } from '../ai/NavGrid';
import type { Noise, Sightable } from '../ai/Perception';
import type { Neighbour } from '../ai/Walker';
import type { PlayerController } from '../player/PlayerController';
import type { MoveIntent } from '../player/PlayerState';
import type { Trait } from '../../data/combat/squad';
import { Squad, type Leader } from '../squad/Squad';
import type { TerrainData } from '../world/terrainData';
import { Arsenal } from './Arsenal';
import { Ballistics, direction, scatter, zoneDamage, type Body, type ShotHit } from './Ballistics';
import type { CombatEvent, SurfaceKind, Vec3 } from './events';
import type { Firearm } from './Firearm';
import { HealthSystem } from './Health';

const RAD = Math.PI / 180;
/** A round steel target. Missions place them; the combat system only reports hits. */
export interface Plate { id: string; x: number; y: number; z: number; radius: number }
export interface CombatDeps {
  world: RAPIER.World; surfaces: ReadonlyMap<number, SurfaceKind>; player: PlayerController; nav: NavGrid; terrain: TerrainData; surfaceAt(x: number, z: number, near: number): number;
  difficulty: DifficultyId; trait: Trait; /** People who must never be hit. */ civilians(): Iterable<Body>;
  /** The place forbids shooting here. */ safe(x: number, z: number): boolean; exit: { x: number; z: number }; handle(target: string, by: string): void;
}

/** Everything about fighting that is the same in every mission: the player's weapons, shots, damage, noise, enemies and squad. Missions feed it people and read its events. */
export class CombatSystem {
  /** What happened in the current step. Emptied when the next one starts. */ readonly events: CombatEvent[] = [];
  readonly emit = (e: CombatEvent) => { this.events.push(e); };
  readonly health = new HealthSystem(this.emit); readonly arsenal = new Arsenal('rifle', this.emit); readonly shots: Ballistics; readonly enemies: EnemyForce; readonly squad: Squad; readonly plates: Plate[] = [];
  private rules; private readonly rnd = mulberry32(4711); private kick = 0; private kickSide = 0; private swayAt = 0; private sinceFired = 99; private readonly me: Sightable; private seen: Sightable[] = [];
  /** Why the trigger is dead right now, for the HUD. */ hold: 'none' | 'zone' | 'friend' | 'wall' = 'none';

  constructor(private readonly d: CombatDeps) {
    this.rules = DIFFICULTY[d.difficulty]; const self = this as CombatSystem, p = d.player; this.shots = new Ballistics(d.world, d.surfaces, (c) => d.surfaces.has(c.handle));
    const h = this.rules.playerHealth; p.vitals = this.health.add('player', h.max, { delay: h.regenDelay, rate: h.regenRate }); p.onFall = (n) => { this.health.hurt('player', n, { floor: 1 }); };
    this.me = { id: 'player', side: 'player', pos: p.pos, profile: 1, get eye() { return p.eye; }, get standing() { return !p.down; }, get speed() { return p.move.horizontalSpeed; }, get crouched() { return p.crouched; } };
    const ground = (x: number, z: number, near: number) => (near > 500 ? d.terrain.heightAt(x, z) : d.surfaceAt(x, z, near));
    const leader: Leader = { pos: p.pos, get yaw() { return p.yaw; }, get speed() { return p.move.horizontalSpeed; }, get crouched() { return p.crouched; }, get vx() { return p.move.vx; }, get vz() { return p.move.vz; } };
    const base = { nav: d.nav, shots: this.shots, ground, emit: this.emit, get rules() { return self.rules; } };
    this.enemies = new EnemyForce(Object.create(base, { exit: { value: d.exit }, threats: { value: () => this.seen }, forest: { value: d.terrain.forestDensity }, shoot: { value: (e: EnemyBrain, gun: Firearm, at: Vec3, s: number) => this.npcShot(e, gun, at, s, this.rules.incoming) } }), this.health, this.emit);
    this.squad = new Squad(Object.create(base, { leader: { value: leader }, enemies: { value: () => this.enemies.list }, free: { value: () => this.weaponsFree }, handle: { value: (t: string, by: { id: string }) => d.handle(t, by.id) }, shoot: { value: (m: Body, gun: Firearm, at: Vec3, s: number) => this.npcShot(m, gun, at, s, this.rules.squadDamage) } }), d.trait);
  }
  get difficulty() { return this.rules.id; }
  /** Changing the difficulty mid-mission keeps everybody's share of health. */
  setDifficulty(id: DifficultyId) {
    const r = (this.rules = DIFFICULTY[id]), set = (k: string, max: number) => { const v = this.health.get(k); if (v) { v.health = v.fraction * max; v.max = max; } };
    set('player', r.playerHealth.max); this.d.player.vitals.recovery = { delay: r.playerHealth.regenDelay, rate: r.playerHealth.regenRate }; for (const m of this.squad.members) set(m.id, r.squadHealth); for (const e of this.enemies.list) set(e.id, r.enemyHealth);
  }
  /** The squad may shoot once somebody shoots at them, or once the player has opened fire. */
  get weaponsFree() { return this.enemies.contact || (this.sinceFired < 8 && this.enemies.list.length > 0 && !this.d.safe(this.d.player.pos.x, this.d.player.pos.z)); }
  get contact() { return this.enemies.contact; }
  private *people(): Iterable<Body> { yield this.me; yield* this.squad.members; }
  private *friends(): Iterable<Body> { yield* this.squad.members; yield* this.d.civilians(); }
  private *everyone(): Iterable<Body> { yield* this.enemies.list; yield* this.friends(); }

  /** Before the player moves: weapon handling, and what it does to movement. */
  control(intent: MoveIntent, dt: number): MoveIntent {
    const p = this.d.player, a = this.arsenal, w = a.weapon; if (p.down) return { x: 0, z: 0, sprint: false, jump: false, crouch: true };
    const eye = { x: p.pos.x, y: p.pos.y + p.eye, z: p.pos.z }, look = direction(p.viewYaw, p.viewPitch), wants = !!intent.fire || !!intent.aim; this.hold = 'none';
    if (w && wants) { const ahead = { x: eye.x + look.x * 0.72, y: eye.y - 0.12 + look.y * 0.72, z: eye.z + look.z * 0.72 }; if (!this.shots.clear(eye, ahead)) this.hold = 'wall'; }
    const aim = this.aimLine(eye, look, intent.aimPoint);
    if (w && this.hold === 'none') { if (this.d.safe(p.pos.x, p.pos.z)) this.hold = wants ? 'zone' : 'none'; else if (wants && this.shots.trace(eye, aim, w.def.range, this.everyone(), 'player').target?.side.match(/squad|civilian/)) this.hold = 'friend'; }
    const sprinting = intent.sprint && !intent.aim && !intent.fire && intent.z < 0, fired = a.update({ fire: !!intent.fire, aim: !!intent.aim, reload: !!intent.reload, select: intent.select ?? null }, { moving: clamp(p.move.horizontalSpeed / 3.2, 0, 1), sprinting: sprinting && p.move.horizontalSpeed > 3.6, crouched: p.crouched, grounded: p.grounded, blocked: this.hold === 'wall', hold: this.hold === 'zone' || this.hold === 'friend' }, dt), now = a.weapon;
    this.sinceFired += dt; if (fired) this.playerShot(fired, eye, aim);
    if (this.kick || this.kickSide) { const k = Math.min(1, dt * 7), r = this.kick * k, s = this.kickSide * k; p.pitch -= r; p.yaw -= s; this.kick -= r; this.kickSide -= s; if (this.kick < 1e-5) this.kick = this.kickSide = 0; }
    this.swayAt += dt; const held = now ? now.def.sway * a.aim * RAD * (p.crouched ? 0.5 : 1) * (1 + (1 - p.move.stamina / 100) * 1.2) : 0; p.driftYaw = Math.sin(this.swayAt * 0.83) * held + Math.sin(this.swayAt * 2.1) * held * 0.3; p.driftPitch = Math.sin(this.swayAt * 1.27 + 1) * held * 0.8;
    p.squared = !!now && (a.aim > 0.03 || a.sinceShot < 1.2 || !!intent.aim); p.move.pace = now ? now.def.mobility.carry + (now.def.mobility.aim - now.def.mobility.carry) * a.aim : 1;
    return p.squared ? { ...intent, sprint: false } : intent;
  }
  private aimLine(eye: Vec3, look: Vec3, at: Vec3 | null | undefined): Vec3 { if (!at) return look; const x = at.x - eye.x, y = at.y - eye.y, z = at.z - eye.z, l = Math.hypot(x, y, z); return l < 1.2 || (x * look.x + y * look.y + z * look.z) / l < 0.5 ? look : { x: x / l, y: y / l, z: z / l }; }

  private playerShot(gun: Firearm, eye: Vec3, aim: Vec3) {
    const p = this.d.player, a = this.arsenal, r = gun.def.recoil, d = scatter(aim, gun.spread(a.aim, clamp(p.move.horizontalSpeed / 3.2, 0, 1), p.crouched), this.rnd), hit = this.shots.trace(eye, d, gun.def.range, this.everyone(), 'player'); this.sinceFired = 0;
    const soft = (p.crouched ? 0.75 : 1) * (0.7 + 0.3 * a.aim), up = r.up * soft * (0.85 + this.rnd() * 0.3) * RAD, side = (this.rnd() * 2 - 1) * r.side * soft * RAD; p.pitch = Math.min(1.45, p.pitch + up); p.yaw += side; this.kick += up * r.settle; this.kickSide += side * r.settle;
    for (const t of this.plates) { const x = t.x - eye.x, y = t.y - eye.y, z = t.z - eye.z, along = x * d.x + y * d.y + z * d.z; if (along > 0 && along < hit.distance + 0.3 && Math.hypot(x - d.x * along, y - d.y * along, z - d.z * along) < t.radius) { hit.point = { x: eye.x + d.x * along, y: eye.y + d.y * along, z: eye.z + d.z * along }; hit.surface = 'metal'; hit.normal = { x: -d.x, y: -d.y, z: -d.z }; hit.distance = along; this.emit({ type: 'plate', id: t.id }); break; } }
    this.land('player', gun.def.id, eye, d, hit, zoneDamage(gun.damageAt(hit.distance), hit.zone ?? 'torso')); this.noise({ at: { ...p.pos }, radius: gun.def.loudness, kind: 'shot', by: 'player' });
  }
  private npcShot(by: Body, gun: Firearm, at: Vec3, spread: number, scale: number) {
    const from = { x: by.pos.x, y: by.pos.y + by.eye - 0.1, z: by.pos.z }, x = at.x - from.x, y = at.y - from.y, z = at.z - from.z, l = Math.hypot(x, y, z) || 1, d = scatter({ x: x / l, y: y / l, z: z / l }, spread, this.rnd), foes = by.side === 'enemy' ? this.people() : this.enemies.list;
    const hit = this.shots.trace(from, d, gun.def.range, foes, by.id); this.land(by.id, gun.def.id, from, d, hit, zoneDamage(gun.damageAt(hit.distance), hit.zone === 'head' && by.side === 'enemy' ? 'torso' : hit.zone ?? 'torso') * scale * 0.62); // hired men, not sharpshooters
    if (by.side === 'squad') this.noise({ at: { ...by.pos }, radius: gun.def.loudness, kind: 'shot', by: by.id });
  }
  private land(by: string, weapon: WeaponId, from: Vec3, d: Vec3, hit: ShotHit, damage: number) {
    this.emit({ type: 'shot', by, weapon, from, to: hit.point, normal: hit.normal, surface: hit.surface, target: hit.target?.id ?? null }); const t = hit.target;
    if (t && t.side !== 'civilian') { const fell = this.health.hurt(t.id, damage, { zone: hit.zone ?? 'torso', by, from }), e = this.enemies.get(t.id); if (e) { if (fell) e.fall(); else { e.hit(); e.pressed(0.5, from, by); } } const m = this.squad.get(t.id); if (m) { m.flinch = 1; if (fell) m.say('hurt'); } }
    if (!this.enemies.get(by)) for (const e of this.enemies.list) if (e.active && e.id !== t?.id) { const x = e.pos.x - from.x, y = e.pos.y + e.eye * 0.7 - from.y, z = e.pos.z - from.z, a = x * d.x + y * d.y + z * d.z; if (a > 0 && a < hit.distance + 1.5 && Math.hypot(x - d.x * a, y - d.y * a, z - d.z * a) < 1.8) e.pressed(0.3, from, by); }
  }
  noise(n: Noise) { this.enemies.noise(n); }

  /** After the player has moved: everybody else. */
  update(dt: number, bystanders: readonly Neighbour[]) {
    this.health.update(dt); const p = this.d.player.pos; this.seen = [this.me, ...this.squad.members.filter((m) => !m.down)];
    const crowd: Neighbour[] = [{ x: p.x, z: p.z, radius: 0.5 }, ...this.squad.members.map((m) => ({ x: m.pos.x, z: m.pos.z, radius: 0.45 })), ...bystanders]; this.enemies.update(dt, crowd);
    this.squad.update(dt, [...this.enemies.list.filter((e) => e.state !== 'gone').map((e) => ({ x: e.pos.x, z: e.pos.z, radius: 0.6 })), ...bystanders], this.contact, this.enemies.awareness);
    const w = this.arsenal.weapon; if (w && w.def.slot === 'primary' && w.reserve + w.rounds < w.def.magazine && this.squad.resupply(true)) w.reserve = Math.min(w.def.reserve, w.reserve + w.def.magazine * 2);
  }
  /** Scenery under a line of sight, for orders and for the third-person crosshair. */
  pointAt(from: Vec3, d: Vec3, max = 80): ShotHit { return this.shots.trace(from, d, max, [], 'player'); }
  /** People under the crosshair as well, so the weapon converges on them. */
  aimAt(from: Vec3, d: Vec3, max = 300): Vec3 { return this.shots.trace(from, d, max, this.everyone(), 'player').point; }
}
