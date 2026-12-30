import type { MissionPackage, Whereabouts } from '../../game/missions/MissionPackage';
import type { LivingState, StoryDirector } from '../../game/story/StoryDirector';
import { DIALOGUE_04 } from '../dialogue/mission04';
import { DEVGARH } from '../levels/devgarh';
import { SCENES_04 } from '../scenes/mission04';
import { ROUTINES_04 } from '../story/routines04';
import { CAST_04, dressDevgarh, OBJECTS_04 } from '../world/devgarhScene';
import { MISSION_04 } from './mission04';
import { RIVER_ROAD, WORKS_YARD } from './mission04Encounters';
import { STORY_04 } from './mission04Story';

const at = (x: number, z: number, yaw: number, habits: Whereabouts['habits'] = ['look', 'waiting']): Whereabouts => ({ x, z, yaw, habits });
const settled = (s: LivingState) => s.did('road_settled'), told = (s: LivingState) => !!s.decided('truth'), answered = (s: LivingState) => !!s.decided('order'), done = (s: LivingState) => !!s.decided('guard'), to = (id: 'home' | 'school' | 'ridge') => (s: LivingState) => s.decided('shelter') === id && settled(s);
/** One of the people of Sonapani: at the fire, at the sawmill, and wherever the night ends. */
const villager = (fire: Whereabouts | null, mill: Whereabouts, home: Whereabouts, school: Whereabouts, ridge: Whereabouts) => [{ when: (s: LivingState) => to('home')(s) && done(s), at: null }, { when: to('home'), at: home }, { when: to('school'), at: school }, { when: to('ridge'), at: ridge }, { when: told, at: mill }, ...(fire ? [{ when: answered, at: fire }] : [])];
/** Whoever of the squad stays with them. */
const guard = (id: 'squad' | 'fourth', school: Whereabouts, ridge: Whereabouts) => { const stays = (s: LivingState) => done(s) && (s as StoryDirector).cast[id] === s.decided('guard'); return [{ when: (s: LivingState) => stays(s) && s.decided('shelter') === 'home', at: null }, { when: (s: LivingState) => stays(s) && s.decided('shelter') === 'school', at: school }, { when: stays, at: ridge }]; };
const dark = (s: LivingState) => (told(s) ? null : false);

