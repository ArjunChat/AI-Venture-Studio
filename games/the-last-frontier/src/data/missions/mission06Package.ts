import type { MissionPackage, Whereabouts } from '../../game/missions/MissionPackage';
import type { LivingState, StoryDirector } from '../../game/story/StoryDirector';
import type { StoryEventId } from '../story/people';
import { doorState, outcomeOf, pantThere, wayOut } from '../campaign/rules';
import { DIALOGUE_06 } from '../dialogue/mission06';
import { HEADWALL } from '../levels/headwall';
import { SCENES_06 } from '../scenes/mission06';
import { ROUTINES_06 } from '../story/routines06';
import { CREST, HOOD, LAKE, TORRENT, WET } from '../world/headwallPlan';
import { CAST_06, dressHeadwall, OBJECTS_06 } from '../world/headwallScene';
import { TURNS, windsHere } from './finale';
import { MISSION_06 } from './mission06';
import { passed } from './mission03Story';
import { burns, burst, STORY_06 } from './mission06Story';

const P = Math.PI, at = (x: number, z: number, yaw: number, habits: Whereabouts['habits'] = ['look', 'waiting']): Whereabouts => ({ x, z, yaw, habits });
const inside = (s: LivingState) => s.did('gate_opened'), done = (s: LivingState) => s.did('water_done'), always = () => true, does = (f: string) => (s: LivingState) => s.decided('finale') === f;
const turn = (e: StoryEventId) => ({ sound: 'wheel' as const, run: (s: StoryDirector) => { if (!s.did(e)) s.happen(e, []); } });
/** One of the two who came along: away in the valley, at the wheel, out again or not, or waiting for the player to come out. */
const mate = (id: 'squad' | 'fourth', wait: Whereabouts, top: Whereabouts) => { const me = (s: LivingState) => (s as StoryDirector).cast[id], winds = (s: LivingState) => does('close')(s) && s.decided('door_by') === me(s); return [
  { when: (s: LivingState) => me(s) === s.decided('guard'), at: null }, { when: (s: LivingState) => winds(s) && s.did('came_out'), at: at(HOOD.x + 1.8, HOOD.z + 1.2, 0.9, ['rollHead', 'look']) }, { when: (s: LivingState) => winds(s) && s.did('door_handed'), at: null }, { when: winds, at: at(-97.7, -24, P, ['look', 'thoughtful']) },
  { when: (s: LivingState) => windsHere(s) && done(s), at: top }, { when: windsHere, at: wait },
]; };

