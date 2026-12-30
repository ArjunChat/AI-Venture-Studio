import { INTEL } from '../../data/story/intel';
import { LATER, MOODS, PEOPLE, REGARD, STORY_EVENTS, TEMPER, type StoryEventId } from '../../data/story/people';
import type { Memory, MindSave } from '../story/Mind';
import { DECISIONS, PLACES, type WorldSave } from '../story/WorldState';

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number, or: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const words = (v: unknown, ok: (s: string) => boolean = () => true) => (Array.isArray(v) ? [...new Set(v.filter((s): s is string => typeof s === 'string' && s.length < 64 && ok(s)))].slice(0, MOST) : []);
/** Far more than six missions can say. It only keeps a broken file from growing without end. */
const MOST = 4000;
const EVENTS = new Set<string>(STORY_EVENTS);
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const choices = (v: unknown, table: Record<string, readonly string[]>) => (obj(v) ? Object.fromEntries(Object.entries(v).filter((x): x is [string, string] => own(table, x[0]) && table[x[0]].includes(x[1] as string))) : {});
const labels = (v: unknown, ok: (k: string, s: string) => boolean) => (obj(v) ? Object.fromEntries(Object.entries(v).filter((x): x is [string, string] => typeof x[1] === 'string' && x[1].length < 64 && ok(x[0], x[1])).slice(0, 64)) : {});

function parseMind(v: unknown, start: number): MindSave {
  const m = obj(v) ? v : {}, seen = new Set<string>(), memories: Memory[] = [];
  for (const x of Array.isArray(m.memories) ? m.memories : []) if (obj(x) && typeof x.event === 'string' && EVENTS.has(x.event) && !seen.has(x.event)) { seen.add(x.event); memories.push({ event: x.event as StoryEventId, at: num(x.at, 0, 1e9, 0), ...(x.told === true ? { told: true } : {}) }); }
  return { trust: num(m.trust, -100, 100, start), mood: MOODS.find((x) => x === m.mood) ?? 'neutral', strength: num(m.strength, 0, 1, 0), memories };
}
/** Repairs the story part of a save entry by entry. Null when there is none, as in saves from before Stage 4. */
export function parseWorld(raw: unknown): WorldSave | null {
  if (!obj(raw)) return null; const minds = obj(raw.minds) ? raw.minds : {}, bonds = obj(raw.bonds) ? raw.bonds : {}, talks = obj(raw.talks) ? raw.talks : {};
  return {
    events: words(raw.events, (s) => EVENTS.has(s)), intel: words(raw.intel, (s) => own(INTEL, s)), topics: words(raw.topics), decisions: choices(raw.decisions, DECISIONS), places: choices(raw.places, PLACES), outcomes: labels(raw.outcomes, () => true),
    status: labels(raw.status, (_, s) => ['well', 'hurt', 'sheltering'].includes(s)), talks: Object.fromEntries(Object.entries(talks).slice(0, 32).map(([k, v]) => [k, Math.floor(num(v, 0, 9999, 0))])),
    minds: Object.fromEntries(PEOPLE.filter((p) => !LATER.includes(p) || minds[p]).map((p) => [p, parseMind(minds[p], TEMPER[p].start)])), bonds: Object.fromEntries(Object.entries(REGARD).map(([k, or]) => [k, num(bonds[k], -100, 100, or)])),
  };
}
