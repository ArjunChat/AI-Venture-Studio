import { create } from 'zustand';
import type { CameraMode, MoveState } from '../game/player/PlayerState';

/** High-frequency player telemetry, published by the engine about ten times a second for the HUD and map. */
export interface PlayerView { health: number; stamina: number; x: number; y: number; z: number; yaw: number; state: MoveState; cameraMode: CameraMode; location: string; prompt: { verb: string; label: string } | null; mouseFree: boolean; fps: number }
export const usePlayer = create<PlayerView>(() => ({ health: 100, stamina: 100, x: 0, y: 0, z: 0, yaw: 0, state: 'idle', cameraMode: 'tps', location: 'Silent Valley', prompt: null, mouseFree: false, fps: 0 }));
