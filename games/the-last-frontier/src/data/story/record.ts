import type { CampaignSave } from '../../game/campaign/CampaignState';
import type { DecisionId } from '../../game/story/WorldState';

/** What was decided, in plain words, and in which mission it can be decided. */
export const DECIDED: Record<DecisionId, { mission: string; about: string; answers: Record<string, string> }> = {
  first_question: { mission: 'm01_silent_valley', about: 'Your first question at the outpost', answers: { evacuation: 'Who ordered the evacuation', kestrel: 'What happened to Kestrel', civilians: 'Where the people of Sonapani are' } },
  approach: { mission: 'm01_silent_valley', about: 'How the squad moves', answers: { quiet: 'Quietly, and slower', quick: 'Quickly, on the road' } },
  elder: { mission: 'm01_silent_valley', about: 'Dhanraj Negi in Sonapani', answers: { promised: 'You promised to find his neighbours', pressed: 'You pressed him to come to the outpost', warned: 'You told him to stay out of sight' } },
  witness: { mission: 'm01_silent_valley', about: 'The witness', answers: { left: 'He stays in his house', fetched: 'Somebody fetches him after dark' } },
  relay_plan: { mission: 'm01_silent_valley', about: 'The way to the relay', answers: { caution: 'The junction first', action: 'Straight there' } },
  junction: { mission: 'm01_silent_valley', about: 'The cable junction', answers: { unseen: 'Read the list without being noticed', seen: 'Noticed, and settled without a fight', fought: 'Taken in a fight', passed: 'Left alone' } },
  wounded: { mission: 'm01_silent_valley', about: 'The wounded men', answers: { treated: 'Treated before you moved on', left: 'Left for the column' } },
  report: { mission: 'm01_silent_valley', about: 'Your report', answers: { shared: 'Everything, from the beginning', withheld: 'Only that it is worse than you thought' } },
  recording: { mission: 'm01_silent_valley', about: 'The recording', answers: { officer: 'You told the officer', squad: 'You told the officer that the squad heard it too', nobody: 'You said there was nothing on it' } },
};
/** Things that can be shown to somebody who does not believe you. */
export const EVIDENCE: Record<string, { title: string; text: string }> = {
  junction_list: { title: 'The list from the junction', text: 'Convoys, head counts and quiet times, typed on the machine that wrote the evacuation letters.' },
  kestrel_recording: { title: 'The message to Kestrel', text: 'The last thing Himshikhar sent, taken from the relay buffer.' },
};
export const EVIDENCE_WORDS: Record<CampaignSave['evidence'][string], string> = { held: 'You have it', copied: 'You have a copy', given: 'Handed over', lost: 'Lost' };
export const WHEREABOUTS_WORDS: Record<CampaignSave['people'][keyof CampaignSave['people']], string | null> = { with_us: null, elsewhere: 'Not with the squad', hurt: 'Hurt, and being looked after', held: 'Being held', lost: 'Lost' };
