import type { CharacterId } from '../../game/characters/CharacterData';
import type { ClipName } from '../../game/characters/motion';

export interface RouteStop { x: number; z: number; yaw: number; wait: number }
export interface NPCDef {
  id: string; label: string; x: number; z: number; yaw: number; role?: 'officer' | 'squad' | 'fourth'; model?: string; gender?: 'm' | 'f';
  /** Further points walked to in turn, starting and ending at the post above. */ route?: RouteStop[];
}
/** Small habits people fall into while waiting. One set per person keeps them recognisable from a distance. */
export const HABITS: Record<CharacterId | 'sentry' | 'elder', ClipName[]> = {
  aditya: ['look', 'thoughtful', 'idle2'], nandita: ['look2', 'thoughtful', 'touchFace'], rohan: ['stretch', 'dust', 'rollHead'], vikram: ['dust', 'waiting', 'look'],
  sentry: ['look', 'look2', 'rollHead'], elder: ['idle3', 'touchFace', 'look2'],
};
/** yaw follows the player convention: 0 faces north (-Z). */
export const NPCS: NPCDef[] = [
  { id: 'sentry', label: 'Naik Harpreet Sodhi', x: 3.6, z: 98.4, yaw: Math.PI, model: 'sentry', gender: 'm', route: [{ x: 3.6, z: 94.6, yaw: 0.5, wait: 9 }] },
  { id: 'officer', label: '', x: -10.5, z: 64.5, yaw: -1.9, role: 'officer' },
  { id: 'squad', label: '', x: -11, z: 42, yaw: -2.2, role: 'squad', route: [{ x: -11, z: 45.6, yaw: 1.4, wait: 11 }] },
  { id: 'fourth', label: '', x: -8.6, z: 38.6, yaw: 1.2, role: 'fourth' },
  { id: 'elder', label: 'Dhanraj Negi', x: -51.5, z: -38.5, yaw: -1.9, model: 'elder', gender: 'm' },
];
