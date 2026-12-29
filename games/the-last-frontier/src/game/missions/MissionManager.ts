import type { LocationId } from '../../data/world/layout';
import type { MissionDef, MissionEvent, MissionProgress, ObjectiveDef } from './types';

export interface MissionListener { onObjectiveComplete?(o: ObjectiveDef, next: ObjectiveDef | null): void; onMissionComplete?(m: MissionDef): void }

/** Linear, data-driven objective tracker. */
export class MissionManager {
  index = 0; finished = false;
  readonly discovered = new Set<LocationId>();
  constructor(readonly def: MissionDef, private listener: MissionListener = {}) {}

  get current(): ObjectiveDef | null { return this.finished ? null : this.def.objectives[this.index]; }
  /** Progress inside the current objective, e.g. [1, 2] surveyed locations. */
  get count(): [number, number] | null {
    const g = this.current?.goal;
    return g?.type === 'discover' ? [Math.min(g.count, g.anyOf.filter((l) => this.discovered.has(l)).length), g.count] : null;
  }

  handle(e: MissionEvent) {
    if (e.type === 'discover') this.discovered.add(e.location);
    const g = this.current?.goal;
    if (!g) return;
    const done =
      (g.type === 'enter' && e.type === 'enter' && e.location === g.location) ||
      (g.type === 'talk' && e.type === 'talk' && e.npc === g.npc) ||
      (g.type === 'inspect' && e.type === 'inspect' && e.object === g.object);
    if (done) this.advance(); else this.settle();
  }
  /** Completes a discovery objective that was already satisfied by earlier exploration. */
  private settle() { const c = this.count; if (c && c[0] >= c[1]) this.advance(); }
  private advance() {
    const o = this.def.objectives[this.index], last = this.index === this.def.objectives.length - 1;
    if (last) this.finished = true; else this.index++;
    this.listener.onObjectiveComplete?.(o, this.current);
    if (last) this.listener.onMissionComplete?.(this.def); else this.settle();
  }

  serialize(): MissionProgress { return { missionId: this.def.id, index: this.index, finished: this.finished }; }
  restore(p: MissionProgress, discovered: LocationId[]) {
    if (p.missionId !== this.def.id) return;
    this.index = Math.max(0, Math.min(this.def.objectives.length - 1, Math.floor(p.index))); this.finished = p.finished;
    discovered.forEach((d) => this.discovered.add(d));
  }
}