export const LINES_OF_TRUST: MissionPackage = {
  def: MISSION_04, level: DEVGARH, cast: CAST_04, routines: ROUTINES_04, objects: OBJECTS_04, dress: dressDevgarh, script: DIALOGUE_04,
  squad: { after: 'm4_tea', bark: 'You were in there for a whole pot. With you.' }, encounters: [WORKS_YARD, RIVER_ROAD], story: STORY_04, scenes: SCENES_04,
  safe: [{ x: -38, z: 6, hx: 16, hz: 18 }, { x: 0, z: -4, hx: 20, hz: 52 }, { x: 14, z: 66, hx: 14, hz: 11 }, { x: -9, z: -149, hx: 13, hz: 9 }, { x: -112, z: -63, hx: 13, hz: 11 }],
  hands: { sector_note: 'point', dinner_board: 'point', shop_ledger: 'page', clinic_register: 'page', office_list: 'point', bus_times: 'point', pier_mark: 'point', yard_gate: 'beckon', yard_power: 'press', depot_book: 'page', depot_boxes: 'touch', cold_sign: 'touch', cold_empty: 'touch', cut_call: 'beckon' },
  views: {}, moments: [{ when: (s) => s.did('road_gone'), sound: 'thud' }, { when: (s) => s.did('road_gone'), sound: 'gush' }],
  locks: { depot_office: dark, depot_back: dark, cold: (s) => (!told(s) ? false : s.did('people_fetched') && s.decided('lepcha') === 'left' ? true : null) },
  shown: { dusk: answered, yard_lamps: (s) => s.decided('depot') !== undefined || (s as StoryDirector).world?.place('depot_power') !== 'off', cut_lamps: (s) => s.did('people_fetched') && !['talked', 'fought'].includes(s.decided('river_road') ?? ''), ridge_fire: to('ridge'), m4_blanket: (s) => s.decided('lepcha') !== 'freed' },
  whereabouts: {
    officer: [{ when: done, at: at(35.2, -86.2, -0.8, ['look', 'thoughtful']) }, { when: told, at: at(-42.5, -1.6, 1.4) }, { when: answered, at: at(-38.2, 13.4, 0.9) }],
    elder: villager(null, at(-7.4, -146.6, 2.6, ['idle3', 'look2']), at(14.4, 63.8, 2.4), at(-37, 0.6, 2.9), at(-113, -65.4, 2.8)),
    blankets: villager(at(-45.4, 16, -1.4), at(-10.6, -145.8, 1.7), at(16.4, 64.6, 2), at(-33.4, 0.8, 1.8), at(-115.6, -66.2, -1)),
    mender: villager(at(-39, 17.8, 0.3), at(-14.4, -147.2, 2.2), at(12.6, 65.6, 1.4), at(-39.2, 1.4, 1.6), at(-111, -60.6, 0.4)), peeler: villager(at(-43.8, 18.2, 0.6), at(-6.2, -150.8, 2.8), at(21.2, 63.4, 2.4), at(-36.6, -0.8, 2.2), at(-121, -65.4, -1.4)),
    lad: villager(at(-36.8, 14.8, 1.2), at(-2.6, -144.8, 1.2), at(21.6, 61, 1.1), at(-30.8, 1.6, 0.4), at(-106.8, -62.8, 1)),
    granny: villager(at(-42, 18.6, 0.6), at(-12.6, -151.6, 2.4), at(12.4, 60.2, 2.8), at(-40.4, -0.8, 2.4), at(-119.4, -66.6, -1.8)),
    cart: villager(at(-46.2, 18.4, -0.5), at(-4.4, -148.4, 2.2), at(18.2, 62.2, 1.6), at(-34.4, 6.2, 2.9), at(-108.4, -57.8, 0.5)),
    padma: [{ when: to('school'), at: at(-31.4, -0.4, 1.2) }, { when: told, at: at(-36.6, 5.4, 2.8) }, { when: answered, at: at(-37.8, 17.2, 0.9) }],
    suri: [{ when: told, at: null }],
    lepcha: [{ when: (s) => s.decided('lepcha') === 'freed', at: at(-9.6, -36.4, 1.2) }, { when: (s) => s.did('people_fetched'), at: null }],
    squad: guard('squad', at(-35, 2, 2.2), at(-110.6, -63.4, 1.2)), fourth: guard('fourth', at(-35, 2, 2.2), at(-110.6, -63.4, 1.2)),
  },
  parked: {
    yard_lorry1: { x: 32.6, z: 116, here: (s) => !['talked', 'seen', 'unseen'].includes(s.decided('depot') ?? '') }, yard_lorry2: { x: 34.8, z: 131, here: (s) => !['talked', 'seen', 'unseen'].includes(s.decided('depot') ?? '') }, cut_lorry: { x: 25.6, z: -106.4, here: (s) => told(s) && s.decided('river_road') !== 'talked' },
    home_lorry1: { x: 9.4, z: 58.6, here: (s) => s.decided('shelter') === 'home' && told(s) && !done(s) }, home_lorry2: { x: 9.0, z: 67.2, here: (s) => s.decided('shelter') === 'home' && told(s) && !done(s) },
  },
  leave: (f) => { const g = f.decided('guard'), w = f.decided('shelter'); return {
    evidence: { ...(f.decided('order') === 'in_writing' ? { written_order: 'held' as const } : {}), ...(f.did('list_found') ? { office_copy: 'held' as const } : {}), ...(f.decided('lepcha') === 'freed' ? { lepcha_report: 'held' as const } : {}) },
    ...(w ? { villagers: w } : {}), ...(g && g !== 'nobody' ? { people: { [g]: 'elsewhere' as const } } : {}),
  }; },
  epilogue: (f) => [
    { home: 'The people of Sonapani are in their own beds tonight, below the lake.', school: 'The people of Sonapani sleep in the old school, beside a river that is falling.', ridge: 'The people of Sonapani sleep on the threshing floors. They are cold, and they are high up.' }[f.decided('shelter') as string] ?? '',
    { told: 'They know what is above them.', calmed: 'They think that it is a precaution.' }[f.decided('truth') as string] ?? '',
    f.decided('lepcha') === 'freed' ? 'Captain Lepcha is asleep in the clinic, with the window open.' : 'Captain Lepcha was taken up to the works on the last lorry.',
  ].filter(Boolean),
};
