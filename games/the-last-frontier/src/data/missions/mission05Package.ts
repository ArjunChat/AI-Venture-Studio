import type { MissionPackage, Whereabouts } from '../../game/missions/MissionPackage';
import type { LivingState, StoryDirector } from '../../game/story/StoryDirector';
import { pantThere, stairOpen } from '../campaign/rules';
import { DIALOGUE_05 } from '../dialogue/mission05';
import { SEEDHI } from '../levels/seedhi';
import { SCENES_05 } from '../scenes/mission05';
import { ROUTINES_05 } from '../story/routines05';
import { LIT, on, type RoomId } from '../world/seedhiPlan';
import { CAST_05, dressSeedhi, OBJECTS_05 } from '../world/seedhiScene';
import { MISSION_05 } from './mission05';
import { THE_CHAIN, THE_LOOKOUT, THE_MOUTH, THE_WORKS } from './mission05Encounters';
import { STORY_05 } from './mission05Story';

const at = (x: number, z: number, yaw: number, habits: Whereabouts['habits'] = ['look', 'waiting']): Whereabouts => ({ x, z, yaw, habits }), within = (id: RoomId, lx: number, lz: number, yaw: number, habits?: Whereabouts['habits']) => { const p = on(id, lx, lz); return at(p.x, p.z, yaw, habits); };
const snow = (s: LivingState) => s.did('snow_down'), done = (s: LivingState) => s.did('suri_done'), always = () => true, W = -Math.PI / 2;
/** Whoever stayed with the people of Sonapani is not on this mountain. */
const guard = (id: 'squad' | 'fourth') => [{ when: (s: LivingState) => (s as StoryDirector).cast[id] === s.decided('guard'), at: null }];
const dark = { flood_west: 'west_dark', flood_gate: 'gate_dark', flood_mouth: 'mouth_dark' } as const, burns = (id: keyof typeof dark) => (s: LivingState) => !s.did(dark[id]) && !snow(s), off = (id: keyof typeof dark) => ({ sound: 'power_down' as const, noise: 40, run: (s: StoryDirector) => { if (!s.did(dark[id])) s.happen(dark[id], []); } });

