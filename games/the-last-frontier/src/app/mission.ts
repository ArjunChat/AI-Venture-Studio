import { FIRST_MISSION, missionById } from '../data/campaign/missions';
import { useGame } from '../store/gameStore';

/** The mission being played, for the interface. */
export const missionOf = (id: string) => missionById(id) ?? FIRST_MISSION;
export const useMission = () => missionOf(useGame((g) => g.missionId)).def;
