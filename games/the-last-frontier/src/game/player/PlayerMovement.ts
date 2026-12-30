import { PHYSICS, PLAYER } from '../../app/gameConfig';
import { clamp, damp } from '../../utils/math';
import type { MoveIntent, MoveState } from './PlayerState';

/** Velocity, stamina and state rules. No physics-engine or rendering dependencies. */
export class PlayerMovement {
  vx = 0; vy = 0; vz = 0;
  stamina = PLAYER.staminaMax;
  sprinting = false;
  /** Walking-speed multiplier for whatever is being carried. */ pace = 1;
  /** The same for water. */ wade = 1;
  private exhausted = false;
  private coyote = 0;

  /** yaw 0 faces -Z; positive yaw turns left. */
  update(intent: MoveIntent, yaw: number, grounded: boolean, crouched: boolean, dt: number) {
    let { x, z } = intent;
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const wx = x * c + z * s, wz = -x * s + z * c;

    if (this.exhausted && this.stamina > PLAYER.staminaResume) this.exhausted = false;
    this.sprinting = intent.sprint && this.wade > 0.8 && z < -0.1 && !crouched && !this.exhausted && this.stamina > 0;
    if (this.sprinting) { this.stamina -= PLAYER.staminaDrain * dt; if (this.stamina <= 0) this.exhausted = true; }
    else this.stamina += PLAYER.staminaRegen * dt * (len > 0.1 ? 0.6 : 1);
    this.stamina = clamp(this.stamina, 0, PLAYER.staminaMax);

    const speed = crouched ? PLAYER.crouch : this.sprinting ? PLAYER.sprint : PLAYER.walk, carried = speed * this.pace * this.wade;
    const rate = !grounded ? PLAYER.airControl : len > 0.01 ? PLAYER.accel : PLAYER.decel;
    this.vx = damp(this.vx, wx * carried, rate, dt);
    this.vz = damp(this.vz, wz * carried, rate, dt);

    this.coyote = grounded ? 0.12 : Math.max(0, this.coyote - dt);
    let jumped = false;
    if (intent.jump && this.coyote > 0 && !crouched) { this.vy = PLAYER.jumpSpeed; this.coyote = 0; jumped = true; }
    else if (grounded && this.vy <= 0) this.vy = -2;
    else this.vy = Math.max(this.vy + PHYSICS.gravity * dt, -40);
    return jumped;
  }
  stop() { this.vx = this.vz = 0; this.vy = 0; }
  get horizontalSpeed() { return Math.hypot(this.vx, this.vz); }
  state(grounded: boolean, crouched: boolean): MoveState {
    if (!grounded) return 'air';
    if (crouched) return 'crouch';
    const v = this.horizontalSpeed;
    return v < 0.25 ? 'idle' : v < 1.8 ? 'walk' : v < 4.2 ? 'run' : 'sprint';
  }
}
