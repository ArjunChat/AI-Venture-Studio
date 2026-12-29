import { create } from 'zustand';
import type { MoveState } from '../game/player/PlayerState';

/** High-frequency player telemetry, published by the engine about ten times a second for the HUD and map. */
export interface PlayerView { health: number; stamina: number; x: number; y: number; z: number; yaw: number; state: MoveState; location: string; prompt: { verb: string; label: string } | null; mouseFree: boolean; torch: boolean; /** Looking through binoculars. */ glasses: boolean; fps: number }
export const usePlayer = create<PlayerView>(() => ({ health: 100, stamina: 100, x: 0, y: 0, z: 0, yaw: 0, state: 'idle', location: 'Silent Valley', prompt: null, mouseFree: false, torch: false, glasses: false, fps: 0 }));