export const POINT_OF_NO_RETURN: MissionPackage = {
  def: MISSION_05, level: SEEDHI, cast: CAST_05, routines: ROUTINES_05, objects: OBJECTS_05, dress: dressSeedhi, script: DIALOGUE_05,
  squad: { after: 'm5_shed', bark: 'Gloves on. With you.' }, encounters: [THE_CHAIN, THE_LOOKOUT, THE_WORKS, THE_MOUTH], story: STORY_05, scenes: SCENES_05, safe: { x: 21, z: 142, hx: 6, hz: 7 },
  hands: { gauge_drive: 'pull', gauge_return: 'point', stair_rungs: 'pull', stair_top: 'pull', board_out: 'pull', board_in: 'pull', flood_west: 'press', flood_gate: 'press', flood_mouth: 'press', shed_map: 'point', gauge_book: 'page', chain_call: 'press', gate_call: 'beckon', ice_wall: 'touch', core_boxes: 'touch', air_log: 'page', snow_hole: 'touch', firing_plan: 'page', cert_frame: 'point', added_charge: 'point', mouth_call: 'beckon', relay_set: 'press', refuge_dig: 'pull', office_fire: 'take' },
  views: {}, moments: [{ when: (s) => s.did('warn_opened'), flash: [27, 3, -112], sound: 'siren' }, { when: (s) => s.did('warn_opened'), sound: 'thud' }, { when: snow, sound: 'thud' }, { when: (s) => snow(s) && !s.decided('works'), sound: 'knock' }],
  passages: {
    gauge_drive: { to: at(-27, -122.5, W), event: 'gallery_walked' }, gauge_return: { to: at(27.4, 146.2, 0.4) }, stair_rungs: { to: at(-75, 50, 0), event: 'stair_climbed' }, stair_top: { to: at(-73.4, 60.8, Math.PI) }, board_out: { to: at(-6.4, -84.15, W) }, board_in: { to: at(-9.9, -84.4, 1.2) },
  },
  acts: { flood_west: off('flood_west'), flood_gate: off('flood_gate'), flood_mouth: off('flood_mouth') }, lit: LIT.map((l) => ({ x: l.x, z: l.z, r: l.r, on: burns(l.id) })),
  shown: { flood_west: burns('flood_west'), flood_gate: burns('flood_gate'), flood_mouth: burns('flood_mouth'), office_lamp: (s) => !snow(s), office_fire: snow, wire: (s) => !s.decided('warning') },
  parked: { slide: { x: 41.4, z: -106, here: snow } },
  cuts: { snow_down: at(56.4, -95.4, 0.98), crew_dug: at(44.6, -100.4, 1.2), cert_saved: at(52.6, -63, 0.7) },
  whereabouts: {
    squad: guard('squad'), fourth: guard('fourth'),
    officer: [{ when: done, at: within('core', -0.7, 0.5, 3, ['look', 'thoughtful']) }],
    pant: [{ when: (s) => !pantThere(s), at: null }, { when: done, at: within('core', 1.9, -0.1, 0.4, ['thoughtful', 'touchFace']) }, { when: always, at: within('shed', 0.4, -0.9, 3, ['thoughtful', 'touchFace']) }],
    sarita: [{ when: (s) => s.decided('pant') === 'arrested', at: null }, { when: done, at: within('core', -2.2, 1.6, 2.4) }, { when: (s) => stairOpen(s) && s.did('stair_climbed'), at: at(-64, -93.4, 0.9, ['look', 'thoughtful']) }, { when: (s) => stairOpen(s) && s.did('shed_left'), at: at(-71.6, 61.6, 2.4) }, { when: always, at: within('shed', 2.9, -1.8, 1.9) }],
    lepcha: [{ when: (s) => done(s) || s.decided('lepcha') !== 'freed', at: within('core', -1.9, -0.7, 0.8, ['rollHead', 'thoughtful']) }, { when: always, at: within('shed', -4.3, -2.2, 0.4, ['rollHead', 'thoughtful']) }],
    meher: [{ when: done, at: within('core', 0.6, -1.2, 1.2, ['thoughtful']) }, { when: snow, at: at(45.2, -103.6, 1.4, ['look', 'dust']) }, { when: (s) => s.did('wire_traced'), at: within('relay', 0.7, -1.3, 1.6, ['thoughtful']) }, { when: (s) => s.did('charge_seen'), at: at(31, -130.6, -0.9, ['dust', 'thoughtful']) }],
    arvind: [{ when: done, at: within('core', 2.6, 1, 1.9) }, { when: snow, at: at(37.6, -102.6, -0.9, ['dust', 'look']) }, { when: (s) => s.did('wire_traced'), at: within('relay', 1.9, 0.6, 1.2) }, { when: (s) => s.did('charge_seen'), at: at(24.6, -126, 0, ['look', 'look2']) }],
    suri: [{ when: done, at: within('mess', 1.6, 1.4, 1, ['thoughtful']) }, { when: snow, at: { ...at(46.6, -76, 0.6, ['thoughtful', 'touchFace']), seat: 0.46 } }],
    boy: [{ when: (s) => s.decided('wounded') !== 'treated' || s.did('boy_out') || snow(s), at: null }, { when: always, at: at(55.6, -43.6, 2.9, ['look', 'look2']) }], foreman: [{ when: (s) => !!s.decided('works'), at: at(37.4, -99.6, 0.4) }, { when: always, at: null }],
  },
  leave: (f) => (f.decided('works') === 'certificate' ? { evidence: { certificate: 'held' } } : {}),
  epilogue: (f) => [
    { opened: 'Devgarh is awake. The siren has cost the plug a crack, and the door behind it has jumped.', silent: 'The old concrete holds. Below it Devgarh is asleep, and does not know what time it is.', line: 'Devgarh is awake, because a signaller sat next to a telephone that was not supposed to work any more.' }[f.decided('warning') as string] ?? '',
    { crew: 'Eleven men of the night shift are drinking tea. What hung on the office wall is ash.', certificate: 'The certificate is in your map case. The men of the night shift were dug out by their friends, and two of them cannot feel their feet.' }[f.decided('works') as string] ?? '',
    f.decided('drawing') === 'shown' ? 'Ishwar Pant has drawn his line again, over real rock.' : f.decided('drawing') === 'withheld' ? 'Ishwar Pant still trusts the plan from his wall. Nobody has told him.' : '',
  ].filter(Boolean),
};
