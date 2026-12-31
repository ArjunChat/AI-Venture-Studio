import type { StoryRules } from '../../game/missions/MissionPackage';
import type { StoryDirector } from '../../game/story/StoryDirector';
import { OVERHEARD_03, REMARKS_03, SPEECH_03, TOPICS_03 } from '../dialogue/living03';
import { note } from '../dialogue/kit';

const aimed = (s: StoryDirector) => { if (!s.did('aimed_at_villager')) s.happen('aimed_at_villager', ['pant', 'sarita', 'joshi']); };
const UP = new Set(['spine', 'listening', 'bunks', 'orderly', 'sickroom', 'machines', 'gauges', 'cutting', 'ledge', 'coldfire']), OPEN = new Set(['cutting', 'ledge', 'coldfire']);
/** Seconds since something began, counted while the game runs. Two ticks a second. */
const clock = new WeakMap<StoryDirector, Map<string, number>>();
export function since(s: StoryDirector, what: string) { let m = clock.get(s); if (!m) clock.set(s, (m = new Map())); const n = (m.get(what) ?? 0) + 0.5; m.set(what, n); return n; }
/** The same, without counting on. */
export const passed = (s: object, what: string) => clock.get(s as StoryDirector)?.get(what) ?? 0;

/** Everything about the story that is only true in Mission 03. */
export const STORY_03: StoryRules = {
  topics: TOPICS_03, remarks: REMARKS_03, overheard: OVERHEARD_03, speech: SPEECH_03, flags: {},
  hints: {
    m3_enter: [{ when: (s) => s.has('shaft'), text: 'The steel hood on the ledge breathes warm air, and there are rungs inside it. The tube and the bolt are down at the door.' }, { when: (s) => s.has('pass_word'), text: 'A steel door, a tube to speak into, and a goat path that goes up to the right. If anybody asks, the pass is called Thandi Seedhi.' }],
    m3_pant: [{ when: (s) => s.has('relay_author'), text: 'The man who wrote the manual is in the gauge room, at the end of the passage. He has heard you since the front door.' }],
    m3_decide: [{ when: (s) => s.has('gallery_two'), text: 'He does not know what is in the mess accounts. The order says detain him. He is back at his gauges.' }],
    m3_carry: [{ when: (s) => s.decided('water') === 'door', text: 'West along the gauge gallery and up the ramp, before it fills. Or the rungs behind you, if you know about them.' }, { when: (s) => s.decided('water') === 'archive', text: 'The third box, the drawing in the chest, and up the ramp. Do not run in it.' }],
  },
  carried: [
    { when: (s) => s.decided('stanzin') === 'vouched', text: 'Your name stands under Stanzin Wangdus\'s name, on a page that Sector has. He is on his set tonight.' },
    { when: (s) => s.decided('stanzin') === 'relieved', text: 'Somebody from Sector answers the radio at the outpost now, with very good manners.' },
    { when: (s) => s.decided('pant') === 'working', text: 'Ishwar Pant goes on with his sums. Somebody is always beside him.' },
    { when: (s) => s.decided('pant') === 'held', text: 'Ishwar Pant is under guard until somebody has checked his drawings.' },
    { when: (s) => s.decided('pant') === 'arrested', text: 'Ishwar Pant is under arrest. He has asked that somebody read the sixth gauge every half hour.' },
    { when: (s) => s.decided('water') === 'door', text: 'Door Four is shut and holding. The stamped originals are pulp.' },
    { when: (s) => s.decided('water') === 'archive', text: 'You have the stamped originals and the true drawing. The lower level of the station is under water, and Door Four stands open in it.' },
    { when: (s) => s.has('shaft'), text: 'There is a second way out behind Door Four. You have had your hands on the rungs.' },
    { when: (s) => s.has('gallery_two'), text: 'A second gallery runs under the place where Pant wants to cut. He does not know.' },
    { when: (s) => s.has('initials'), text: 'The third warning reached your own task force. It is initialled, and it was not read.' },
    { when: (s) => s.has('old_line'), text: 'There is one line in this valley that Sector cannot hear, and Stanzin sits at the other end of it.' },
  ],
  found: {},
  open: (s, id) => (id === 'm3_shaft' || id === 'm3_measure' || id === 'm3_drawing' || id === 'm3_names' ? !s.decided('water') : undefined),
  inspected(s, id) { if (id === 'door_names' && !s.did('names_read')) s.happen('names_read', [s.officer, 'pant', 'sarita']); },
  notice(s, object, lines) {
    if (object === 'gallery_leaves' && s.has('lamp_lean')) return [...lines, note('The flame leans this way, and the leaves have come from over there. There is a hole in this mountain, and it is close.')];
    if (object === 'gallery_lamp' && s.has('cold_draught')) return [...lines, note('It leans towards the leaves. Air comes in on the far side of the wet chamber.')];
    if (object === 'listen_chart' && s.has('garuda_log')) return [...lines, note('The sentry at Garuda swore that he had called. Here it stands, to the minute, in the handwriting of the people he was calling about.')];
    if (object === 'file_two' && s.has('cement_up')) return [...lines, note('Cement and pipe, going up at night, for a plug that is certified and needs nothing. You have seen the waybills.')];
    return lines;
  },
  scripted: (s, npc) => (npc === 'officer' && (s.gathering || s.mission.current?.id === 'm3_call')) || ((npc === 'squad' || npc === 'fourth') && s.gathering) || (npc === 'joshi' && !s.did('joshi_heard')) || (npc === 'pant' && (!s.did('pant_heard') || s.mission.current?.id === 'm3_decide')) || (npc === 'sarita' && !s.did('sarita_heard')),
  expects: (s, npc, distance) => (npc === 'pant' ? distance < 14 && !s.did('second_shot') : npc === 'joshi' ? true : npc === 'officer' ? s.gathering || s.mission.current?.id === 'm3_call' : npc === 'sarita' && distance < 7),
  happened(s, e) {
    const known: Partial<Record<string, string[]>> = { vouched_stanzin: ['signaller', 'sanyal'], relieved_stanzin: ['signaller', 'sanyal'], station_invited: ['pant', 'sarita'], station_forced: ['pant', 'sarita', 'joshi'], station_unnoticed: ['pant', 'sarita'], pant_working: ['pant', 'sarita', 'joshi', 'sanyal'], pant_held: ['pant', 'sarita'], pant_arrested: ['pant', 'sarita', 'joshi', 'sanyal'], door_wound: ['pant', 'sarita', 'joshi', s.officer], archive_saved: ['pant', 'sarita', 'joshi', s.officer], coffins_told: ['sarita'], stanzin_thanked: s.decided('stanzin') === 'vouched' ? ['signaller'] : [], initials_owned: ['aditya', 'nandita', 'pant'], initials_hidden: ['aditya', 'nandita'] };
    const who = known[e]; if (who) s.happen(e, who as Parameters<StoryDirector['happen']>[1]);
    if (e === 'station_unnoticed' && !s.decided('station_entry')) s.apply({ decide: { station_entry: 'unnoticed' }, intel: 'shaft' }); if (e === 'shaft_climbed') s.learn(['shaft']);
    if (e === 'station_invited' || e === 'station_forced' || e === 'station_unnoticed') { if (!s.did('station_entered')) s.apply({ event: 'station_entered' }); }
    if (e === 'joshi_heard') s.world.status.set('joshi', 'hurt');
  },
  gunfire(s) { s.happen('gunfire', ['pant', 'sarita', 'joshi']); },
  unarmed: { pant: aimed, sarita: aimed, joshi: aimed },
  tick(s) {
    const m = s.mission, at = m.current?.id, here = s.here ?? '';
    if (s.has('wall_plan') && s.has('eleven_metres')) s.learn(['missing_metres']);
    if (s.has('missing_metres') || s.has('gallery_two')) m.finishOptional('m3_measure'); if (s.has('shaft')) m.finishOptional('m3_shaft'); if (s.has('gallery_two')) m.finishOptional('m3_drawing');
    if (s.has('first_warning') && s.has('second_warning') && s.has('initials') && !s.did('warnings_read')) s.happen('warnings_read', ['pant', s.officer]);
    // the list said 16:10
    if (s.decided('pant') && !s.did('second_shot') && !s.speaking && since(s, 'quiet') > 5) s.happen('second_shot', ['pant', 'sarita', 'joshi', s.officer]);
    if (at === 'm3_carry') {
      const carried = s.did('box_drawing') && s.did('box_ledger');
      if (s.decided('water') === 'archive' && !carried && (UP.has(here) || since(s, 'carry') > 90)) for (const b of ['box_drawing', 'box_ledger'] as const) if (!s.did(b)) s.happen(b); // whoever is with you does not leave them standing
      if (UP.has(here) && !s.speaking) { if (s.decided('water') === 'archive') s.learn(['gallery_two']); s.happen('water_settled', ['pant', 'sarita', 'joshi', s.officer]); }
    }
    if (at === 'm3_out' && OPEN.has(here)) s.happen('above_ground', [s.officer]);
  },
};
