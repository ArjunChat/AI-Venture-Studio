import type { StoryEventId } from '../../data/story/people';
import type { LocationId } from '../../data/world/layout';
import type { DecisionId } from '../story/WorldState';

export type ObjectiveGoal =
  | { type: 'enter'; location: LocationId }
  | { type: 'talk'; npc: string }
  | { type: 'inspect'; object: string }
  | { type: 'discover'; anyOf: LocationId[]; count: number }
  /** Enough of these looked at, in any order and at any time in the mission. */ | { type: 'examine'; anyOf: string[]; count: number }
  /** A choice has been made, in whatever conversation it came up. */ | { type: 'decide'; decision: DecisionId }
  /** Something has happened. */ | { type: 'event'; event: StoryEventId };

export interface ObjectiveDef { id: string; title: string; hint: string; goal: ObjectiveGoal; marker?: { x: number; z: number }; /** How far the light has come, 0 to 1, on levels whose light changes. */ hour?: number }
export interface MissionDef { id: string; code: string; title: string; opening: string[]; objectives: ObjectiveDef[]; /** Shown when the player goes down: what follows their name, and advice. */ defeat: [string, string]; debrief: string[]; nextHook: string; optional?: OptionalDef[] }

export type MissionEvent =
  | { type: 'enter'; location: LocationId }
  | { type: 'talk'; npc: string }
  | { type: 'inspect'; object: string }
  | { type: 'discover'; location: LocationId };


/** Side work that never blocks the mission. `opensAt` names the main objective that reveals it. */
export interface OptionalDef { id: string; title: string; hint: string; opensAt: string; goal: { type: 'inspect'; object: string } | { type: 'plates'; count: number } | { /** Finished by what is said or decided. */ type: 'story' }; marker?: { x: number; z: number } }
export type OptionalState = 'hidden' | 'open' | 'done';

export interface MissionProgress { missionId: string; index: number; finished: boolean; /** Things already looked at that an objective asks for. */ examined?: string[] }
