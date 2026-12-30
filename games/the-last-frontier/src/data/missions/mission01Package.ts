import type { MissionPackage } from '../../game/missions/MissionPackage';
import { DIALOGUE } from '../dialogue/mission01';
import { SILENT_VALLEY } from '../levels/silentValley';
import { SCENES_01 } from '../scenes/mission01';
import { ROUTINES } from '../story/routines';
import { dressClues } from '../world/clues01';
import { INTERACTABLES } from '../world/interactables';
import { NPCS } from '../world/npcs';
import { MISSION_01 } from './mission01';
import { JUNCTION, RANGE, SAFE_ZONE } from './mission01Encounter';
import { STORY_01 } from './mission01Story';

export const SILENT_VALLEY_MISSION: MissionPackage = {
  def: MISSION_01, level: SILENT_VALLEY, cast: NPCS, routines: ROUTINES, objects: INTERACTABLES, dress: dressClues, script: DIALOGUE,
  squad: { after: 'speak_squad', bark: 'We walk with you from here. Say where, and say it once.' },
  encounters: [JUNCTION], range: RANGE, safe: SAFE_ZONE, armoury: 'weapon_rack', spares: [['rifle', 11.3, 0.5, 65.44], ['marksman', 11.95, 0.5, 65.44]], radio: 'relay_console', story: STORY_01, scenes: SCENES_01,
  hands: { briefing_table: 'point', command_laptop: 'press', relay_console: 'press', junction_generator: 'press', severed_cable: 'touch', fallen_pole: 'touch', junction_box: 'touch', recon_fire: 'touch', village_hearth: 'touch', village_well: 'touch', recon_pack: 'take', junction_crate: 'take', weapon_rack: 'take', op_log: 'page', gate_register: 'point', relay_sign: 'touch', generator_tag: 'touch', junction_ledger: 'page', binoculars: 'glasses' },
  /** Two things from the valley can be shown to somebody else. The officer heard the recording over the radio but only holds it once it was handed over. */
  leave: (f) => ({ evidence: {
    ...(f.has('calendar') ? { junction_list: f.said('told_calendar') ? 'given' : 'held' } : {}),
    ...(f.has('kestrel_message') ? { kestrel_recording: f.decided('recording') === 'officer' || f.decided('recording') === 'squad' ? 'given' : 'held' } : {}),
  } }),
  views: { binoculars: [[-20, 6, 30], [112, 30, -140]] },
};
