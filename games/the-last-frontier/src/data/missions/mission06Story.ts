import type { StoryRules } from '../../game/missions/MissionPackage';
import type { LivingState, StoryDirector } from '../../game/story/StoryDirector';
import { floods, pantThere, wayOut, type Finale } from '../campaign/rules';
import { OVERHEARD_06, REMARKS_06, SPEECH_06, TOPICS_06 } from '../dialogue/living06';
import { note } from '../dialogue/kit';
import type { PersonId } from '../story/people';
import { FOUND_AT } from '../story/intel';
import { REST, TURNS, VALVES, windsHere } from './finale';
import { WORK } from './mission06';
import { passed, since } from './mission03Story';

const aimed = (s: StoryDirector) => { if (!s.did('aimed_at_villager')) s.happen('aimed_at_villager', ['pant', 'sarita', 'meher', 'arvind']); };
const made = (s: LivingState) => s.decided('finale') as Finale | undefined;
/** The bank has gone, and the lake comes down all at once. */
export const burst = (s: LivingState) => s.did('dam_gone') && !!made(s) && floods(s, made(s)!);
/** Seconds from the moment the bank goes: when the lights go out, part by part, and when it is over. */
export const FALL = { lights: [9, 15, 21], over: 28, slow: 14 } as const;
/** Which lights still burn far below. The upper town never goes dark. */
export const burns = (part: 0 | 1 | 2) => (s: LivingState) => !(s.did('lake_lost') || (burst(s) && passed(s, 'burst') > FALL.lights[part]));
/** The two who came along, without whoever stayed in the valley. */
const along = (s: StoryDirector) => [s.cast.squad, s.cast.fourth].filter((id) => id !== s.decided('guard'));
const EVERYBODY = (s: StoryDirector): PersonId[] => [s.officer, 'meher', 'arvind', 'lepcha', ...(pantThere(s) ? ['pant' as const] : []), ...(s.decided('pant') !== 'arrested' ? ['sarita' as const] : []), ...along(s).filter((id) => id !== s.cast.player)];

