import type { SlotId } from '../../data/combat/weapons';

export type MoveState = 'idle' | 'walk' | 'run' | 'sprint' | 'crouch' | 'air';
export type CameraMode = 'fps' | 'tps';

export interface MoveIntent {
  x: number; z: number; sprint: boolean; jump: boolean; crouch: boolean;
  /** Weapon handling. Left out by anything that only wants to walk. */ fire?: boolean; aim?: boolean; reload?: boolean; select?: SlotId | 'holster' | null;
  /** The point under the crosshair, when the lens is not at the player's eye. */ aimPoint?: { x: number; y: number; z: number } | null;
}
export const NO_INTENT: MoveIntent = { x: 0, z: 0, sprint: false, jump: false, crouch: false };

export interface PlayerSnapshot { x: number; y: number; z: number; yaw: number; pitch: number; health: number; stamina: number; cameraMode: CameraMode }
