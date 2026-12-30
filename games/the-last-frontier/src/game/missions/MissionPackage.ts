import type { DialogueContext, DialogueLine } from '../../data/dialogue/mission01';
import type { Tone, Topic } from '../../data/dialogue/living';
import type { IntelId } from '../../data/story/intel';
import type { Exchange } from '../../data/story/overheard';
import type { PersonId, StoryEventId } from '../../data/story/people';
import type { Remark } from '../../data/story/remarks';
import type { Routine } from '../../data/story/routines';
import type { SoundId } from '../../data/audio/sounds';
import type { WeaponId } from '../../data/combat/weapons';
import type { InteractableDef } from '../../data/world/interactables';
import type { NPCDef } from '../../data/world/npcs';
import type { EnemyDef } from '../ai/EnemyBrain';
import type { Point } from '../ai/NavGrid';
import type { CharacterId } from '../characters/CharacterData';
import type { Gesture, Held } from '../firstperson/gestures';
import type { CampaignView, Consequence, Facts, Setup } from '../campaign/progress';
import type { SceneDef } from '../scenes/SceneDirector';
import type { LivingState, StoryDirector } from '../story/StoryDirector';
import type { DecisionId, PlaceId } from '../story/WorldState';
import type { LevelDef } from '../world/Level';
import type { StructureBuilder } from '../world/StructureBuilder';
import type { TerrainData } from '../world/terrainData';
import type { MissionDef } from './types';

/** How an encounter ended for the people on the other side. `passed` means the player finished the mission without dealing with them. */
export type Outcome = 'unseen' | 'talked' | 'seen' | 'fought';
type Ends<T> = Record<Exclude<Outcome, 'talked'>, T> & { /** Only where there is somebody to talk to. */ talked?: T };
/** A place with opponents. It opens and ends with the optional objective of the same id, so it can always be left alone. */
export interface EncounterDef extends Point {
  id: string; /** Everybody who can be there. */ crew: EnemyDef[]; /** Who really is, and in what temper, after what came before. */ who?(s: LivingState): EnemyDef[]; /** The squad describes what it sees at this distance. */ notice: number; brief: Record<CharacterId, string>; hint: string;
  /** Where those who give up go. */ exit: Point; outcomes: Ends<{ title: string; text: string }>;
  /** Said when it is quiet again and somebody was hit. */ downed: string;
  /** Can be switched off to draw somebody away. */ power?: { object: string; place?: PlaceId; /** A sound of its own instead of something being switched off. It can be made again and again. */ sound?: 'bell' }; /** Refills magazines, once there is room. */ stores?: { object: string; text: string };
  /** What a companion can be sent to look at, and what they say when they have. */ errands: Record<string, string>;
  /** How the campaign remembers it. */ record: { decision: DecisionId; place?: PlaceId; events: Ends<StoryEventId> & { passed: StoryEventId } };
}
export interface RangeDef { box: { x0: number; x1: number; z0: number; z1: number }; plates: ({ id: string } & Point)[]; radius: number; height: number; /** Optional objective, and what those who watched remember. */ optional: string; event: StoryEventId; watched: string[] }

/** What a mission adds to the general rules of the story. Every rule reads and changes the world through the director it is given. */
export interface StoryRules {
  topics: Topic[]; remarks: Remark[]; overheard: Exchange[]; hints: Record<string, { when(s: LivingState): boolean; text: string }[]>; carried: { when(s: LivingState): boolean; text: string }[];
  /** How people answer when they have nothing particular to say. Missing people answer as in the general tables. */ speech?: Partial<Record<PersonId, { openers: Record<Tone, string>; small: Record<Tone, string[]> }>>;
  /** What each object tells whoever looks at it. */ found: Record<string, IntelId[]>;
  /** Choices in the script that are also decisions. */ flags: Record<string, [StoryEventId, DecisionId, string]>;
  /** Whether optional work is on offer. Undefined leaves it to the objective that opens it. */ open?(s: StoryDirector, optional: string): boolean | undefined;
  /** Something was looked at. */ inspected?(s: StoryDirector, object: string): void;
  /** What the player notices in a thing because of what they already know. */ notice?(s: StoryDirector, object: string, lines: DialogueLine[]): DialogueLine[];
  /** Whether somebody still speaks from the mission's script. */ scripted?(s: StoryDirector, npc: string): boolean;
  /** Whether somebody should wait at their post. */ expects?(s: StoryDirector, npc: string, distance: number): boolean;
  /** Something with an event attached was said or chosen. */ happened?(s: StoryDirector, e: StoryEventId): void;
  /** A shot away from the range, for the first time. */ gunfire?(s: StoryDirector): void;
  /** People who are unarmed, and what follows when a weapon is held on them. */ unarmed: Record<string, (s: StoryDirector) => void>;
  /** Twice a second. */ tick?(s: StoryDirector): void;
}

/** One mission of the campaign, complete: the rules of the game know nothing about any particular mission beyond this. */
export interface MissionPackage {
  def: MissionDef; level: LevelDef; cast: NPCDef[]; routines: Record<string, Routine>; objects: InteractableDef[]; /** Things the mission puts into the level, to be looked at. They are never solid. */ dress?(b: StructureBuilder, t: TerrainData): void; script: Record<string, (c: DialogueContext) => DialogueLine[]>;
  /** The companions fall in once this objective is done, or from the first step without one. */ squad: { after: string | null; bark: string };
  encounters: EncounterDef[]; range?: RangeDef; /** Weapons stay on safe in here, apart from the range. */ safe?: Point & { hx: number; hz: number }; /** Where weapons can be changed, and the ones that lie there: weapon, x, height above the ground, z. */ armoury?: string; spares?: readonly (readonly [WeaponId, number, number, number])[];
  /** What the player's hands do with each thing. */ hands: Record<string, Gesture | Held>; /** A radio the player speaks into. */ radio?: string;
  /** What a pair of binoculars is turned to, line by line: x, height above the ground, z. */ views: Record<string, readonly (readonly [number, number, number])[]>;
  /** Things too large and too far away to be objects, each the moment it becomes true: a flash at x, height above the ground, z, or a sound that comes through the ground. */ moments?: readonly { when(s: LivingState): boolean; flash?: readonly [number, number, number]; sound?: SoundId }[];
  story: StoryRules; /** Short passages seen through the player's eyes. */ scenes?: readonly SceneDef[];
  /** How this mission begins after what came before. */ enter?(c: CampaignView): Setup;
  /** What this mission writes down for those after it. Asked at every save, so it must follow from facts alone. */ leave?(f: Facts): Consequence; /** What the end of the mission says about what was decided, after the words every ending has. */ epilogue?(f: Facts): string[];
}
/** Position in the main line of the last objective before the companions join; -1 when they are there from the start. */
export const squadAfter = (p: MissionPackage) => p.def.objectives.findIndex((o) => o.id === p.squad.after);
export function weaponsSafe({ safe: s, range }: MissionPackage, x: number, z: number) { if (!s || Math.abs(x - s.x) >= s.hx || Math.abs(z - s.z) >= s.hz) return false; const b = range?.box; return !(b && x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1); }