/** Everything about the story that is only true in Mission 06. */
export const STORY_06: StoryRules = {
  topics: TOPICS_06, remarks: REMARKS_06, overheard: OVERHEARD_06, speech: SPEECH_06, flags: {},
  hints: { m6_act: [
    { when: (s) => made(s) === 'release', text: 'Out to the cut, at the eastern end of the crest. Ishwar Pant is waiting beside his box.' },
    { when: (s) => made(s) === 'hold', text: 'Three valves, from left to right. Half a turn, then listen until it has stopped singing. Then the next one.' },
    { when: (s) => made(s) === 'leave' && !s.did('word_given'), text: 'The telephone hangs on the eastern wall of the valve chamber.' }, { when: (s) => made(s) === 'leave', text: 'Up to the crest, away from the water.' },
    { when: (s) => windsHere(s) && s.did('four_shut') && wayOut(s) === 'unknown', text: 'It is shut. The water has stopped rising. Somebody is on the other side of all this rock, with a hand on the pipe.' }, { when: (s) => windsHere(s) && s.did('four_shut'), text: 'It is shut. Up the shaft, in the east of the room.' },
    { when: windsHere, text: 'Down Gallery One, to the wheel beside Door Four. Fifty-two turns, thirteen at a time.' },
    { when: (s) => s.did('wait_valves'), text: 'Lt Bhandari has her hand on the pipe.' }, { when: (s) => made(s) === 'close', text: 'Go down to Door Four with them, as far as the wheel.' },
  ], m6_say: [{ when: (s) => s.did('facts_heard'), text: 'Everybody is standing around the valves. Every way can be talked through first, and taken back.' }] },
  carried: [
    { when: (s) => s.decided('lamp') === 'taken', text: 'You have Mohan Negi\'s lamp.' }, { when: (s) => s.decided('lamp') === 'left', text: 'The seven lamps still stand together.' },
    { when: (s) => s.did('coat_answered'), text: 'Dhanraj Negi knows that she is wearing the good coat.' },
    { when: (s) => s.did('lake_down'), text: 'Chhaya Tal is running out, by a hand\'s width in the hour.' }, { when: (s) => s.did('water_held'), text: 'The gauge clicks, and then for a long time it does not.' }, { when: (s) => s.did('lake_lost'), text: 'Chhaya Tal is gone, and so is the valley below it.' }, { when: (s) => s.did('four_shut'), text: 'Door Four is shut. It will not be opened again.' },
  ],
  found: FOUND_AT,
  open: (s, id) => (id === 'm6_goodbye' ? s.did('facts_heard') && !made(s) && along(s).length > 0 : id === 'm6_lamp' ? !s.did('four_shut') : id === 'm6_call' ? !made(s) || s.did('home_called') : undefined),
  notice(s, object, lines) {
    if (object === 'lake_gauge' && s.has('no_gap') && !s.has('which_way')) return [...lines, note('Everybody said: it is rising. You have just stood in front of a staff that says something else.')];
    if (object === 'gallery_two' && s.has('gallery_two')) return [...lines, note('It was on the drawing that was taken off the wall. It passes exactly below the place where a man has put in stakes.')];
    return lines;
  },
  scripted: (s, npc) => { const at = s.mission.current?.id, id = npc === 'squad' || npc === 'fourth' ? s.cast[npc] : null; return ['officer', 'meher', 'arvind', 'lepcha', 'pant', 'sarita'].includes(npc) || (!!id && s.decided('door_by') === id && (at === 'm6_act' || s.did('water_done')) && !(s.did('door_handed') && !s.did('four_shut'))); },
  expects: (s, npc, distance) => { const at = s.mission.current?.id; return npc === 'officer' ? at === 'm6_say' || at === 'm6_dawn' : npc === 'meher' ? at === 'm6_facts' || distance < 7 : distance < 7; },
  happened(s, e) {
    const all = EVERYBODY(s), known: Partial<Record<typeof e, Parameters<StoryDirector['happen']>[1]>> = {
      facts_heard: all, release_said: all, hold_said: all, close_said: all, leave_said: all, lamp_taken: ['sarita', s.officer], lamps_left: ['sarita', 'pant', s.officer], coat_answered: s.decided('pant') === 'arrested' ? ['elder'] : ['elder', 'sarita'], home_called: ['elder'], door_seen: [s.officer],
    };
    const who = known[e]; if (who) s.happen(e, who);
    if (e === 'lamp_taken' || e === 'lamps_left') s.mission.finishOptional('m6_lamp'); if (e === 'home_called') s.mission.finishOptional('m6_call');
    if (e === 'pant_pressed') s.happen('lake_released', all); if (e === 'pant_pressed' || e === 'lake_released') s.happen('dam_gone', []);
    if (e === 'door_handed') { if (wayOut(s) === 'unknown') s.happen('wait_valves', []); else { s.happen('four_shut', all); s.happen('came_out', []); } }
  },
  unarmed: { pant: aimed, sarita: aimed, meher: aimed, arvind: aimed, lepcha: aimed },
  marker(s, objective) {
    const wet = s.here === 'wet_side', down = { x: -45, z: -27 }, up = { x: -100, z: -36.2 }, f = made(s);
    if (objective === 'm6_door') return wet ? { x: -100, z: -24 } : undefined; if (objective === 'm6_facts' || objective === 'm6_say') return wet ? up : undefined;
    if (objective !== 'm6_act' || !f) return undefined; if (f === 'leave') return s.did('word_given') ? { x: 6, z: -14 } : wet ? up : WORK.phone; if (f !== 'close') return wet ? up : WORK[f];
    if (s.did('came_out')) return WORK.hood; if (s.did('wait_valves')) return WORK.leave; return !wet ? down : s.did('four_shut') && wayOut(s) !== 'unknown' ? WORK.shaft : WORK.close;
  },
  tick(s) {
    const m = s.mission, f = made(s), all = EVERYBODY(s), done = (...e: ('lake_down' | 'lake_lost' | 'water_held' | 'four_lost' | 'water_done')[]) => { for (const x of e) if (!s.did(x)) s.happen(x, all); };
    if (m.optionalState('m6_goodbye') === 'open' && along(s).every((id) => s.world.topics.has(`t6_bye_${id}`))) m.finishOptional('m6_goodbye');
    if (!f || s.did('water_done')) return;
    if (f === 'leave' && s.did('word_given') && !s.did('dam_gone') && ['moraine', 'the_cut', 'staff'].includes(s.here ?? '') && since(s, 'leave') > 4) s.happen('dam_gone', []);
    if (s.did('dam_gone')) { if (burst(s)) { if (since(s, 'burst') > FALL.over) done('lake_lost', 'water_done'); } else if (since(s, 'fall') > FALL.slow) done('lake_down', 'water_done'); }
    const step = [...(f === 'hold' ? VALVES : f === 'close' ? TURNS : [])].reverse().find((e) => s.did(e)); if (step) since(s, step);
    if (step === 'valve_3' && passed(s, step) > REST) done('water_held', 'water_done');
    if (step === 'door_52' && !s.did('four_shut') && passed(s, step) > 1.5) s.happen('four_shut', all);
    if (s.did('shaft_out')) done('water_done');
    if (s.did('door_knock') && since(s, 'knock') > 9) { done('four_lost', 'water_done'); s.happen('dawn_seen', []); }
    if (s.did('came_out') && since(s, 'await') > 3) done('water_done');
    if (s.did('wait_valves')) { const t = since(s, 'await'); if (t > 7 && !s.did('four_shut')) s.happen('four_shut', all); if (t > 12) done('four_lost', 'water_done'); }
  },
};
