import type { CharacterId } from '../../src/game/characters/CharacterData';
import { missionById } from '../../src/data/campaign/missions';
import { advance, nextMission } from '../../src/game/campaign/progress';
import { finishedSave } from '../../src/game/core/Simulation';
import { parseSave, type SaveGame } from '../../src/game/save/SaveManager';
import type { Past } from './devgarhRun';
import { playHeadwall, startHeadwall, type Plan6 } from './headwallRun';
import { MissionRun } from './missionRun';

export const copy = (v: unknown) => parseSave(JSON.parse(JSON.stringify(v)))!;
/** The last hour, and then the save of the morning that follows from it. */
export async function after(who: CharacterId, past: Past, plan: Plan6): Promise<SaveGame> { const r = await startHeadwall(who, past); playHeadwall(r, plan); const end = await finishedSave(copy(r.s.serialize())); r.s.dispose(); return copy(advance(end, nextMission('m06_the_last_frontier', end.world)!)); }
export const startCoda = (save: SaveGame) => MissionRun.begin(missionById(save.mission.missionId)!, save.characterId, save);
/** From the gate, or from the ridge, to the last word. */
export function playCoda(r: MissionRun, words = true, until?: string, from?: string) {
  let on = !from, off = false; const step = (id: string, f: () => void) => { if (id === from) on = true; if (id === until) off = true; if (on && !off) f(); }, { s } = r, cast = s.story.cast;
  const meet = (...ids: CharacterId[]) => { if (words) for (const slot of ['officer', 'squad', 'fourth'] as const) if (ids.includes(cast[slot]) && !s.people.get(slot)!.absent) r.at(slot, /./); }, buried = s.pkg.def.id === 'coda_buried';
  step('coda_gate', () => { r.at('sentry'); if (words) r.at('coda_register'); if (!buried) meet('rohan'); });
  step('coda_paper', () => { r.at('coda_paper'); if (buried) meet('nandita', 'aditya', 'rohan'); else { meet('nandita', 'aditya'); if (!s.people.get('pant')!.absent) r.at('pant'); } });
  step('coda_village', () => { r.at('elder'); meet('vikram'); if (words) r.at('coda_chair'); });
  step('coda_names', () => { r.at('coda_names'); r.at('sarita'); });
  step('coda_relay', () => r.at('signaller'));
}
