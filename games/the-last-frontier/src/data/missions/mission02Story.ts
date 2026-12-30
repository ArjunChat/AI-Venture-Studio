import type { StoryRules } from '../../game/missions/MissionPackage';
import type { StoryDirector } from '../../game/story/StoryDirector';
import type { DialogueLine } from '../dialogue/mission01';
import { OVERHEARD_02, REMARKS_02, SPEECH_02, TOPICS_02 } from '../dialogue/living02';
import type { IntelId } from '../story/intel';

const note = (text: string, intel?: IntelId): DialogueLine => ({ speaker: 'Observation', text, ...(intel ? { effect: { intel } } : {}) });
/** Holding a weapon on somebody who has none is seen by everybody in Kuhasa. */
const aimed = (s: StoryDirector) => { if (!s.did('aimed_at_villager')) s.happen('aimed_at_villager', ['pema', 'gonbo', 'karan', 'dar']); };
const EARLY = ['m2_trail', 'm2_signs', 'm2_camp', 'm2_search', 'm2_set', 'm2_judge', 'm2_relay', 'm2_source', 'm2_tape'];

/** Everything about the story that is only true in Mission 02. */
export const STORY_02: StoryRules = {
  topics: TOPICS_02, remarks: REMARKS_02, overheard: OVERHEARD_02, speech: SPEECH_02, flags: {},
  hints: {
    m2_judge: [{ when: (s) => s.has('own_batteries') && s.has('aerial_down'), text: 'Batteries dried, aerial coiled, cups washed. Talk to either companion, and say what you make of it.' }],
    m2_relay: [{ when: (s) => s.decided('camp_view') === 'taken', text: 'If they were taken, it was from here. East along the bank stands a mast that is not on the signals plan.' }, { when: (s) => s.decided('camp_view') === 'willing', text: 'They went to look at something. East along the bank stands a mast that is not on the signals plan.' }],
    m2_settlement: [{ when: (s) => s.decided('sent') === 'now', text: 'The recording is out, and anybody may have heard it. Cross at the eastern ford and go up to the stone houses, quickly.' }],
    m2_report: [{ when: (s) => s.has('search_sheet') && s.has('received'), text: 'He called at 05:40 and the search order was typed at 06:10. The radio is on the desk in the front room. Decide what you say.' }],
    m2_hide: [{ when: (s) => s.has('day_book'), text: 'Man, 50, right arm. He watches the health post from the shepherds\' wall, west of the houses. Go up slowly.' }],
    m2_dawn: [{ when: (s) => s.decided('dar') === 'called', text: 'The binoculars stand on the wall of the lookout. He keeps looking at his watch, and then at the headwall.' }],
  },
  carried: [
    { when: (s) => s.has('received'), text: 'Naik Thapa told Sector that Kestrel was alive. Somebody wrote down one word and sent for him.' },
    { when: (s) => s.decided('briefing') === 'open', text: 'Lt Col Sanyal knows everything you knew this morning. In return you know that there was one report, and that it was hidden from her as well.' },
    { when: (s) => s.decided('briefing') === 'guarded', text: 'Lt Col Sanyal knows that you are holding something back. She has not told you what she has.' },
    { when: (s) => s.decided('dar') === 'called', text: 'Sector has been told about Havildar Dar. A lorry is on its way to him.' },
    { when: (s) => s.decided('dar') === 'clinic', text: 'Havildar Dar is at the health post, two beds from the other man on the same list.' },
    { when: (s) => s.decided('dar') === 'sheltered', text: 'Havildar Dar is behind Gonbo\'s sheep. Six people know it, and none of them has said it on a radio.' },
    { when: (s) => s.has('other_water'), text: 'Somewhere there is water that has been rising for seven months.' },
    { when: (s) => s.has('cement_up'), text: 'A lorry company with a stamp takes cement up to where there is nothing to build.' },
    { when: (s) => s.has('sheet_time'), text: 'Half an hour lies between a call for help and the order to silence it. That was one desk, at Sector.' },
  ],
  found: { camp_beds: [], relay_mast: [] },
  open: (s, id) => (id === 'yard' ? !s.decided('briefing') : undefined),
  inspected(s, id) {
    if (id === 'halt_sheet') s.learn(['search_sheet']); // a companion can read it for you
  },
  notice(s, object, lines) {
    if (object === 'trail_cairn' && s.has('five_left')) return [...lines, note('In the forest you counted five sets of prints leaving the fire, and took the fifth for a stranger. This five is older than that one.')];
    if (object === 'camp_radio' && s.has('borrowed_radio') && s.mission.current?.id === 'm2_set') return [...lines, note('This is a good set, well kept. Whoever it was you heard on the Himshikhar net, it was not this one.')];
    if (object === 'relay_rack' && s.has('calendar')) return [...lines, note('The quiet times from the junction list are written on the wall beside it in pencil. Different hand, same two hours.')];
    return lines;
  },
  scripted: (s, npc) => (s.gathering && (npc === 'officer' || npc === 'squad' || npc === 'fourth')) || (npc === 'karan' && !s.did('karan_heard')) || (npc === 'dar' && !s.decided('dar')) || (npc === 'pema' && !s.did('karan_heard') && !s.world.talks.get('pema')) || (npc === 'gonbo' && !s.did('gonbo_heard')),
  expects(s, npc, distance) {
    if (npc === 'karan') return true; if (npc === 'dar') return !s.decided('dar'); if (npc === 'officer') return s.gathering;
    if (npc === 'pema') return distance < 12 && s.mission.current?.id === 'm2_survivor'; return false;
  },
  happened(s, e) {
    if (e === 'told_sanyal' || e === 'guarded_sanyal') s.happen(e, ['sanyal', s.officer]);
    if (e === 'dar_called' || e === 'dar_clinic' || e === 'dar_sheltered') { s.happen(e, e === 'dar_called' ? ['dar', 'gonbo', 'sanyal', s.officer] : ['dar', 'gonbo', 'pema']); s.world.status.set('dar', e === 'dar_sheltered' ? 'sheltering' : 'hurt'); }
    if (e === 'sent_now' || e === 'sent_held') s.happen(e, [s.officer]);
  },
  gunfire(s) { s.happen('gunfire', ['pema', 'gonbo', 'karan', 'dar']); },
  unarmed: { karan: aimed, pema: aimed, gonbo: aimed, dar: aimed },
  tick(s) {
    const { mission: m } = s, at = m.current?.id;
    if (s.has('search_sheet') && s.has('received')) s.learn(['sheet_time']); if (s.has('level_drum') && s.has('low_stream')) s.learn(['other_water']); if (s.has('other_water')) m.finishOptional('m2_water');
    // once somebody from the task force stands in the house, Pema Lhamo deals with the men on her step in her own way
    if (s.here === 'clinic' && !s.contact && !EARLY.includes(at ?? '') && m.optionalState('yard') === 'open') s.sendAway('yard');
    if (s.did('karan_heard')) s.world.status.set('karan', 'hurt');
  },
};
