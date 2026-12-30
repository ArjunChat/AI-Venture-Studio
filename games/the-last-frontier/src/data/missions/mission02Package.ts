import type { MissionPackage } from '../../game/missions/MissionPackage';
import { DIALOGUE_02 } from '../dialogue/mission02';
import { KUHASA } from '../levels/kuhasa';
import { SCENES_02 } from '../scenes/mission02';
import { ROUTINES_02 } from '../story/routines02';
import { CAST_02, dressKuhasa, OBJECTS_02 } from '../world/kuhasaScene';
import { MISSION_02 } from './mission02';
import { HEALTH_POST, RAVINE } from './mission02Encounters';
import { STORY_02 } from './mission02Story';

/** The headwall, as far north as the eye reaches. */
const HEADWALL = [44, 64, -300] as const;

export const GHOST_SIGNAL: MissionPackage = {
  def: MISSION_02, level: KUHASA, cast: CAST_02, routines: ROUTINES_02, objects: OBJECTS_02, dress: dressKuhasa, script: DIALOGUE_02,
  squad: { after: 'm2_brief', bark: 'We are with you. Quiet feet, please. The meadow carries sound.' },
  encounters: [RAVINE, HEALTH_POST], radio: 'clinic_radio', story: STORY_02, scenes: SCENES_02,
  hands: {
    road_board: 'point', trail_cairn: 'touch', trail_stone: 'touch', trail_prints: 'touch', camp_beds: 'touch', camp_fire: 'touch', camp_tent: 'pull', camp_batteries: 'touch', camp_aerial: 'touch', camp_rations: 'take', camp_radio: 'take',
    relay_rack: 'point', relay_log: 'page', relay_recorder: 'press', relay_phone: 'pull', relay_cable: 'touch', relay_mast: 'touch', gauge_w: 'point', gauge_b: 'point', gauge_e: 'point', bridge_bell: 'pull', halt_sheet: 'page', yard_wall: 'beckon', clinic_generator: 'press', clinic_radio: 'press', clinic_book: 'page', shed_waybill: 'page', shed_crates: 'touch', hide_glasses: 'glasses',
  },
  views: { hide_glasses: [HEADWALL] }, moments: [{ when: (s) => s.did('first_shot'), flash: HEADWALL }, { when: (s) => s.has('morning_shot'), sound: 'thud' }],
  leave: (f) => ({ evidence: {
    ...(f.did('tape_heard') && f.decided('sent') ? { long_tape: f.decided('sent') === 'now' ? 'copied' as const : 'held' as const } : {}), ...(f.has('set_off') ? { camp_set: 'held' as const } : {}), ...(f.has('search_sheet') ? { search_sheet: f.decided('briefing') === 'open' ? 'copied' as const : 'held' as const } : {}),
    ...(f.has('level_drum') ? { gauge_paper: 'held' as const } : {}), ...(f.has('cement_up') ? { waybills: 'held' as const } : {}),
  } }),
  epilogue: (f) => [
    { open: 'You told Lt Col Sanyal everything. She told you about the one line in the book, and that she should have asked twice.', guarded: 'You told Lt Col Sanyal half. She noticed which half.' }[f.decided('briefing') as string] ?? '',
    { called: 'You reported Havildar Dar over the ordinary channel. The morning shot came nine minutes early.', clinic: 'Havildar Dar is at the health post. Pema Lhamo has written him into the book as a goat.', sheltered: 'Nobody outside Kuhasa knows that Havildar Dar is alive.' }[f.decided('dar') as string] ?? '',
  ].filter(Boolean),
};
