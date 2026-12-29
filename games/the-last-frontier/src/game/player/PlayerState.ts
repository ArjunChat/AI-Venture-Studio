export type MoveState = 'idle' | 'walk' | 'run' | 'sprint' | 'crouch' | 'air';
export type CameraMode = 'fps' | 'tps';

export interface MoveIntent { x: number; z: number; sprint: boolean; jump: boolean; crouch: boolean }
export const NO_INTENT: MoveIntent = { x: 0, z: 0, sprint: false, jump: false, crouch: false };

export interface PlayerSnapshot { x: number; y: number; z: number; yaw: number; pitch: number; health: number; stamina: number; cameraMode: CameraMode }
