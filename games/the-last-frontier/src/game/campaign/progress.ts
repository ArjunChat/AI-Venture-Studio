import { CAMPAIGN } from '../../data/campaign/missions';
import { outcomeOf } from '../../data/campaign/rules';
import { CODA } from '../../data/missions/coda';
import type { IntelId } from '../../data/story/intel';
import { PEOPLE, settle, type StoryEventId } from '../../data/story/people';
import type { CharacterId } from '../characters/CharacterData';
import { DEFAULT_OUTFITS } from '../characters/Customization';
import type { MissionPackage } from '../missions/MissionPackage';
import type { SaveGame } from '../save/SaveManager';
import type { Decision, DecisionId, PlaceId, PlaceState, WorldSave } from '../story/WorldState';
import type { CampaignSave } from './CampaignState';

/** What is written down about a campaign, asked by name. Conditions between missions may use this and nothing else, so there is never a number to compare. */
export interface Facts { has(i: IntelId): boolean; did(e: StoryEventId): boolean; decided<K extends DecisionId>(d: K): Decision<K> | undefined; place<K extends PlaceId>(p: K): PlaceState<K> | undefined; /** A conversation was had. */ said(topic: string): boolean }
/** The campaign as the next mission sees it when it begins. */
export interface CampaignView extends Facts { player: CharacterId; finished(mission: string): boolean; /** What became of a piece of evidence. */ proof(id: string): CampaignSave['evidence'][string] | undefined; people: CampaignSave['people']; villagers: CampaignSave['villagers'] }
/** What a mission writes down for the ones after it. Only what is named changes. */
export type Consequence = Partial<Pick<CampaignSave, 'evidence' | 'villagers' | 'ending'>> & { people?: Partial<CampaignSave['people']> };
/** How a mission begins for this campaign. */
export interface Setup { /** Instead of the usual place of the level. */ spawn?: { x: number; z: number; yaw: number }; /** Seen through somebody else's eyes, because the one who was played did not come back. */ as?: CharacterId }

export function factsOf(w: WorldSave | undefined): Facts {
  return { has: (i) => !!w?.intel.includes(i), did: (e) => !!w?.events.includes(e), decided: ((d: DecisionId) => w?.decisions[d]) as Facts['decided'], place: ((p: PlaceId) => w?.places[p]) as Facts['place'], said: (t) => !!w?.topics.includes(t) };
}
/** The campaign with what the mission being played leaves behind, as far as that is certain by now. */
export function settled(c: CampaignSave, w: WorldSave | undefined, pkg: MissionPackage): CampaignSave {
  const x = pkg.leave?.(factsOf(w)) ?? {}; return { ...c, evidence: { ...c.evidence, ...x.evidence }, people: { ...c.people, ...x.people }, villagers: x.villagers ?? c.villagers, ending: x.ending ?? c.ending };
}
/** The mission after the one named. After the last there is the morning that follows from what was decided there, if the record of it is given. */
export const nextMission = (id: string, w?: WorldSave): MissionPackage | null => {
  const i = CAMPAIGN.findIndex((m) => m.def.id === id); if (i < 0) return null; if (CAMPAIGN[i + 1]) return CAMPAIGN[i + 1]; const o = w && outcomeOf(factsOf(w)); return o ? CODA[o.flood ? 1 : 0] : null;
};

/**
 * The first save of the mission that follows a finished one. Everything known, decided, remembered and proven goes along. What belongs to the old place stays there: position, doors, opponents, discovered sites and progress.
 * Between missions feelings calm down, and trust keeps its band but moves a third of the way to the middle of it, so that later acts still matter.
 */
export function advance(from: SaveGame, next: MissionPackage, now = Date.now()): SaveGame {
  const { world: w, combat, campaign: c } = from; if (!from.mission.finished) throw new Error(`${from.mission.missionId} is not finished`); if (!w) throw new Error('This save has to be loaded once before it can go on');
  const campaign: CampaignSave = { ...structuredClone(c), mission: next.def.id };
  const view: CampaignView = { ...factsOf(w), player: from.characterId, finished: (id) => c.completed.some((x) => x.id === id), proof: (id) => c.evidence[id], people: campaign.people, villagers: campaign.villagers }, setup = next.enter?.(view) ?? {}, at = setup.spawn ?? next.level.spawn, as = setup.as && setup.as !== from.characterId ? setup.as : null, full: [number, number] = [999, 999];
  return {
    version: from.version, savedAt: now, playSeconds: from.playSeconds, characterId: as ?? from.characterId, customization: as ? { ...DEFAULT_OUTFITS[as] } : { ...from.customization },
    player: { x: at.x, y: -50, z: at.z, yaw: at.yaw, pitch: 0, health: 100, stamina: 100 } /* the ground of the new level lifts them up */,
    mission: { missionId: next.def.id, index: 0, finished: false }, discovered: [], flags: [],
    combat: { loadout: { primary: combat?.loadout.primary ?? 'rifle', active: null, rounds: { primary: full, secondary: full } }, squad: null, enemies: {}, optional: [], plates: [] },
    world: { ...structuredClone(w), minds: Object.fromEntries(PEOPLE.filter((p) => w.minds[p]).map((p) => { const m = w.minds[p]; return [p, { trust: +settle(m.trust).toFixed(2), mood: 'neutral' as const, strength: 0, memories: m.memories.map((x) => ({ ...x })) }]; })) }, campaign,
  };
}
