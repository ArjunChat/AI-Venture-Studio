export const GAME = {
  title: 'THE LAST FRONTIER',
  subtitle: 'SOME BORDERS ARE DRAWN ON MAPS. OTHERS ARE TESTED BY PEOPLE.',
  version: '0.5.1',
  stage: 'CAMPAIGN FOUNDATION BUILD',
};

export const PHYSICS = { gravity: -18, step: 1 / 60, maxFrame: 0.25 };

export const PLAYER = {
  radius: 0.34,
  standHalf: 0.56, // capsule cylinder half-heights; total height = 2 * (half + radius)
  crouchHalf: 0.26,
  walk: 3.0,
  sprint: 5.8,
  crouch: 1.5,
  accel: 11,
  decel: 13,
  airControl: 2.2,
  jumpSpeed: 6.1,
  staminaMax: 100,
  staminaDrain: 11,
  staminaRegen: 16,
  staminaResume: 18,
  eyeStand: 1.67,
  eyeCrouch: 1.08,
  safeFallSpeed: 11,
};

export const CAMERA = { near: 0.06, far: 4200, /** Metres from the middle of the body to the eyes. */ forward: 0.06, /** Radius kept free around the eye. */ clearance: 0.15, pitchLimit: 1.45 };
/** Metres covered by one step, from slow to fast. Sound, head and hands all count the same steps. */
export const STRIDE = { crouch: 0.72, walk: 1.12, sprint: 1.78 };

export const INTERACT = { range: 2.8, facing: 0.25, /** For things that share a wall with others. */ squarely: 0.72 };
