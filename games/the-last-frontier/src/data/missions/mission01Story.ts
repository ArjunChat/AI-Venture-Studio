import type { StoryRules } from '../../game/missions/MissionPackage';
import type { DialogueLine } from '../dialogue/mission01';
import { TOPICS } from '../dialogue/living';
import { BOARD, CARRIED, HINTS } from '../story/briefing';
import { FOUND_AT, type IntelId } from '../story/intel';
import { OVERHEARD } from '../story/overheard';
import { REMARKS } from '../story/remarks';

const note = (text: string, intel?: IntelId): DialogueLine => ({ speaker: 'Observation', text, ...(intel ? { effect: { intel } } : {}) });

/** Everything about the story that is only true in Mission 01. */
export const STORY_01: StoryRules = {
  topics: TOPICS, remarks: REMARKS, overheard: OVERHEARD, hints: HINTS, carried: CARRIED, found: FOUND_AT,
  flags: {
    asked_evacuation: ['asked_evacuation', 'first_question', 'evacuation'], asked_kestrel: ['asked_kestrel', 'first_question', 'kestrel'], asked_civilians: ['asked_civilians', 'first_question', 'civilians'], approach_quiet: ['chose_quiet', 'approach', 'quiet'], approach_quick: ['chose_quick', 'approach', 'quick'],
  },
  open: (s, id) => (id === 'word' ? s.did('promised_elder') : id === 'word_home' ? s.did('promised_elder') && s.has('head_counts') : id === 'report' ? s.unreported().length >= 2 : id === 'recording' ? s.mission.finished : undefined),
  inspected(s, id) {
    if (id === 'recon_pack' || id === 'recon_fire') s.happen('kestrel_trace'); if (id === 'junction_ledger') s.happen('list_read', s.companions.map((m) => m.who));
    if (s.has('spliced_line') && s.has('under_forest') && !s.companions.length) s.learn(['one_line']);
  },
  notice(s, object, lines) {
    if (object === 'junction_ledger' && s.did('heard_elder')) return [...lines, note('Under it lies an older page. Sonapani, two lorries, forty-one persons. Received at the old school, Devgarh. Forty-one ticks, in the same careful hand.', 'head_counts')];
    if (object === 'briefing_table' && s.mission.current?.id !== 'visit_briefing') { const pins = BOARD.filter(([i]) => s.world.topics.has(`told_${i}`)); return pins.length ? [...lines.slice(0, -1), ...pins.slice(-4).map(([, text]) => note(text))] : lines; }
    return lines;
  },
  scripted: (s, npc) => (npc === 'elder' && !s.world.talks.get(npc)) || (npc === 'sentry' && s.mission.current?.id === 'enter_fob') || (s.gathering && (npc === 'officer' || npc === 'squad' || npc === 'fourth')),
  expects(s, npc, distance) {
    if (npc === 'elder') return distance < 55 && !s.world.talks.get('elder'); if (npc !== 'officer') return false;
    return s.gathering || (distance < 60 && (s.mission.optionalState('report') === 'open' || s.mission.optionalState('recording') === 'open'));
  },
  happened(s, e) { const w = s.world; if (e === 'heard_elder' && w.place('sonapani') === 'hidden') w.places.set('sonapani', 'found'); if (e === 'word_kept' || e === 'made_peace') w.places.set('sonapani', 'reassured'); },
  gunfire(s) { s.happen('gunfire', ['sentry', 'signaller', 'elder', s.officer]); if (s.world.place('sonapani') !== 'reassured') s.world.places.set('sonapani', 'frightened'); s.world.status.set('elder', 'sheltering'); },
  unarmed: { elder(s) { if (s.did('aimed_at_elder')) return; s.happen('aimed_at_elder', ['elder']); if (s.world.place('sonapani') !== 'reassured') s.world.places.set('sonapani', 'frightened'); } },
  tick(s) {
    const { mission: m, world: w } = s;
    if (m.finished && !s.did('relay_reached')) { w.places.set('relay', 'reached'); w.outcomes.set(m.def.id, 'completed'); s.learn(['kestrel_message']); s.happen('relay_reached', ['sentry', 'signaller', s.officer]); }
    if (s.has('head_counts') && s.did('promised_elder')) m.finishOptional('word'); if (s.did('word_kept')) m.finishOptional('word_home'); if (s.decided('recording')) m.finishOptional('recording'); if (s.did('shared_find') && !s.unreported().length) m.finishOptional('report');
  },
};
