import { missionById } from '../../data/campaign/missions';
import { STANDING } from '../../data/story/briefing';
import { INTEL, type IntelId } from '../../data/story/intel';
import { band, type PersonId } from '../../data/story/people';
import { DECIDED, EVIDENCE, EVIDENCE_WORDS, WHEREABOUTS_WORDS } from '../../data/story/record';
import { CHARACTERS } from '../../data/characters/characters';
import { displayName, type CharacterId } from '../characters/CharacterData';
import type { SaveGame } from '../save/SaveManager';
import type { DecisionId } from '../story/WorldState';
import { settled } from './progress';

export interface Entry { id: string; title: string; text: string }
/** A campaign in words, read from a save and from nothing else. Nothing here is added up. */
export interface CampaignRecord {
  /** In the order they were made. */ decisions: (Entry & { mission: string })[]; evidence: (Entry & { state: string })[]; findings: (Entry & { source: string; deduced: boolean })[]; people: { id: CharacterId; name: string; words: string }[];
}
export function recordOf(s: SaveGame): CampaignRecord {
  const w = s.world, pkg = missionById(s.mission.missionId), c = pkg ? settled(s.campaign, w, pkg) : s.campaign;
  return {
    decisions: Object.entries(w?.decisions ?? {}).flatMap(([id, v]) => { const d = DECIDED[id as DecisionId], text = d?.answers[v]; return text ? [{ id, title: d.about, text, mission: d.mission }] : []; }),
    evidence: Object.entries(c.evidence).flatMap(([id, v]) => (EVIDENCE[id] ? [{ id, ...EVIDENCE[id], state: EVIDENCE_WORDS[v] }] : [])),
    findings: (w?.intel ?? []).flatMap((id) => { const i = INTEL[id as IntelId]; return i ? [{ id, title: i.title, text: i.text, source: i.source, deduced: !!i.deduced }] : []; }),
    people: CHARACTERS.filter((x) => x.id !== s.characterId).map((x) => ({ id: x.id, name: displayName(x), words: WHEREABOUTS_WORDS[c.people[x.id]] ?? STANDING[band(w?.minds[x.id as PersonId]?.trust ?? 0)] })),
  };
}
export interface Difference { id: string; about: string; campaign: string; replay: string; same: boolean }
/** A replay beside the campaign: what was decided in this mission then and now, and what was only found now. The two saves are read, never mixed. */
export function compareReplay(campaign: SaveGame, replay: SaveGame): { decisions: Difference[]; found: string[] } {
  const a = recordOf(campaign), b = recordOf(replay), id = replay.mission.missionId, NONE = 'Not decided', of = (r: CampaignRecord, d: string) => r.decisions.find((x) => x.id === d)?.text ?? NONE;
  return {
    decisions: Object.entries(DECIDED).filter(([, d]) => d.mission === id).map(([d, x]) => ({ id: d, about: x.about, campaign: of(a, d), replay: of(b, d), same: of(a, d) === of(b, d) })).filter((x) => x.campaign !== NONE || x.replay !== NONE),
    found: b.findings.filter((f) => !a.findings.some((x) => x.id === f.id)).map((f) => f.title),
  };
}
