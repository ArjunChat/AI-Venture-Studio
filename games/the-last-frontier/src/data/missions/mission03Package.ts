import type { MissionPackage } from '../../game/missions/MissionPackage';
import type { LivingState } from '../../game/story/StoryDirector';
import { DIALOGUE_03 } from '../dialogue/mission03';
import { STATION } from '../levels/station';
import { SCENES_03 } from '../scenes/mission03';
import { ROUTINES_03 } from '../story/routines03';
import { LOW_DRY, LOW_WET } from '../world/stationPlan';
import { CAST_03, dressStation, OBJECTS_03 } from '../world/stationScene';
import { MISSION_03 } from './mission03';
import { STORY_03 } from './mission03Story';

const shot = (s: LivingState) => s.did('second_shot'), out = (s: LivingState) => s.did('water_settled'), chosen = (s: LivingState) => !!s.decided('water'), door = (s: LivingState) => s.decided('water') === 'door';
const dry = { base: { x: 0, z: -80 }, from: -0.12, level: (s: LivingState) => (s.decided('water') === 'archive' ? { to: 1.5, rate: 0.011 } : door(s) ? { to: 0.16, rate: 0.01 } : shot(s) ? { to: 0.3, rate: 0.02 } : { to: -0.12, rate: 0.1 }) };
const wet = { base: { x: 0, z: -90 }, from: 0.03, level: (s: LivingState) => (door(s) ? { to: 3, rate: 0.024 } : s.decided('water') === 'archive' ? { to: 1.5, rate: 0.011 } : shot(s) ? { to: 0.42, rate: 0.02 } : { to: 0.03, rate: 0.1 }) };

export const FORGOTTEN_STATION: MissionPackage = {
  def: MISSION_03, level: STATION, cast: CAST_03, routines: ROUTINES_03, objects: OBJECTS_03, dress: dressStation, script: DIALOGUE_03,
  squad: { after: 'm3_brief', bark: 'With you. If it is a tunnel, I would like to be the one who does not go last.' }, encounters: [], safe: { x: -4, z: -52, hx: 34, hz: 56 }, story: STORY_03, scenes: SCENES_03,
  hands: {
    sign_prints: 'touch', sign_splice: 'touch', sign_pole: 'touch', milestone: 'touch', door_tube: 'touch', door_bolt: 'pull', shaft_head: 'pull', shaft_foot: 'pull', listen_chart: 'point', listen_keys: 'press', old_phone: 'pull', bunk_calendars: 'point', bunk_beds: 'touch', type_machine: 'press', type_manual: 'page', plant_board: 'point', wall_plan: 'point', float_wall: 'point',
    file_one: 'page', file_two: 'page', file_three: 'page', draw_register: 'page', plan_chest: 'pull', box_originals: 'touch', box_ledger: 'take', box_drawing: 'take', door_names: 'touch', tape_marks: 'touch', door_wheel: 'pull', door_sign: 'point', saral_bars: 'touch', gallery_leaves: 'touch', gallery_lamp: 'touch',
  },
  views: {}, moments: [{ when: shot, sound: 'thud' }, { when: shot, sound: 'gush' }, { when: door, sound: 'wheel' }],
  locks: { station: (s) => (s.did('station_entered') ? true : false), door_four: (s) => !door(s) },
  cuts: { door_wound: { x: 1.6, z: -88.2, yaw: 0.5 } },
  passages: { shaft_head: { to: { x: 6, z: -90, yaw: Math.PI / 2 }, event: 'station_unnoticed' }, shaft_foot: { to: { x: 53.4, z: -35, yaw: 2.6 }, event: 'shaft_climbed' } },
  acts: { box_drawing: { sound: 'page', run: (s) => s.happen('box_drawing') }, box_ledger: { sound: 'holster', run: (s) => s.happen('box_ledger') } },
  flood: [...LOW_DRY.map((area, i) => ({ id: `dry${i}`, area, ...dry })), ...LOW_WET.map((area, i) => ({ id: `wet${i}`, area, ...wet }))],
  shown: { lamp_wet: (s) => !shot(s), burnt: (s) => s.decided('station_entry') === 'forced' },
  whereabouts: {
    officer: [{ when: (s) => shot(s), at: { x: 4.6, z: 13.6, yaw: 0.4, habits: ['look', 'thoughtful'] } }],
    pant: [{ when: out, at: { x: -5.4, z: 9.6, yaw: 0.5, habits: ['thoughtful', 'look2'] } }],
    sarita: [{ when: out, at: { x: -3.6, z: 8.2, yaw: 0.3, habits: ['look', 'waiting'] } }, { when: chosen, at: null }],
    joshi: [{ when: out, at: { x: 2.9, z: 9.9, yaw: 2.4, seat: 1.06 } }, { when: chosen, at: null }],
    fourth: [{ when: out, at: { x: 1.2, z: 11.4, yaw: -2, habits: ['look2'] } }, { when: chosen, at: null }],
  },
  leave: (f) => { const saved = f.decided('water') === 'archive', read = f.did('warnings_read'); return { evidence: {
    ...(f.has('typed_here') ? { letter_samples: 'held' as const } : {}), ...(f.has('eleven_metres') ? { measurements: 'held' as const } : {}),
    ...(read ? { three_warnings: saved ? 'held' as const : 'lost' as const } : {}), ...(saved ? { true_drawing: 'held' as const } : f.has('gallery_two') ? { true_drawing: 'copied' as const } : {}),
  } }; },
  epilogue: (f) => [
    { working: 'Ishwar Pant is at his gauges, with somebody beside him.', held: 'Ishwar Pant is under guard until his drawings have been checked.', arrested: 'Ishwar Pant is under arrest. Somebody has to read the sixth gauge.' }[f.decided('pant') as string] ?? '',
    { door: 'Door Four is shut. It holds, and the proof is gone.', archive: 'The archive is dry. The lower level is not, and Door Four stands open under it.' }[f.decided('water') as string] ?? '',
    f.decided('stanzin') === 'vouched' ? 'Stanzin Wangdus is still at his set.' : 'Somebody from Sector sits at Stanzin\'s set.',
  ].filter(Boolean),
};
