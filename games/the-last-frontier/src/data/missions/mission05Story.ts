import type { StoryRules } from '../../game/missions/MissionPackage';
import type { StoryDirector } from '../../game/story/StoryDirector';
import type { StoryEventId } from '../story/people';
import { canShow, galleryOpen, stairOpen } from '../campaign/rules';
import { note } from '../dialogue/kit';
import { OVERHEARD_05, REMARKS_05, SPEECH_05, TOPICS_05 } from '../dialogue/living05';
import { FOUND_AT } from '../story/intel';
import { since } from './mission03Story';

const UP = new Set(['works', 'core_shed', 'relay_hut', 'office_five', 'gallery_one']);
const aimed = (s: StoryDirector) => { if (!s.did('aimed_at_villager')) s.happen('aimed_at_villager', ['arvind', 'meher']); };
/** Seconds Lt Bhandari needs at the load: with somebody at the door, and without. */
export const TRACE = { held: 70, alone: 14 } as const;
/** Nobody comes to the tunnel if nobody at the works has been given a reason to. */
export const quietMouth = (s: Pick<StoryDirector, 'decided'>) => s.decided('camp') === 'talked';

/** Everything about the story that is only true in Mission 05. */
export const STORY_05: StoryRules = {
  topics: TOPICS_05, remarks: REMARKS_05, overheard: OVERHEARD_05, speech: SPEECH_05, flags: {},
  hints: {
    m5_up: [
      { when: (s) => galleryOpen(s) && stairOpen(s), text: 'Three ways. The lorry at the shed goes back to Dhruva, and from there one can walk through the hill. The path in the west goes to the Cold Stair, where Sarita Negi waits. The road goes to the chain.' },
      { when: (s) => galleryOpen(s), text: 'Two ways. The lorry at the shed goes back to Dhruva, and from there one can walk through the hill and come out behind the camp. The road goes to the chain. The pipes in the east lead round it.' },
      { when: (s) => stairOpen(s), text: 'Two ways. The path in the west crosses the ravine on old avalanche snow and goes to the Cold Stair, where Sarita Negi waits. The road goes to the chain. The pipes in the east lead round it.' },
    ],
    m5_mouth: [{ when: (s) => quietMouth(s), text: 'It is quiet outside. Stay with her until she has followed the wire.' }, { when: (s) => s.has('firing_plan'), text: 'Keep everybody out of the tunnel until she has followed the wire. You have read the firing plan. Call it out to them.' }],
    m5_relay: [{ when: (s) => s.decided('stanzin') === 'vouched' && s.decided('junction') !== 'passed', text: 'The wire ends at the set in the relay hut, east of the spoil heaps. One switch, and two things hang on it. There may be a third thing in that hut.' }],
  },
  carried: [
    { when: (s) => s.decided('drawing') === 'shown', text: 'Ishwar Pant has seen the true drawing. He has moved his cut to the north.' }, { when: (s) => s.decided('drawing') === 'withheld', text: 'Ishwar Pant still believes in the plan on his wall. The drawing is in your map case.' },
    { when: (s) => s.has('shaft_late') || s.has('shaft'), text: 'There is a way out behind Door Four, and you know where it ends.' },
    { when: (s) => s.did('boy_out'), text: 'The young guard has gone down. He wants to work in a hotel.' }, { when: (s) => s.has('firing_plan') && !s.decided('mouth'), text: 'The load goes off at four, not at six. The night shift does not know.' },
    { when: (s) => s.decided('warning') === 'opened', text: 'Devgarh has been warned. The plug is cracked.' }, { when: (s) => s.decided('warning') === 'silent', text: 'The load is safe. Devgarh is asleep.' }, { when: (s) => s.decided('warning') === 'line', text: 'Stanzin is waking up Devgarh. The load is safe.' },
    { when: (s) => s.decided('works') === 'crew', text: 'Eleven men are out of the snow. The certificate is ash.' }, { when: (s) => s.decided('works') === 'certificate', text: 'You have the certificate, and the photograph that goes with it. The night shift was dug out without you.' },
    { when: (s) => s.did('suri_done'), text: 'You have the key to the gate at the end of Gallery One.' },
  ],
  found: FOUND_AT,
  open: (s, id) => (id === 'm5_drawing' ? canShow(s) : id === 'chain' ? !s.did('works_reached') : id === 'lookout' ? stairOpen(s) && !s.did('works_reached') : id === 'm5_boy' ? s.decided('wounded') === 'treated' && !s.did('snow_down') : id === 'm5_shaft' ? !s.has('shaft') : id === 'mouth' ? !quietMouth(s) : undefined),
  inspected(s, id) {
    const dark: Partial<Record<string, StoryEventId>> = { flood_west: 'west_dark', flood_gate: 'gate_dark', flood_mouth: 'mouth_dark' }, e = dark[id]; if (e && !s.did(e)) s.happen(e, []);
  },
  notice(s, object, lines) {
    if (object === 'gauge_book' && s.has('seven_names')) return [...lines, note('On the first page, before any number, stand seven names. He has copied them out as if they had been the crew of this post.')];
    if (object === 'cert_frame' && s.has('paid_friday')) return [...lines, note('"My father signed that certificate," Suri said. "He was the most careful man I have ever known."')];
    if (object === 'added_charge' && s.has('added_load')) return [lines[0], note('Two loads in the delivery book, and only one signature for the second. Here it is.'), ...lines.slice(1)];
    return lines;
  },
  scripted: (s, npc) => { const at = s.mission.current?.id; return npc === 'officer' || ((npc === 'squad' || npc === 'fourth') && s.gathering) || npc === 'pant' || (npc === 'sarita' && !(s.did('coat_told') && s.did('snow_down') && !s.world.topics.has('t5_coat'))) || ['meher', 'arvind', 'lepcha', 'suri'].includes(npc) || at === 'm5_shed'; },
  expects: (s, npc, distance) => { const at = s.mission.current?.id; return npc === 'officer' ? s.gathering || at === 'm5_gauge' : npc === 'meher' || npc === 'arvind' ? at === 'm5_find' || at === 'm5_gauge' || distance < 6 : npc === 'suri' ? at === 'm5_suri' || distance < 7 : npc === 'boy' ? distance < 14 : ['pant', 'sarita', 'lepcha', 'foreman'].includes(npc) && distance < 7; },
  happened(s, e) {
    const o = s.officer, station = ['pant', 'sarita'] as const, known: Partial<Record<StoryEventId, Parameters<StoryDirector['happen']>[1]>> = {
      drawing_shown: [...station, 'lepcha', 'meher', 'aditya', 'nandita', 'rohan', 'vikram'], drawing_kept: [o], stair_climbed: ['sarita'], boy_out: ['arvind', o], shift_told: ['arvind', 'meher', o],
      warn_opened: [...station, 'meher', 'arvind', 'suri', 'lepcha', 'signaller', o], warn_silent: [...station, 'meher', 'arvind', 'lepcha', o], warn_line: [...station, 'meher', 'arvind', 'lepcha', 'signaller', o], crew_dug: [...station, 'meher', 'arvind', 'suri', 'lepcha', o], cert_saved: [...station, 'meher', 'arvind', 'suri', 'lepcha', o], suri_done: ['suri', 'meher', o],
    };
    const who = known[e]; if (who) s.happen(e, who);
    if (e === 'drawing_shown' || e === 'drawing_kept') s.mission.finishOptional('m5_drawing');
    if (e === 'boy_out') { s.mission.finishOptional('m5_boy'); s.dismiss('camp', ['camp_gate', 'camp_second']); }
    if ((e === 'warn_opened' || e === 'warn_silent' || e === 'warn_line') && s.mission.optionalState('mouth') === 'open') s.sendAway('mouth');
  },
  gunfire(s) { s.happen('gunfire', ['meher', 'arvind', s.officer]); },
  unarmed: { cook: aimed, miner: aimed, sleeper: aimed, boy: aimed, suri: aimed, foreman: aimed },
  tick(s) {
    const m = s.mission, at = m.current?.id, here = s.here ?? '';
    if (here === 'crest' && !s.has('lake_seen')) s.learn(['lake_seen']);
    if (!s.did('works_reached') && s.did('shed_left') && UP.has(here)) {
      const way = s.did('gallery_walked') ? 'gallery' : s.did('stair_climbed') ? 'stair' : 'road'; s.world.decisions.set('way_up', way); s.happen(`way_${way}`, [s.officer]);
      const by = { gallery: null, stair: 'lookout', road: 'chain' }[way]; if (by && !s.contact) s.sendAway(by); s.happen('works_reached', []); for (const e of ['chain', 'lookout']) s.dismiss(e); // whoever is behind you stays there
    }
    if (s.has('air_book') && s.has('warm_hole') && !s.has('shaft') && !s.has('shaft_late')) { s.learn(['shaft_late']); s.happen('hood_found', ['meher']); } if (s.has('shaft_late')) m.finishOptional('m5_shaft');
    if (s.did('charge_seen')) { if (m.optionalState('camp') === 'open' && !s.contact) s.sendAway('camp'); } // the load is on the plan for four: everybody is wanted at the tunnel
    if (at === 'm5_mouth' && !s.did('wire_traced')) {
      const t = since(s, 'trace'), done = ['talked', 'fought'].includes(s.decided('mouth') ?? '');
      if (quietMouth(s) || done ? since(s, 'alone') > TRACE.alone : t > TRACE.held) { s.happen('wire_traced', ['meher', 'arvind']); if (m.optionalState('mouth') === 'open') s.sendAway('mouth'); }
    }
    if (s.decided('warning') && !s.did('snow_down') && !s.contact && since(s, 'snow') > 3) { s.happen('snow_down', ['meher', 'arvind', 'suri', s.officer]); for (const e of ['mouth', 'camp']) s.dismiss(e); }
    if (at === 'm5_gauge' && canShow(s) && !s.decided('drawing')) s.apply({ event: 'drawing_kept', decide: { drawing: 'withheld' } }); // nobody has told him: that is an answer, too
  },
};
