import { REGARD, TEMPER, band, pair, type Band, type PersonId, type StoryEventId } from '../../data/story/people';
import { clamp } from '../../utils/math';
import type { Expression } from '../characters/FaceController';

export interface Memory { event: StoryEventId; /** Seconds of play time. */ at: number; /** Told by somebody rather than seen. */ told?: boolean }
export interface MindSave { trust: number; mood: Expression; strength: number; memories: Memory[] }
/** Seconds until an average mood has lost most of its strength. */
const FADE = 150;

/** What one person remembers, how far they trust the player and how they feel right now. */
export class Mind {
  trust: number; mood: Expression = 'neutral'; strength = 0; readonly memories: Memory[] = [];
  constructor(readonly id: PersonId) { this.trust = TEMPER[id].start; }
  get band(): Band { return band(this.trust); }
  knows(e: StoryEventId) { return this.memories.some((m) => m.event === e); }
  /** Takes in an event once. Hearing about it moves people less than having been there. */
  learn(event: StoryEventId, at: number, told = false): boolean {
    if (this.knows(event)) return false; this.memories.push(told ? { event, at, told } : { event, at }); const o = TEMPER[this.id].opinions[event]; if (!o) return true;
    const k = told ? 0.7 : 1; this.shift(o.trust * k); if (o.strength * k >= this.strength * 0.8) { this.mood = o.mood; this.strength = o.strength * k; } return true;
  }
  /** Strong feelings either way are harder to move further. */
  shift(by: number) { const room = by * this.trust > 0 ? 1 - Math.abs(this.trust) / 130 : 1; this.trust = clamp(this.trust + by * room, -100, 100); }
  update(dt: number) { this.strength *= Math.exp((-dt * TEMPER[this.id].settles) / FADE); if (this.strength < 0.08) { this.strength = 0; this.mood = 'neutral'; } }
  serialize(): MindSave { return { trust: +this.trust.toFixed(2), mood: this.mood, strength: +this.strength.toFixed(3), memories: this.memories.map((m) => ({ ...m })) }; }
  restore(s: MindSave) { this.trust = s.trust; this.mood = s.mood; this.strength = s.strength; this.memories.splice(0, Infinity, ...s.memories.map((m) => ({ ...m }))); }
}

/** How members of the task force stand with each other. */
export class Bonds {
  private readonly v = new Map<string, number>(Object.entries(REGARD));
  between(a: string, b: string) { return this.v.get(pair(a, b)) ?? 0; }
  shift(a: string, b: string, by: number) { const k = pair(a, b); if (REGARD[k] !== undefined) this.v.set(k, clamp(this.between(a, b) + by, -100, 100)); }
  serialize() { return Object.fromEntries(this.v); }
  restore(s: Record<string, number>) { for (const k of Object.keys(REGARD)) if (s[k] !== undefined) this.v.set(k, s[k]); }
}
