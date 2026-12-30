import type { MissionPackage } from '../../game/missions/MissionPackage';
import { SILENT_VALLEY_MISSION } from '../missions/mission01Package';

/** The campaign in order. A mission exists for the game once it stands here. */
export const CAMPAIGN: readonly MissionPackage[] = [SILENT_VALLEY_MISSION];
/** How many missions the story has when it is complete. */
export const CAMPAIGN_LENGTH = 6;
/** Puts another mission at the end, for tests. Returns how to take it away again. */
export function addMission(m: MissionPackage) { const list = CAMPAIGN as MissionPackage[]; list.push(m); return () => { list.splice(list.indexOf(m), 1); }; }
export const FIRST_MISSION = CAMPAIGN[0];
export const missionById = (id: string) => CAMPAIGN.find((m) => m.def.id === id) ?? null;
