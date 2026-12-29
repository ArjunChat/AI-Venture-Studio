import { clamp, damp } from '../../utils/math';

export interface HeadInput { /** Steps taken so far; whole numbers are footfalls. */ gait: number; /** Metres per second over the ground, 0 in the air. */ speed: number; /** Sideways part of it, positive to the right. */ strafe: number; crouched: boolean; /** Downward speed of a landing in this frame, or 0. */ landed: number; jumped: boolean; /** 1 while the sights are up. */ aim: number }
/** Largest displacement of the eye in metres at full sway. Small on purpose: the head is steadier than the legs. */
export const HEAD = { up: 0.026, side: 0.014, breath: 0.0025, dip: 0.17, lean: 0.011 };

/** How the head moves on top of the player's own look. It only ever shifts the eye and rolls it a little: where the player looks is where the camera points, exactly. */
export class HeadMotion {
  x = 0; y = 0; roll = 0;
  private amount = 0; private t = 0; private lean = 0; private dip = 0; private dipV = 0;
  /** How far the knees have given, metres. */ get dipped() { return this.dip; }
  update(i: HeadInput, sway: number, dt: number) {
    this.t += dt; const steady = 1 - i.aim * 0.8; this.amount = damp(this.amount, clamp(i.speed / 5.8, 0, 1) * (i.crouched ? 0.8 : 1), 7, dt);
    this.lean = damp(this.lean, clamp(i.strafe / 3, -1, 1), 6, dt);
    if (i.landed) this.dipV -= Math.min(i.landed, 12) * 0.13; if (i.jumped) this.dipV += 0.25;
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) { const h = Math.min(left, 1 / 120); this.dipV += (-this.dip * 150 - this.dipV * 19) * h; this.dip += this.dipV * h; } // knees absorb a landing
    this.dip = clamp(this.dip, -HEAD.dip, 0.03);
    const a = this.amount * steady * sway, foot = i.gait * Math.PI;
    this.x = Math.sin(foot) * HEAD.side * a; this.y = (-Math.cos(foot * 2) * HEAD.up * a) + Math.sin(this.t * 1.4) * HEAD.breath * steady * sway + this.dip * sway;
    this.roll = (-this.lean * HEAD.lean - Math.sin(foot) * 0.003 * this.amount) * steady * sway;
  }
}
