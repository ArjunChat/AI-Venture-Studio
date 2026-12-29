/** All weapons are fictional. Numbers are tuned for play, not taken from any real weapon. */
export type WeaponId = 'rifle' | 'marksman' | 'sidearm';
export type SlotId = 'primary' | 'secondary';
export type Optic = 'reflex' | 'scope' | 'irons';

export interface WeaponDef {
  id: WeaponId; name: string; category: string; note: string; slot: SlotId; optic: Optic;
  /** Holding the trigger keeps firing. */ auto: boolean; roundsPerMinute: number;
  magazine: number; reserve: number;
  reload: number; /** Reload time with an empty magazine: the action has to be worked too. */ reloadEmpty: number;
  draw: number; /** Seconds from the hip to a settled aim. */ aim: number;
  damage: number; /** Full damage up to `from` metres, `min` of it beyond `to`. */ falloff: { from: number; to: number; min: number }; range: number;
  /** Cone half-angles in degrees. */ spread: { hip: number; aim: number; perShot: number; max: number; recover: number; moving: number };
  /** Degrees per shot. `settle` is the share the shooter brings back without help. */ recoil: { up: number; side: number; settle: number };
  /** Drift of a held aim, degrees. */ sway: number; /** Field-of-view divisor when aiming. */ zoom: number;
  /** Walking speed while aiming, and while simply carrying. */ mobility: { aim: number; carry: number };
  /** How far the shot is heard, metres. */ loudness: number;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  rifle: {
    id: 'rifle', name: 'Varuna R5', category: 'Assault rifle', note: 'Steady and forgiving at the ranges most fights happen.', slot: 'primary', optic: 'reflex', auto: true, roundsPerMinute: 620,
    magazine: 30, reserve: 90, reload: 2.3, reloadEmpty: 2.9, draw: 0.6, aim: 0.26, damage: 27, falloff: { from: 45, to: 120, min: 0.6 }, range: 260,
    spread: { hip: 2.3, aim: 0.22, perShot: 0.34, max: 3, recover: 7, moving: 1.5 }, recoil: { up: 0.62, side: 0.26, settle: 0.55 }, sway: 0.16, zoom: 1.3, mobility: { aim: 0.62, carry: 0.96 }, loudness: 110,
  },
  marksman: {
    id: 'marksman', name: 'Shikhar L2', category: 'Marksman rifle', note: 'One careful shot at a time. Slow to raise and awkward up close.', slot: 'primary', optic: 'scope', auto: false, roundsPerMinute: 95,
    magazine: 10, reserve: 40, reload: 2.8, reloadEmpty: 3.5, draw: 0.85, aim: 0.46, damage: 62, falloff: { from: 110, to: 240, min: 0.8 }, range: 420,
    spread: { hip: 4.2, aim: 0.04, perShot: 1.5, max: 4, recover: 3.4, moving: 2.6 }, recoil: { up: 2.1, side: 0.5, settle: 0.7 }, sway: 0.34, zoom: 3.6, mobility: { aim: 0.45, carry: 0.9 }, loudness: 140,
  },
  sidearm: {
    id: 'sidearm', name: 'Nila P3', category: 'Sidearm', note: 'Quick to draw and to reload. Runs out of reach early.', slot: 'secondary', optic: 'irons', auto: false, roundsPerMinute: 330,
    magazine: 14, reserve: 42, reload: 1.5, reloadEmpty: 1.8, draw: 0.34, aim: 0.18, damage: 23, falloff: { from: 16, to: 50, min: 0.42 }, range: 120,
    spread: { hip: 1.7, aim: 0.45, perShot: 0.75, max: 3.4, recover: 8, moving: 1 }, recoil: { up: 1.05, side: 0.34, settle: 0.62 }, sway: 0.22, zoom: 1.15, mobility: { aim: 0.8, carry: 1 }, loudness: 80,
  },
};
export const PRIMARIES = Object.values(WEAPONS).filter((w) => w.slot === 'primary');
export const isPrimary = (v: unknown): v is WeaponId => PRIMARIES.some((w) => w.id === v);
/** Damage multiplier for each part of the body. */
export const ZONES = { head: 2.4, torso: 1, limb: 0.6 } as const;
export type Zone = keyof typeof ZONES;
