import type { SlotId } from '../../data/combat/weapons';

export type MoveState = 'idle' | 'walk' | 'run' | 'sprint' | 'crouch' | 'air';

export interface MoveIntent {
  x: number; z: number; sprint: boolean; jump: boolean; crouch: boolean;
  /** Weapon handling. Left out by anything that only wants to walk. */ fire?: boolean; aim?: boolean; reload?: boolean; /** Look over the weapon, or the hands when both are empty. */ inspect?: boolean; select?: SlotId | 'holster' | null;
}
export const NO_INTENT: MoveIntent = { x: 0, z: 0, sprint: false, jump: false, crouch: false };

export interface PlayerSnapshot { x: number; y: number; z: number; yaw: number; pitch: number; health: number; stamina: number }