export const THE_LAST_FRONTIER: MissionPackage = {
  def: MISSION_06, level: HEADWALL, cast: CAST_06, routines: ROUTINES_06, objects: OBJECTS_06, dress: dressHeadwall, script: DIALOGUE_06,
  squad: { after: null, bark: 'With you.' }, encounters: [], story: STORY_06, scenes: SCENES_06, safe: { x: 0, z: 0, hx: 200, hz: 200 },
  hands: {
    lake_mark: 'point', crest_bench: 'touch', cut_box: 'touch', cut_hands: 'press', keeper_rules: 'point', gate_lock: 'pull', lake_gauge: 'touch', head_phone: 'take', crew_hooks: 'point', valve_wheel_1: 'pull', valve_wheel_2: 'pull', valve_wheel_3: 'pull', gallery_down: 'point', gallery_up: 'point', door_look: 'touch', gallery_two: 'touch', mohan_lamp: 'touch', shaft_look: 'touch', wheel_four: 'pull', shaft_climb: 'pull', door_knock: 'touch', iron_hood: 'touch',
  },
  views: {}, moments: [{ when: (s) => s.did('dam_gone'), sound: 'thud' }, { when: (s) => s.did('dam_gone'), sound: 'gush' }, { when: (s) => s.did('valve_1'), sound: 'gush' }, { when: (s) => s.did('four_shut'), sound: 'door_steel' }, { when: (s) => s.did('wait_valves'), sound: 'wheel' }, { when: (s) => s.did('four_lost') && !windsHere(s), sound: 'knock' }],
  locks: { adit_gate: (s) => inside(s), door_four: (s) => !(s.did('four_shut') || doorState(s) === 'shut') },
  passages: { gallery_down: { to: at(-100, -35.4, P) }, gallery_up: { to: at(-46.4, -27, P / 2) }, shaft_climb: { to: at(HOOD.x, HOOD.z + 1.9, P), event: 'shaft_out' } },
  cuts: { came_out: at(HOOD.x - 1.2, HOOD.z + 2.6, -0.8), wait_valves: at(-57.4, -29.6, -0.5) },
  acts: {
    gate_lock: { sound: 'key', run: (s) => s.happen('gate_opened', [s.officer, 'meher']) }, valve_wheel_1: turn('valve_1'), valve_wheel_2: turn('valve_2'), valve_wheel_3: turn('valve_3'),
    wheel_four: { sound: 'wheel', run: (s) => { const e = TURNS.find((t) => !s.did(t)); if (e) s.happen(e, []); } }, door_knock: { sound: 'knock', run: (s) => s.happen('door_knock', []) },
  },
  flood: [
    { id: 'lake', area: LAKE.area, base: LAKE.base, from: 10.4, level: (s) => (burst(s) ? { to: 1.5, rate: 0.3 } : s.did('dam_gone') ? { to: 6.5, rate: 0.02 } : { to: 10.4, rate: 0.01 }) },
    { id: 'wet', area: WET, base: { x: -100, z: -26 }, from: 0.3, level: (s) => (s.did('four_shut') ? { to: 1.1, rate: 0.01 } : { to: [0.3, 0.5, 0.68, 0.84, 1][TURNS.filter((t) => s.did(t)).length] + (doorState(s) === 'shut' ? 0.15 : 0), rate: 0.03 }) },
  ],
  shown: {
    dam: (s) => !s.did('dam_gone'), water_runs: (s) => s.did('valve_1') || (s.did('dam_gone') && !burst(s)), ...Object.fromEntries(TORRENT.map((p, k) => [`torrent_${k}`, (s: LivingState) => burst(s) && (s.did('lake_lost') || passed(s, 'burst') >= p.at)])), town_1: burns(0), town_2: burns(1), town_3: burns(2), pant_lamp: (s) => pantThere(s) && !s.did('dam_gone'), mohan_lamp: (s) => s.decided('lamp') !== 'taken', gate_shut: (s) => !inside(s), door_sprung: (s) => doorState(s) === 'sprung' && !s.did('four_shut'),
  },
  parked: { shaft_blocked: { x: -95, z: -26, here: (s) => wayOut(s) === 'unknown' } },
  whereabouts: {
    squad: mate('squad', at(-60, -22.8, 0.4), at(13, CREST(13) + 1.8, P)), fourth: mate('fourth', at(-66, -23.4, -0.4), at(-2.6, CREST(-2.6) + 1.8, P)),
    officer: [{ when: done, at: at(4.4, CREST(4.4) + 1.4, P, ['look', 'thoughtful']) }, { when: inside, at: at(-59.6, -25, 0.9, ['look', 'thoughtful']) }],
    meher: [{ when: (s) => done(s) && !s.did('water_held'), at: at(-63.6, 22.8, -1.2, ['thoughtful']) }, { when: inside, at: at(-54.4, -31.4, 0, ['thoughtful', 'touchFace']) }],
    arvind: [{ when: done, at: at(10.2, CREST(10.2) + 1.2, P, ['look']) }, { when: inside, at: at(-57.2, -23.6, 1, ['look', 'stretch']) }],
    sarita: [{ when: (s) => s.decided('pant') === 'arrested', at: null }, { when: done, at: at(0.8, CREST(0.8) + 1.6, P, ['look', 'thoughtful']) }, { when: inside, at: at(-78.4, -29.5, 0, ['look', 'thoughtful']) }, { when: always, at: at(19.8, -33.8, 0.2, ['look', 'thoughtful']) }],
    pant: [{ when: (s) => !pantThere(s), at: null }, { when: does('release'), at: at(84, -17.2, -1.8, ['thoughtful', 'look2']) }, { when: done, at: at(-59.2, 24.8, 1.4, ['thoughtful', 'touchFace']) }, { when: (s) => s.did('door_seen'), at: at(-63.8, -24.4, 0, ['thoughtful', 'touchFace']) }, { when: always, at: at(84, -17.2, -1.8, ['thoughtful', 'look2']) }],
  },
  leave: (f) => { const o = outcomeOf(f), w = f.decided('door_by'); return o ? { ending: o.ending, ...(w && (o.door === 'lost' || o.door === 'hurt') ? { people: { [w]: o.door } } : {}) } : {}; },
  epilogue: (f) => {
    const o = outcomeOf(f); if (!o) return [];
    return [
      o.ending === 'A' ? 'Chhaya Tal runs out through the Kharak gorge, by a hand\'s width in the hour. In four days there will be a hollow full of mud, and seven people who can be brought out.' : o.ending === 'B' ? 'The door is shut, and the weight is off it. The lake is still there. So is a lieutenant with a cup of tea, who listens to it.' : o.flood ? 'The bank gave way in four minutes. The outpost, the junction, Sonapani and the streets by the river are under stones.' : 'Door Four is shut from the wet side. The bank stays dry, and nobody will ever go into that hill again.',
      o.flood ? { safe: 'The people of Sonapani stood on the threshing floors and watched it pass below them.', moved: 'The people of Sonapani got out in time. They had their shoes on.', late: 'The people of Sonapani were still on the road. Some of them are in the clinic, and all of them are alive.', lost: 'Not all of the people of Sonapani woke up in time. Nobody had told them.' }[o.people] : 'Nobody below has lost more than a night\'s sleep.',
      { walked: 'Whoever wound the door climbed out by the shaft, and asked for something hot.', hurt: 'Whoever wound the door climbed out by the shaft, over ice, and had to be carried from there.', lost: 'Whoever wound the door knew that there was no way back, and counted to fifty-two.' }[o.door as string] ?? '',
    ].filter(Boolean);
  },
};
