import type { MissionPackage } from '../../game/missions/MissionPackage';
import { SILENT_VALLEY_MISSION } from '../missions/mission01Package';
import { GHOST_SIGNAL } from '../missions/mission02Package';

/** The campaign in order. A mission exists for the game once it stands here. */
export const CAMPAIGN: readonly MissionPackage[] = [SILENT_VALLEY_MISSION, GHOST_SIGNAL];
/** How many missions the story has when it is complete. */
export const CAMPAIGN_LENGTH = 6;
/** Puts another mission at the end, or right after the one named, for tests. Returns how to take it away again. */
export function addMission(m: MissionPackage, after?: string) { const list = CAMPAIGN as MissionPackage[], at = list.findIndex((x) => x.def.id === after); list.splice(at < 0 ? list.length : at + 1, 0, m); return () => { list.splice(list.indexOf(m), 1); }; }
export const FIRST_MISSION = CAMPAIGN[0];
export const missionById = (id: string) => CAMPAIGN.find((m) => m.def.id === id) ?? null;
