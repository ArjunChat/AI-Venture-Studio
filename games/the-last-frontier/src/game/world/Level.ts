import type { Forest, Pad, Road, Vec2, WorldLocation } from '../../data/world/layout';
import { NavGrid } from '../ai/NavGrid';
import type { Air } from './atmosphere';
import type { Falling } from './Precipitation';
import type { WorldLayout } from './structures';
import { buildTerrain, type TerrainData } from './terrainData';

type P3 = [x: number, up: number, z: number];
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export const inside = (r: Rect, x: number, z: number, by = 0) => x > r.x0 - by && x < r.x1 + by && z > r.z0 - by && z < r.z1 + by;
/** What a level looks and sounds like beyond its ground and buildings. Heights are above the ground. Everything is optional: a level without a flag has no flag. */
export interface LevelDressing {
  lamps: { at: P3; /** Goes dark while this name is among the things that are gone. */ of?: string; /** Measured from the ground at this point instead of the lamp's own. */ base?: Vec2; color: number; power: number; reach: number }[];
  /** An open fire in a drum, with its light. */ brazier?: P3; /** Smoke that rises steadily. */ smoke: { at: P3; rate: number; size: number; alpha: number; range: number; /** Only while this is there. Rises as spray and dust, not as smoke. */ of?: string }[];
  /** A broken cable that spits now and then. */ arc?: P3; mist: Vec2[]; flag?: Vec2; /** Rain or snow. */ falling?: Falling;
  sounds: Partial<Record<'generator' | 'relay' | 'fire', Vec2>>;
  /** How far running water is. `on` says whether something that comes and goes is there. */ streamAt?(x: number, z: number, on: (flag: string) => boolean): number; /** The view behind the main menu. */ menu: { eye: P3; eyeBase: Vec2; look: P3; lookBase: Vec2; focus: Vec2 };
  /** A walled compound drawn on the chart. */ compound?: { x: number; z: number; w: number; d: number };
}
/** How the ground is coloured: heights in metres. Left out, a level looks like the Silent Valley. */
export interface GroundLook { /** Snow begins and is closed. */ snow: Vec2; /** Snow left in hollows: from, everywhere from, how much. */ hollows: [number, number, number]; /** Bare rock begins and is closed. */ rock: Vec2; /** Tint of grass and forest floor. */ grass: [number, number, number]; /** Distant forest thins out and ends. */ canopy: Vec2 }
/** Where things grow. */
export interface PlantLook { /** No tree above this height outside the playable square, and where they begin to thin out. */ treeline: Vec2; /** Fields and river plains outside the playable square, where no wood stands. */ open?: (x: number, z: number) => boolean; /** Colour of bushes and grass. */ tint?: [number, number, number]; /** 1 is the density of the Silent Valley. */ bushes?: number; grass?: number; /** Added to the share of dry grass. */ dry?: number; /** Where nothing grows, such as floors. */ bare?(x: number, z: number): boolean }
/** Everything that makes one place in the campaign. Data only; nothing in the game imports a particular level except the mission that uses it. */
export interface LevelDef {
  id: string; name: string;
  /** Side length and grid of the playable square in metres, and how far from the middle a person can walk. */ world: { size: number; cell: number; limit: number };
  pads: Pad[]; /** The road with the id "main" carries vehicles; the others are trails that branch off it. */ roads: Road[]; forests: Forest[];
  locations: WorldLocation[]; spawn: { x: number; z: number; yaw: number };
  /** Height of the untouched landscape, valid far beyond the playable square. */ natural(x: number, z: number): number;
  build(t: TerrainData): WorldLayout; dressing: LevelDressing; /** The height at which the chart starts to grow paler, and over how many metres. */ relief?: [low: number, over: number];
  /** The hours it is seen in: the light moves from the first to the second as the mission goes on. `picture` is the photographed sky that lights everything softly, turned by `turn`. */ light?: { from: Air; to?: Air; picture?: string; turn?: number; /** Night falls while the mission goes on, so it is the end that is dark, not the beginning. */ dusk?: boolean; /** It is night from beginning to end. */ night?: boolean };
  /** Rooms cut into the hill: the ground grid holds their floors, and over these rectangles the untouched hillside is laid on top as a second surface. */ cover?: Rect[]; /** Where a way leads in under that second surface: its lower edge is lifted there, this many metres. */ lips?: readonly { x0: number; x1: number; z: number; h: number }[];
  /** How far inside the hill a point is, 0 to 1, and the light there. */ under?: { at(x: number, z: number): number; light: Air; floor?: 'concrete' | 'gravel' | 'earth' };
  ground?: GroundLook; /** Loose stone from 0 to 1, as in a river bed. */ gravel?(x: number, z: number): number; plants?: PlantLook; /** What the loading screen says while building and planting. */ loading?: [string, string];
}

/** A level ready to be played in. The expensive parts are worked out once, when first needed. */
export class Level {
  private ground?: TerrainData; private plan?: WorldLayout; private grid?: NavGrid;
  constructor(readonly def: LevelDef) {}
  get terrain() { return (this.ground ??= buildTerrain(this.def)); }
  get layout() { return (this.plan ??= this.def.build(this.terrain)); }
  get nav() { return (this.grid ??= new NavGrid(this.terrain, this.layout.colliders)); }
  /** Places shown on the map and counted at the end. */ get sites() { return this.def.locations.filter((l) => l.discoverable); }
  /** The first match wins, so locations go from most to least specific. */
  locationAt(x: number, z: number): WorldLocation | null { return this.def.locations.find((l) => (x - l.x) ** 2 + (z - l.z) ** 2 <= l.radius ** 2) ?? null; }
}

const ready = new Map<string, Level>();
export function levelOf(def: LevelDef) { const l = ready.get(def.id) ?? new Level(def); ready.set(def.id, l); return l; }
/** Lets go of a level that is no longer needed. It is worked out again when it is next asked for. */
export const forgetLevel = (def: LevelDef) => ready.delete(def.id);
