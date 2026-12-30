import type { MissionPackage } from '../../game/missions/MissionPackage';
import { SILENT_VALLEY_MISSION } from '../missions/mission01Package';

/** The campaign in order. A mission exists for the game once it stands here. */
export const CAMPAIGN: readonly MissionPackage[] = [SILENT_VALLEY_MISSION];
export const FIRST_MISSION = CAMPAIGN[0];
export const missionById = (id: string) => CAMPAIGN.find((m) => m.def.id === id) ?? null;
