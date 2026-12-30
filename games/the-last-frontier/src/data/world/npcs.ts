import type { PersonId } from '../story/people';
import type { Customization } from '../../game/characters/Customization';
import type { ClipName } from '../../game/characters/motion';

export interface NPCDef {
  id: string; label: string; x: number; z: number; yaw: number; role?: 'officer' | 'squad' | 'fourth'; model?: string; gender?: 'm' | 'f';
  /** Instead of what the model usually wears, for people without a name. */ outfit?: Partial<Customization>; /** Colour of the scarf over their mouth. */ wrap?: number;
  /** Sits up in bed and stays there: height of the seat above the ground. */ seat?: number;
}
/** Small habits people fall into while waiting. One set per person keeps them recognisable from a distance. */
export const HABITS: Record<PersonId, ClipName[]> = {
  aditya: ['look', 'thoughtful', 'idle2'], nandita: ['look2', 'thoughtful', 'touchFace'], rohan: ['stretch', 'dust', 'rollHead'], vikram: ['dust', 'waiting', 'look'],
  sanyal: ['thoughtful', 'look2', 'waiting'], sentry: ['look', 'look2', 'rollHead'], elder: ['idle3', 'touchFace', 'look2'], signaller: ['touchFace', 'rollHead', 'look2'],
  dar: ['look', 'touchFace', 'look2'], karan: [], pema: ['dust', 'thoughtful', 'look2'], gonbo: ['waiting', 'dust', 'look'],
  pant: ['thoughtful', 'touchFace', 'look2'], sarita: ['dust', 'waiting', 'look2'], joshi: [], suri: ['look', 'thoughtful'], meher: ['thoughtful', 'dust', 'look2'], arvind: ['rollHead', 'waiting'], lepcha: ['look', 'touchFace'], tara: ['dust', 'look2'], padma: ['waiting', 'thoughtful'], balbir: ['stretch', 'dust'], karim: ['dust', 'waiting'],
};
/** Everybody's post. What they do with their evening is in data/story/routines.ts. yaw follows the player convention: 0 faces north (-Z). */
export const NPCS: NPCDef[] = [
  { id: 'sentry', label: 'Naik Harpreet Sodhi', x: 3.6, z: 98.4, yaw: Math.PI, model: 'sentry', gender: 'm' },
  { id: 'signaller', label: 'Stanzin Wangdus', x: -22.2, z: 59.7, yaw: 1.45, model: 'signaller', gender: 'm' },
  { id: 'officer', label: '', x: -10.5, z: 64.5, yaw: -1.9, role: 'officer' },
  { id: 'squad', label: '', x: -11, z: 42, yaw: -2.2, role: 'squad' },
  { id: 'fourth', label: '', x: -8.6, z: 38.6, yaw: 1.2, role: 'fourth' },
  { id: 'elder', label: 'Dhanraj Negi', x: -51.5, z: -38.5, yaw: -1.9, model: 'elder', gender: 'm' },
];
