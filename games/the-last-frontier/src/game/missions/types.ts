import type { LocationId } from '../../data/world/layout';

export type ObjectiveGoal =
  | { type: 'enter'; location: LocationId }
  | { type: 'talk'; npc: string }
  | { type: 'inspect'; object: string }
  | { type: 'discover'; anyOf: LocationId[]; count: number };

export interface ObjectiveDef { id: string; title: string; hint: string; goal: ObjectiveGoal; marker?: { x: number; z: number } }
export interface MissionDef { id: string; code: string; title: string; opening: string[]; objectives: ObjectiveDef[]; debrief: string[]; nextHook: string }

export type MissionEvent =
  | { type: 'enter'; location: LocationId }
  | { type: 'talk'; npc: string }
  | { type: 'inspect'; object: string }
  | { type: 'discover'; location: LocationId };

export interface MissionProgress { missionId: string; index: number; finished: boolean }
