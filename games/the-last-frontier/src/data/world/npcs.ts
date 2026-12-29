export interface NPCDef { id: string; label: string; x: number; z: number; yaw: number; idle: 'idle' | 'look' | 'listen'; role?: 'officer' | 'squad'; model?: string; gender?: 'm' | 'f' }
/** yaw follows the player convention: 0 faces north (-Z). */
export const NPCS: NPCDef[] = [
  { id: 'sentry', label: 'Naik Harpreet Sodhi', x: 3.6, z: 98.4, yaw: Math.PI, idle: 'look', model: 'sentry', gender: 'm' },
  { id: 'officer', label: '', x: -10.5, z: 64.5, yaw: -1.9, idle: 'listen', role: 'officer' },
  { id: 'squad', label: '', x: -11, z: 42, yaw: -2.2, idle: 'idle', role: 'squad' },
  { id: 'elder', label: 'Dhanraj Negi', x: -51.5, z: -38.5, yaw: -1.9, idle: 'look', model: 'elder', gender: 'm' },
];
