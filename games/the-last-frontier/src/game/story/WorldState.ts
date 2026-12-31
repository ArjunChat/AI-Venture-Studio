import type { IntelId } from '../../data/story/intel';
import { LATER, PEOPLE, TEMPER, type PersonId, type StoryEventId } from '../../data/story/people';
import { Bonds, Mind, type MindSave } from './Mind';

/** Choices Stage 5 can branch on. Each has a fixed set of answers. */
export const DECISIONS = {
  first_question: ['evacuation', 'kestrel', 'civilians'], approach: ['quiet', 'quick'], elder: ['promised', 'pressed', 'warned'], relay_plan: ['caution', 'action'], junction: ['unseen', 'seen', 'fought', 'passed'], wounded: ['treated', 'left'], witness: ['left', 'fetched'], report: ['shared', 'withheld'], recording: ['officer', 'squad', 'nobody'],
  camp_view: ['willing', 'taken', 'open'], sent: ['now', 'held'], searchers: ['unseen', 'talked', 'seen', 'fought', 'passed'], yard: ['unseen', 'talked', 'seen', 'fought', 'passed'], briefing: ['open', 'guarded'], dar: ['called', 'clinic', 'sheltered'],
  stanzin: ['vouched', 'relieved'], station_entry: ['invited', 'unnoticed', 'forced'], pant: ['working', 'held', 'arrested'], water: ['door', 'archive'],
  order: ['obeyed', 'refused', 'in_writing'], shelter: ['home', 'school', 'ridge'], truth: ['told', 'calmed'], lepcha: ['freed', 'left'], guard: ['aditya', 'rohan', 'vikram', 'nobody'], depot: ['unseen', 'talked', 'seen', 'fought', 'passed'], river_road: ['unseen', 'talked', 'seen', 'fought', 'passed'],
  drawing: ['shown', 'withheld'], way_up: ['gallery', 'stair', 'road'], chain: ['unseen', 'talked', 'seen', 'fought', 'passed'], lookout: ['unseen', 'seen', 'fought', 'passed'], camp: ['unseen', 'talked', 'seen', 'fought', 'passed'], mouth: ['unseen', 'talked', 'seen', 'fought', 'passed'], warning: ['silent', 'opened', 'line'], works: ['certificate', 'crew'],
  finale: ['release', 'hold', 'close', 'leave'], door_by: ['aditya', 'nandita', 'rohan', 'vikram'], lamp: ['taken', 'left'],
} as const;
export type DecisionId = keyof typeof DECISIONS;
export type Decision<K extends DecisionId> = (typeof DECISIONS)[K][number];

/** Lasting changes to places. */
export const PLACES = { junction: ['unknown', 'guarded', 'alerted', 'taken'], generator: ['running', 'off'], relay: ['silent', 'reached'], sonapani: ['hidden', 'found', 'reassured', 'frightened'], ravine: ['unknown', 'guarded', 'alerted', 'taken'], health_post: ['unknown', 'guarded', 'alerted', 'taken'], depot: ['unknown', 'guarded', 'alerted', 'taken'], depot_power: ['running', 'off'], river_road: ['unknown', 'guarded', 'alerted', 'taken'], works: ['unknown', 'guarded', 'alerted', 'taken'] } as const;
export type PlaceId = keyof typeof PLACES;
export type PlaceState<K extends PlaceId> = (typeof PLACES)[K][number];
export type PersonStatus = 'well' | 'hurt' | 'sheltering';

export interface WorldSave {
  events: string[]; intel: string[]; topics: string[]; decisions: Record<string, string>; places: Record<string, string>; outcomes: Record<string, string>; status: Record<string, string>; talks: Record<string, number>;
  minds: Record<string, MindSave>; bonds: Record<string, number>;
}
/** The lasting record of a campaign: what was decided, found and changed, and what everybody makes of it. Plain facts only; the rules live in StoryDirector. */
export class WorldState {
  readonly events = new Set<StoryEventId>(); /** In the order it was learned. */ readonly intel = new Set<IntelId>(); /** Conversations already had. */ readonly topics = new Set<string>();
  readonly decisions = new Map<DecisionId, string>(); readonly places = new Map<PlaceId, string>(); /** Missions and encounters by id. */ readonly outcomes = new Map<string, string>();
  readonly status = new Map<string, PersonStatus>(); /** How often the player has spoken with somebody. */ readonly talks = new Map<string, number>();
  readonly minds = Object.fromEntries(PEOPLE.map((p) => [p, new Mind(p)])) as Record<PersonId, Mind>; readonly bonds = new Bonds();

  decision<K extends DecisionId>(k: K) { return this.decisions.get(k) as Decision<K> | undefined; }
  place<K extends PlaceId>(k: K) { return (this.places.get(k) ?? PLACES[k][0]) as PlaceState<K>; }
  serialize(): WorldSave {
    return { events: [...this.events], intel: [...this.intel], topics: [...this.topics], decisions: Object.fromEntries(this.decisions), places: Object.fromEntries(this.places), outcomes: Object.fromEntries(this.outcomes), status: Object.fromEntries(this.status), talks: Object.fromEntries(this.talks), minds: Object.fromEntries(PEOPLE.filter((p) => !LATER.includes(p) || this.minds[p].memories.length || this.minds[p].trust !== TEMPER[p].start).map((p) => [p, this.minds[p].serialize()])), bonds: this.bonds.serialize() };
  }
  /** Expects a repaired save, see parseWorld. */
  restore(s: WorldSave) {
    for (const e of s.events) this.events.add(e as StoryEventId); for (const i of s.intel) this.intel.add(i as IntelId); for (const t of s.topics) this.topics.add(t);
    for (const [k, v] of Object.entries(s.decisions)) this.decisions.set(k as DecisionId, v); for (const [k, v] of Object.entries(s.places)) this.places.set(k as PlaceId, v); for (const [k, v] of Object.entries(s.outcomes)) this.outcomes.set(k, v); for (const [k, v] of Object.entries(s.status)) this.status.set(k, v as PersonStatus); for (const [k, v] of Object.entries(s.talks)) this.talks.set(k, v);
    for (const p of PEOPLE) if (s.minds[p]) this.minds[p].restore(s.minds[p]); this.bonds.restore(s.bonds);
  }
}
