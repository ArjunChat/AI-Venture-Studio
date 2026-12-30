import { afterEach, describe, expect, it } from 'vitest';
import { FORGOTTEN_STATION } from '../../src/data/missions/mission03Package';
import type { CharacterId } from '../../src/game/characters/CharacterData';
import type { IntelId } from '../../src/data/story/intel';
import { playStation, StationRun, type Plan3 } from './stationRun';

let r: StationRun | null = null; afterEach(() => { r?.s.dispose(); r = null; });
const evidence = (x: StationRun) => FORGOTTEN_STATION.leave!({ has: (i: IntelId) => x.s.story.has(i), did: (e: never) => x.s.story.did(e), decided: (d: never) => x.s.story.decided(d) } as never).evidence;

describe('Mission 03 on foot', () => {
  const ways: [CharacterId, string, Plan3, Record<string, string>, Record<string, string>][] = [
    ['aditya', 'by the name of the pass, and shuts the door', { optional: true }, { stanzin: 'vouched', station_entry: 'invited', pant: 'working', water: 'door' }, { letter_samples: 'held', measurements: 'held', three_warnings: 'lost', true_drawing: 'copied' }],
    ['nandita', 'down the shaft, and saves the archive', { way: 'shaft', water: 'archive', pant: /stay in this/ }, { stanzin: 'vouched', station_entry: 'unnoticed', pant: 'held', water: 'archive' }, { letter_samples: 'held', three_warnings: 'held', true_drawing: 'held' }],
    ['rohan', 'with a crowbar, and out by the shaft', { way: 'bolt', up: 'shaft', stanzin: /Relieve/, pant: /arrest/, page: /Nobody else/ }, { stanzin: 'relieved', station_entry: 'forced', pant: 'arrested', water: 'door' }, { letter_samples: 'held', three_warnings: 'lost' }],
    ['vikram', 'by the name of the pass, and saves the archive', { water: 'archive', optional: true }, { stanzin: 'vouched', station_entry: 'invited', pant: 'working', water: 'archive' }, { letter_samples: 'held', measurements: 'held', three_warnings: 'held', true_drawing: 'held' }],
  ];
  it.each(ways)('%s goes in %s', async (who, _how, plan, decided, kept) => {
    r = await StationRun.start(who); playStation(r, plan); const st = r.s.story; expect(r.completed, `${r.goal}`).toBe(true); expect(r.done).toEqual(FORGOTTEN_STATION.def.objectives.map((o) => o.id));
    for (const [k, v] of Object.entries(decided)) expect(st.decided(k as never), k).toBe(v); expect(evidence(r)).toEqual(kept); expect(FORGOTTEN_STATION.encounters).toHaveLength(0);
    if (plan.optional) { expect(st.has('missing_metres') && st.has('gallery_two') && st.has('seven_names')).toBe(true); expect(st.did('coffins_told'), 'Vikram tells what he carried').toBe(true); }
    expect(st.has('shaft')).toBe(plan.way === 'shaft' || plan.up === 'shaft'); expect(st.has('gallery_two')).toBe(!!plan.optional || plan.water === 'archive');
    const j = r.s.people.get('joshi')!; expect(j.target.y - r.s.level.terrain.heightAt(j.x, j.z), 'Joshi sits on the wagon, not over it').toBeCloseTo(1.06, 1);
    expect([...r.s.water.values()].some((l) => l > 0.5), 'the lower level takes water').toBe(true);
    for (const p of ['pant', 'sarita', 'joshi']) expect(Math.hypot(r.s.people.get(p)!.x, r.s.people.get(p)!.z - 10), `${p} is out in the open`).toBeLessThan(9);
  }, 60000);
});
