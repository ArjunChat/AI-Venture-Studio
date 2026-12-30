import RAPIER from '@dimforge/rapier3d-compat';
import { CAMERA, PHYSICS, PLAYER, STRIDE } from '../../app/gameConfig';
import { clamp, damp, dampAngle, wrapAngle } from '../../utils/math';
import { Vitals } from '../combat/Health';
import type { PhysicsManager } from '../physics/PhysicsManager';
import type { TerrainData } from '../world/terrainData';
import { PlayerMovement } from './PlayerMovement';
import type { MoveIntent, MoveState } from './PlayerState';

/** Height the player walks up without jumping, metres. */
const STEP = 0.42;

/** Kinematic capsule driven by Rapier's character controller. `pos` is the point between the feet. */
export class PlayerController {
  readonly pos = { x: 0, y: 0, z: 0 };
  readonly prev = { x: 0, y: 0, z: 0 };
  readonly move = new PlayerMovement();
  readonly collider: RAPIER.Collider;
  yaw = 0; pitch = 0; /** Where the shoulders point. They follow the view; only the player's shadow shows it. */ bodyYaw = 0;
  /** Steps taken. Every whole number is a foot coming down. */ gait = 0; prevGait = 0;
  /** Condition. The HealthSystem registers this object and is the only thing that changes it in play. */ vitals = new Vitals(100);
  private lift: { to: number; left: number } | null = null;
  /** Long falls report here. */ onFall: (damage: number) => void = (n) => { this.vitals.health = Math.max(1, this.vitals.health - n); };
  /** The weapon is up: no sprinting. */ squared = false;
  /** Slow drift of a held aim, added to the view and to every shot. */ driftYaw = 0; driftPitch = 0;
  /** The torch clipped to the shoulder strap. */ torch = false;
  grounded = false; crouched = false;
  eye: number = PLAYER.eyeStand;
  /** Says where the player will not go: into deep water. */ refuses: ((x: number, z: number) => boolean) | null = null;
  /** Events raised during the last update. */
  landedAt = 0; jumped = false;
  private airTime = 0;
  private readonly body: RAPIER.RigidBody;
  private readonly kcc: RAPIER.KinematicCharacterController;
  private half: number = PLAYER.standHalf;

  constructor(private physics: PhysicsManager, private terrain: TerrainData) {
    const w = physics.world;
    this.body = w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.collider = w.createCollider(RAPIER.ColliderDesc.capsule(this.half, PLAYER.radius), this.body);
    this.kcc = w.createCharacterController(0.02);
    this.kcc.enableAutostep(STEP, 0.2, false);
    this.kcc.enableSnapToGround(0.45);
    this.kcc.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.kcc.setMinSlopeSlideAngle((54 * Math.PI) / 180);
    this.kcc.setApplyImpulsesToDynamicBodies(false);
  }

  /** Condition from 0 to 100, whatever the difficulty allows as a maximum. */
  get health() { return this.vitals.fraction * 100; }
  set health(v: number) { this.vitals.health = (clamp(v, 0, 100) / 100) * this.vitals.max; }
  get down() { return this.vitals.down; }
  get viewYaw() { return this.yaw + this.driftYaw; } get viewPitch() { return this.pitch + this.driftPitch; }
  /** Top of the head above the feet. */ get height() { return (this.half + PLAYER.radius) * 2; }
  private get centre() { return this.half + PLAYER.radius; }

  teleport(x: number, z: number, y = this.terrain.heightAt(x, z) + 0.05) {
    this.lift = null;
    this.pos.x = x; this.pos.y = y; this.pos.z = z; Object.assign(this.prev, this.pos);
    this.move.stop(); this.airTime = 0; this.grounded = true;
    this.body.setTranslation({ x, y: y + this.centre, z }, true); this.body.setNextKinematicTranslation({ x, y: y + this.centre, z });
    this.physics.step();
  }
  look(dx: number, dy: number) { this.yaw = wrapAngle(this.yaw - dx); this.pitch = clamp(this.pitch - dy, -CAMERA.pitchLimit, CAMERA.pitchLimit); }

