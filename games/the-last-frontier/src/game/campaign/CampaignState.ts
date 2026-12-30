import { missionById } from '../../data/campaign/missions';
import type { CharacterId } from '../characters/CharacterData';
import { CHARACTERS } from '../../data/characters/characters';

/** Where one of the four is between missions. Whether somebody can join the squad is worked out from this, never stored beside it. */
export const WHEREABOUTS = ['with_us', 'elsewhere', 'hurt', 'held', 'lost'] as const;
/** Where the people of Sonapani are. */
export const VILLAGERS = ['devgarh', 'home', 'school', 'ridge'] as const;
/** Knowing something and being able to prove it are different things: findings are in WorldState.intel, proof is here. */
export const EVIDENCE_STATES = ['held', 'copied', 'given', 'lost'] as const;
export const ENDINGS = ['A', 'B', 'C'] as const;

export interface CampaignSave {
  /** Being played, or next. */ mission: string; /** In the order they were finished, with the play time in seconds. */ completed: { id: string; at: number }[];
  evidence: Record<string, (typeof EVIDENCE_STATES)[number]>; people: Record<CharacterId, (typeof WHEREABOUTS)[number]>; villagers: (typeof VILLAGERS)[number]; ending: (typeof ENDINGS)[number] | null;
}
export const newCampaign = (mission: string): CampaignSave => ({ mission, completed: [], evidence: {}, people: Object.fromEntries(CHARACTERS.map((c) => [c.id, 'with_us'])) as CampaignSave['people'], villagers: 'devgarh', ending: null });

/** What lasts beyond a mission and is not already in WorldState: which missions are done, who is where and what can be proven. Named facts, no scores. */
export class CampaignState {
  private facts: CampaignSave;
  constructor(mission: string) { this.facts = newCampaign(mission); }
  get mission() { return this.facts.mission; }
  get completed(): readonly { id: string; at: number }[] { return this.facts.completed; }
  finished(mission: string) { return this.facts.completed.some((c) => c.id === mission); }
  finish(mission: string, at: number) { if (!this.finished(mission)) this.facts.completed.push({ id: mission, at }); }
  serialize(): CampaignSave { return structuredClone(this.facts); }
  /** Expects a repaired save, see parseCampaign. */ restore(s: CampaignSave) { this.facts = structuredClone(s); }
}

const obj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const oneOf = <T extends string>(v: unknown, list: readonly T[], or: T) => list.find((x) => x === v) ?? or;
/** Repairs the campaign entry by entry. The mission being played is the one the rest of the save belongs to. */
export function parseCampaign(raw: unknown, playing: { missionId: string; finished: boolean }, now: number): CampaignSave {
  const fresh = newCampaign(playing.missionId), r = obj(raw) ? raw : {}, people = obj(r.people) ? r.people : {}, completed: CampaignSave['completed'] = [];
  for (const c of Array.isArray(r.completed) ? r.completed : []) if (obj(c) && typeof c.id === 'string' && missionById(c.id) && !completed.some((x) => x.id === c.id)) completed.push({ id: c.id, at: typeof c.at === 'number' && Number.isFinite(c.at) ? Math.max(0, Math.min(1e9, c.at)) : 0 });
  if (playing.finished && !completed.some((x) => x.id === playing.missionId)) completed.push({ id: playing.missionId, at: now });
  return {
    ...fresh, completed, villagers: oneOf(r.villagers, VILLAGERS, fresh.villagers), ending: ENDINGS.find((e) => e === r.ending) ?? null,
    evidence: Object.fromEntries(Object.entries(obj(r.evidence) ? r.evidence : {}).filter((x): x is [string, CampaignSave['evidence'][string]] => x[0].length < 64 && (EVIDENCE_STATES as readonly unknown[]).includes(x[1])).slice(0, 64)),
    people: Object.fromEntries(Object.entries(fresh.people).map(([k, or]) => [k, oneOf(people[k], WHEREABOUTS, or)])) as CampaignSave['people'],
  };
}
