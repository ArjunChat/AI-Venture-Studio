import type { MissionPackage } from '../../game/missions/MissionPackage';
import { CODA } from '../missions/coda';
import { SILENT_VALLEY_MISSION } from '../missions/mission01Package';
import { GHOST_SIGNAL } from '../missions/mission02Package';
import { FORGOTTEN_STATION } from '../missions/mission03Package';
import { LINES_OF_TRUST } from '../missions/mission04Package';
import { THE_LAST_FRONTIER } from '../missions/mission06Package';
import { POINT_OF_NO_RETURN } from '../missions/mission05Package';

/** The campaign in order. A mission exists for the game once it stands here. */
export const CAMPAIGN: readonly MissionPackage[] = [SILENT_VALLEY_MISSION, GHOST_SIGNAL, FORGOTTEN_STATION, LINES_OF_TRUST, POINT_OF_NO_RETURN, THE_LAST_FRONTIER];
/** How many missions the story has when it is complete. */
export const CAMPAIGN_LENGTH = 6;
/** Puts another mission at the end, or right after the one named, for tests. Returns how to take it away again. */
export function addMission(m: MissionPackage, after?: string) { const list = CAMPAIGN as MissionPackage[], at = list.findIndex((x) => x.def.id === after); list.splice(at < 0 ? list.length : at + 1, 0, m); return () => { list.splice(list.indexOf(m), 1); }; }
export const FIRST_MISSION = CAMPAIGN[0];
/** By name, the walk after the last mission included. */
export const missionById = (id: string) => CAMPAIGN.find((m) => m.def.id === id) ?? CODA.find((m) => m.def.id === id) ?? null;