  private canStand() {
    const y = this.pos.y + PLAYER.standHalf + PLAYER.radius + 0.06;
    return !this.physics.world.intersectionWithShape({ x: this.pos.x, y, z: this.pos.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(PLAYER.standHalf, PLAYER.radius * 0.92), undefined, undefined, this.collider);
  }
  private setCrouch(on: boolean) {
    if (on === this.crouched || (!on && !this.canStand())) return;
    this.crouched = on; this.half = on ? PLAYER.crouchHalf : PLAYER.standHalf;
    this.collider.setHalfHeight(this.half);
    this.body.setTranslation({ x: this.pos.x, y: this.pos.y + this.centre, z: this.pos.z }, true);
  }

  private wedged = 0;
  /** A small step aside, if there is room for it. Pressed against a leaf that has swung open, the solver finds no way out by itself. */
  nudge(x: number, z: number) {
    const p = this.pos; if (this.physics.world.intersectionWithShape({ x: p.x + x, y: p.y + this.centre + 0.05, z: p.z + z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(this.half - 0.04, PLAYER.radius * 0.96), undefined, undefined, this.collider)) return;
    p.x += x; p.z += z; this.body.setTranslation({ x: p.x, y: p.y + this.centre, z: p.z }, true);
  }
  /** Height of a low edge right in front, or 0. Rapier's own stepping misses edges that lie close to a wall or a doorway. */
  private ledge(x: number, z: number) {
    const w = this.physics.world, p = this.pos, reach = PLAYER.radius + 0.1, hit = w.castRayAndGetNormal(new RAPIER.Ray({ x: p.x + x * reach, y: p.y + STEP + 0.06, z: p.z + z * reach }, { x: 0, y: -1, z: 0 }), STEP, true, undefined, undefined, this.collider); if (!hit || hit.normal.y < 0.75) return 0;
    const h = STEP + 0.06 - hit.timeOfImpact; return h > 0.05 && !w.intersectionWithShape({ x: p.x + x * 0.14, y: p.y + this.centre + h + 0.04, z: p.z + z * 0.14 }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(this.half, PLAYER.radius), undefined, undefined, this.collider) ? h : 0;
  }
  /** Carries the feet over that edge at a steady rate, so the eyes rise smoothly instead of jumping. */
  private climb(want: { x: number; z: number }, far: number, dt: number) {
    const l = this.lift!, p = this.pos; this.kcc.disableSnapToGround(); this.kcc.computeColliderMovement(this.collider, { x: want.x, y: Math.max(0, Math.min(l.to - p.y, 1.6 * dt)), z: want.z }); const d = this.kcc.computedMovement(); this.kcc.enableSnapToGround(0.45);
    const under = this.physics.world.castRay(new RAPIER.Ray({ x: p.x + d.x, y: l.to, z: p.z + d.z }, { x: 0, y: -1, z: 0 }), 0.06, true, undefined, undefined, this.collider); this.move.vy = 0; l.left -= dt; if (under || l.left <= 0 || far < 1e-3) this.lift = null; return d;
  }

  /** One fixed simulation step. */
  update(intent: MoveIntent, dt: number, push?: { x: number; z: number }) {
    Object.assign(this.prev, this.pos); this.prevGait = this.gait;
    this.landedAt = 0;
    this.setCrouch(intent.crouch);
    const m = this.move;
    this.jumped = m.update(intent, this.yaw, this.grounded, this.crouched, dt);
    if (this.jumped) this.kcc.disableSnapToGround(); else if (m.vy <= 0) this.kcc.enableSnapToGround(0.45);

    const want = { x: (m.vx + (push?.x ?? 0)) * dt, y: m.vy * dt, z: (m.vz + (push?.z ?? 0)) * dt }, r = this.refuses; if (r) { const p = this.pos; if (want.x && r(p.x + Math.sign(want.x) * 0.3, p.z)) want.x = m.vx = 0; if (want.z && r(p.x, p.z + Math.sign(want.z) * 0.3)) want.z = m.vz = 0; }
    const far = Math.hypot(want.x, want.z); this.kcc.computeColliderMovement(this.collider, want);
    let d: { x: number; y: number; z: number } = this.kcc.computedMovement();
    if (this.grounded && !this.lift && !this.jumped && far > 1e-3 && Math.hypot(d.x, d.z) < far * 0.5) { const h = this.ledge(want.x / far, want.z / far); if (h) this.lift = { to: this.pos.y + h + 0.03, left: 0.5 }; }
    if (this.lift) d = this.climb(want, far, dt);
    // On the edge of a sill the solver can refuse to move although there is room. Then the feet are lifted over it.
    this.wedged = this.grounded && !this.lift && far > 1e-3 && Math.hypot(d.x, d.z) < far * 0.05 ? this.wedged + 1 : 0;
    if (this.wedged > 10) { const a = { x: (want.x / far) * 0.05, y: 0.06, z: (want.z / far) * 0.05 }; if (!this.physics.world.intersectionWithShape({ x: this.pos.x + a.x, y: this.pos.y + this.centre + a.y, z: this.pos.z + a.z }, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(this.half, PLAYER.radius), undefined, undefined, this.collider)) { d = a; this.wedged = 0; } }
    const fall = -m.vy, was = this.grounded;
    // Held up between a step and a door frame, the solver finds no ground, yet nobody falls while they are not moving. Without this the fall would add up and hurt.
    const held = !this.jumped && m.vy < -2 && d.y > m.vy * dt * 0.2; this.grounded = (held || this.lift !== null || this.kcc.computedGrounded()) && m.vy <= 0.01;
    this.pos.x += d.x; this.pos.y += d.y; this.pos.z += d.z;
    if (m.vy > 0 && d.y < m.vy * dt * 0.4) m.vy = 0; // bumped a ceiling
    // Bleed off velocity that collisions absorbed, so animation and momentum match real motion.
    const rx = d.x / dt, rz = d.z / dt;
    if (Math.hypot(rx, rz) < m.horizontalSpeed * 0.7) { m.vx = damp(m.vx, rx, 18, dt); m.vz = damp(m.vz, rz, 18, dt); }

    if (this.grounded) {
      if (!was && this.airTime > 0.18) {
        this.landedAt = fall;
        if (fall > PLAYER.safeFallSpeed) this.onFall((fall - PLAYER.safeFallSpeed) * 7);
      }
      this.airTime = 0;
    } else this.airTime += dt;

    // Last-resort guard: never remain below the terrain surface.
    const ground = this.terrain.heightAt(this.pos.x, this.pos.z);
    if (this.pos.y < ground - 0.6) { this.pos.y = ground + 0.05; m.vy = 0; }

    this.body.setNextKinematicTranslation({ x: this.pos.x, y: this.pos.y + this.centre, z: this.pos.z });
    this.bodyYaw = dampAngle(this.bodyYaw, this.yaw, 14, dt);
    const v = m.horizontalSpeed; if (this.grounded && v > 0.5) this.gait += (v * dt) / (this.crouched ? STRIDE.crouch : STRIDE.walk + (STRIDE.sprint - STRIDE.walk) * clamp((v - PLAYER.walk) / (PLAYER.sprint - PLAYER.walk), 0, 1));
    else if (v < 0.2 && this.grounded) this.gait = damp(this.gait, Math.round(this.gait), 8, dt); // come to rest on both feet
    this.eye = damp(this.eye, this.down ? 0.5 : this.crouched ? PLAYER.eyeCrouch : PLAYER.eyeStand, this.down ? 4 : 12, dt);
  }
  get state(): MoveState { return this.move.state(this.grounded || this.airTime < 0.12, this.crouched); }
  get step() { return PHYSICS.step; }
}
