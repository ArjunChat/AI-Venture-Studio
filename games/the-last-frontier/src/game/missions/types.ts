import type { LocationId } from '../../data/world/layout';

export type ObjectiveGoal =
  | { type: 'enter'; location: LocationId }
  | { type: 'talk'; npc: string }
  | { type: 'inspect'; object: string }
  | { type: 'discover'; anyOf: LocationId[]; count: number };

export interface ObjectiveDef { id: string; title: string; hint: string; goal: ObjectiveGoal; marker?: { x: number; z: number } }
export interface MissionDef { id: string; code: string; title: string; opening: string[]; objectives: ObjectiveDef[]; /** Shown when the player goes down: what follows their name, and advice. */ defeat: [string, string]; debrief: string[]; nextHook: string; optional?: OptionalDef[] }

export type MissionEvent =
  | { type: 'enter'; location: LocationId }
  | { type: 'talk'; npc: string }
  | { type: 'inspect'; object: string }
  | { type: 'discover'; location: LocationId };


/** Side work that never blocks the mission. `opensAt` names the main objective that reveals it. */
export interface OptionalDef { id: string; title: string; hint: string; opensAt: string; goal: { type: 'inspect'; object: string } | { type: 'plates'; count: number } | { /** Finished by what is said or decided. */ type: 'story' }; marker?: { x: number; z: number } }
export type OptionalState = 'hidden' | 'open' | 'done';

export interface MissionProgress { missionId: string; index: number; finished: boolean }
