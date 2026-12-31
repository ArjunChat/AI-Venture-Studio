import { afterEach, describe, expect, it } from 'vitest';
import { CODA } from '../../src/data/missions/coda';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import { after, playCoda, startCoda } from './codaRun';
import type { Past } from './devgarhRun';
import { BEST, SPRUNG, WORST, type Plan6 } from './headwallRun';
import type { MissionRun } from './missionRun';
import { checkWords } from './words';

let r: MissionRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const mornings: [string, CharacterId, Past, Plan6, { id: string; as?: CharacterId; end: RegExp; gone?: CharacterId }][] = [
  ['after the lake has run out', 'rohan', BEST, { finale: 'release' }, { id: 'coda_valley', end: /One click/ }],
  ['under a lake that is watched', 'aditya', BEST, { finale: 'hold' }, { id: 'coda_valley', end: /Two clicks/ }],
  ['with somebody hurt', 'nandita', SPRUNG, { finale: 'close', by: /Vikram|Rawat/ }, { id: 'coda_valley', end: /leave the set on/ }],
  ['without the one who was played', 'vikram', WORST, { finale: 'close', by: 'me' }, { id: 'coda_valley', as: 'nandita', gone: 'vikram', end: /leave the set on/ }],
  ['over the roofs', 'vikram', BEST, { finale: 'leave' }, { id: 'coda_buried', end: /leave the set on/ }],
  ['over the roofs, with nine names more', 'nandita', WORST, { finale: 'leave' }, { id: 'coda_buried', end: /leave the set on/ }],
];
describe('eleven days later', () => {
  it.each(mornings)('somebody walks through the valley %s', async (_, who, past, plan, want) => {
    const save = await after(who, past, plan), { campaign } = save; expect(save.mission.missionId).toBe(want.id); expect(save.characterId).toBe(want.as ?? who); r = await startCoda(save); const { s } = r;
    for (const slot of ['officer', 'squad', 'fourth'] as const) expect(s.people.get(slot)!.absent, slot).toBe(s.story.cast[slot] === want.gone); if (want.gone) expect(campaign.people[want.gone]).toBe('lost');
    playCoda(r); expect(r.completed).toBe(true); expect(r.said.at(-1)).toMatch(want.end); expect(s.mission.optionalState('coda_words')).toBe('done'); expect(s.combat.squad.active, 'everybody has their own morning').toBe(false);
    const end = s.serialize().campaign; expect(end.ending).toBe(campaign.ending); expect(end.people).toEqual(campaign.people); expect(s.pkg.epilogue!(s.story as never)).toHaveLength(7);
  }, 90000);
});
describe('what is said on the last morning', () => {
  it.each((['aditya', 'nandita', 'rohan', 'vikram'] as CharacterId[]).flatMap((w) => CODA.map((p) => [w, p.def.id, p] as const)))('works for %s in %s', async (who, _, pkg) => { expect(await checkWords(pkg, who)).toBeGreaterThan(80); }, 60000);
});
