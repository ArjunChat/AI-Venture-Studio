import type { Forest, Pad, Road, Vec2, WorldLocation } from '../../data/world/layout';
import { NavGrid } from '../ai/NavGrid';
import type { WorldLayout } from './structures';
import { buildTerrain, type TerrainData } from './terrainData';

type P3 = [x: number, up: number, z: number];
/** What a level looks and sounds like beyond its ground and buildings. Heights are above the ground. Everything is optional: a level without a flag has no flag. */
export interface LevelDressing {
  lamps: { at: P3; /** Measured from the ground at this point instead of the lamp's own. */ base?: Vec2; color: number; power: number; reach: number }[];
  /** An open fire in a drum, with its light. */ brazier?: P3; /** Smoke that rises steadily. */ smoke: { at: P3; rate: number; size: number; alpha: number; range: number }[];
  /** A broken cable that spits now and then. */ arc?: P3; mist: Vec2[]; flag?: Vec2;
  sounds: Partial<Record<'generator' | 'relay' | 'fire', Vec2>>;
  /** The view behind the main menu. */ menu: { eye: P3; eyeBase: Vec2; look: P3; lookBase: Vec2; focus: Vec2 };
  /** A walled compound drawn on the chart. */ compound?: { x: number; z: number; w: number; d: number };
}
/** Everything that makes one place in the campaign. Data only; nothing in the game imports a particular level except the mission that uses it. */
export interface LevelDef {
  id: string; name: string;
  /** Side length and grid of the playable square in metres, and how far from the middle a person can walk. */ world: { size: number; cell: number; limit: number };
  pads: Pad[]; /** The road with the id "main" carries vehicles; the others are trails that branch off it. */ roads: Road[]; forests: Forest[];
  locations: WorldLocation[]; spawn: { x: number; z: number; yaw: number };
  /** Height of the untouched landscape, valid far beyond the playable square. */ natural(x: number, z: number): number;
  build(t: TerrainData): WorldLayout; dressing: LevelDressing;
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
