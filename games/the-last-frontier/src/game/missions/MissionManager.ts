import type { StoryEventId } from '../../data/story/people';
import type { LocationId } from '../../data/world/layout';
import type { DecisionId } from '../story/WorldState';
import type { MissionDef, MissionEvent, MissionProgress, ObjectiveDef, OptionalDef, OptionalState } from './types';

export interface MissionListener { onObjectiveComplete?(o: ObjectiveDef, next: ObjectiveDef | null): void; onMissionComplete?(m: MissionDef): void; onOptional?(o: OptionalDef, state: OptionalState): void }

/** Linear, data-driven objective tracker. */
export class MissionManager {
  index = 0; finished = false;
  readonly discovered = new Set<LocationId>();
  /** Optional work already finished, and how many plates have been hit. */ readonly optionalDone = new Set<string>(); plates = 0;
  /** The story may hold back optional work until it makes sense. */ gate: (id: string) => boolean = () => true; private readonly shown = new Set<string>();
  /** Whether the story already holds a decision or an event. */ known: (g: { type: 'decide'; decision: DecisionId } | { type: 'event'; event: StoryEventId }) => boolean = () => false;
  readonly examined = new Set<string>(); private readonly wanted: ReadonlySet<string>;
  constructor(readonly def: MissionDef, private listener: MissionListener = {}) { this.wanted = new Set(def.objectives.flatMap((o) => (o.goal.type === 'examine' ? o.goal.anyOf : []))); }

  get current(): ObjectiveDef | null { return this.finished ? null : this.def.objectives[this.index]; }
  /** Progress inside the current objective, e.g. [1, 2] surveyed locations. */
  get count(): [number, number] | null {
    const g = this.current?.goal;
    return g?.type === 'discover' ? [Math.min(g.count, g.anyOf.filter((l) => this.discovered.has(l)).length), g.count] : g?.type === 'examine' ? [Math.min(g.count, g.anyOf.filter((l) => this.examined.has(l)).length), g.count] : null;
  }

  handle(e: MissionEvent) {
    if (e.type === 'discover') this.discovered.add(e.location); if (e.type === 'inspect' && this.wanted.has(e.object)) this.examined.add(e.object);
    for (const o of this.openOptional) if (o.goal.type === 'inspect' && e.type === 'inspect' && e.object === o.goal.object) this.finishOptional(o.id);
    const g = this.current?.goal;
    if (!g) return;
    const done =
      (g.type === 'enter' && e.type === 'enter' && e.location === g.location) ||
      (g.type === 'talk' && e.type === 'talk' && e.npc === g.npc) ||
      (g.type === 'inspect' && e.type === 'inspect' && e.object === g.object);
    if (done) this.advance(); else this.settle();
  }
  /** Completes an objective that was already satisfied by what was found, decided or lived through before. */
  settle() { const c = this.count, g = this.current?.goal; if (c ? c[0] >= c[1] : (g?.type === 'decide' || g?.type === 'event') && this.known(g)) this.advance(); }
  private advance() {
    const o = this.def.objectives[this.index], last = this.index === this.def.objectives.length - 1, before = this.openOptional.map((x) => x.id);
    if (last) this.finished = true; else this.index++;
    this.listener.onObjectiveComplete?.(o, this.current);
    this.reveal(before); if (last) this.listener.onMissionComplete?.(this.def); else this.settle();
  }

  // --- optional work: tracked beside the main line, never in its way ---
  optionalState(id: string): OptionalState { const o = this.def.optional?.find((x) => x.id === id); if (!o) return 'hidden'; if (this.optionalDone.has(id)) return 'done'; if (!this.gate(id)) return 'hidden'; return this.finished || this.index >= this.def.objectives.findIndex((x) => x.id === o.opensAt) ? 'open' : 'hidden'; }
  /** How far the light has come by now, on levels whose light changes. */ get hour() { if (this.finished) return 1; for (let i = this.index; i >= 0; i--) { const h = this.def.objectives[i].hour; if (h !== undefined) return h; } return 0; }
  get openOptional(): OptionalDef[] { return (this.def.optional ?? []).filter((o) => this.optionalState(o.id) === 'open'); }
  finishOptional(id: string) { const o = this.def.optional?.find((x) => x.id === id); if (!o || this.optionalDone.has(id)) return false; this.shown.add(id); this.optionalDone.add(id); this.listener.onOptional?.(o, 'done'); return true; }
  private reveal(before: string[]) { for (const o of this.openOptional) if (!before.includes(o.id) && !this.shown.has(o.id)) { this.shown.add(o.id); this.listener.onOptional?.(o, 'open'); } }
  /** Announces work the story has just opened. The first call only takes stock, so a loaded game does not repeat itself. */
  refresh() { if (this.fresh) { this.fresh = false; for (const o of this.openOptional) this.shown.add(o.id); } else this.reveal([]); }
  private fresh = true;

  serialize(): MissionProgress { return { missionId: this.def.id, index: this.index, finished: this.finished, ...(this.examined.size ? { examined: [...this.examined] } : {}) }; }
  restore(p: MissionProgress, discovered: LocationId[]) {
    if (p.missionId !== this.def.id) throw new Error(`Progress of ${p.missionId} does not belong to ${this.def.id}`);
    this.index = Math.max(0, Math.min(this.def.objectives.length - 1, Math.floor(p.index))); this.finished = p.finished;
    discovered.forEach((d) => this.discovered.add(d)); for (const x of p.examined ?? []) if (this.wanted.has(x)) this.examined.add(x);
  }
}
