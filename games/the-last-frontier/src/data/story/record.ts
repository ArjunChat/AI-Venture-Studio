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
  camp_view: { mission: 'm02_ghost_signal', about: 'How Kestrel left their camp', answers: { willing: 'On their own feet, for a reason', taken: 'Under pressure', open: 'You left it open' } },
  sent: { mission: 'm02_ghost_signal', about: 'The recording in the relay hut', answers: { now: 'Sent to Sector at once', held: 'Kept until you could hand it over' } },
  searchers: { mission: 'm02_ghost_signal', about: 'The men in the ravine', answers: { unseen: 'Read their orders without being noticed', talked: 'Sent home by telephone', seen: 'Noticed, and settled without a fight', fought: 'Taken in a fight', passed: 'Left alone' } },
  yard: { mission: 'm02_ghost_signal', about: 'The men at the health post', answers: { unseen: 'They never knew you were inside', talked: 'You talked them into leaving', seen: 'They saw you, and nobody fired', fought: 'Taken in a fight', passed: 'Left alone' } },
  briefing: { mission: 'm02_ghost_signal', about: 'Your report to Lt Col Sanyal', answers: { open: 'Everything you know', guarded: 'Only what you were sure of' } },
  dar: { mission: 'm02_ghost_signal', about: 'Havildar Yusuf Dar', answers: { called: 'Reported over the radio', clinic: 'Taken down to the health post', sheltered: 'Hidden, with Gonbo\'s people' } },
  stanzin: { mission: 'm03_forgotten_station', about: 'Stanzin Wangdus and his set', answers: { vouched: 'You put your name under his', relieved: 'Relieved, as Sector asked' } },
  station_entry: { mission: 'm03_forgotten_station', about: 'The way into the station', answers: { invited: 'You gave the name of the pass', unnoticed: 'Down the ventilation shaft', forced: 'Through the door, with a crowbar' } },
  pant: { mission: 'm03_forgotten_station', about: 'Ishwar Pant', answers: { working: 'He goes on working, with you beside him', held: 'He stays in the station until his drawings are checked', arrested: 'Arrested, as ordered' } },
  water: { mission: 'm03_forgotten_station', about: 'When the water came', answers: { door: 'You wound Door Four shut', archive: 'You carried the archive out' } },
  order: { mission: 'm04_lines_of_trust', about: 'The order to take them home', answers: { obeyed: 'You carried it out', refused: 'You refused it', in_writing: 'You asked for it in writing, with the reasons' } },
  shelter: { mission: 'm04_lines_of_trust', about: 'Where the forty-one sleep', answers: { home: 'At home in Sonapani, under the lake', school: 'In the old school, beside the river', ridge: 'On the threshing floors, high and cold' } },
  truth: { mission: 'm04_lines_of_trust', about: 'What they were told', answers: { told: 'The truth about the lake and the letters', calmed: 'That it is a precaution, for a few days' } },
  depot: { mission: 'm04_lines_of_trust', about: 'The works yard', answers: { unseen: 'In and out, and nobody knew', talked: 'You talked them into going', seen: 'Noticed, and settled without a fight', fought: 'Taken in a fight', passed: 'Left alone' } },
  lepcha: { mission: 'm04_lines_of_trust', about: 'Captain Joseph Lepcha', answers: { freed: 'You opened the cold store', left: 'He is still in their hands' } },
  river_road: { mission: 'm04_lines_of_trust', about: 'The lorry in the cut', answers: { unseen: 'You took forty-one people round it in the dark', talked: 'The drivers moved it for you', seen: 'They saw you, and nobody fired', fought: 'Taken in a fight', passed: 'Left alone' } },
  guard: { mission: 'm04_lines_of_trust', about: 'Who stays with the forty-one', answers: { aditya: 'Captain Aditya Menon', rohan: 'Lieutenant Rohan Deshmukh', vikram: 'Subedar Vikram Rawat', nobody: 'Nobody could be spared' } },
};
/** Things that can be shown to somebody who does not believe you. */
export const EVIDENCE: Record<string, { title: string; text: string }> = {
  junction_list: { title: 'The list from the junction', text: 'Convoys, head counts and quiet times, typed on the machine that wrote the evacuation letters.' },
  kestrel_recording: { title: 'The message to Kestrel', text: 'The last thing Himshikhar sent, taken from the relay buffer.' },
  long_tape: { title: 'The whole tape', text: 'Kestrel\'s last transmission with the twelve seconds that Sector\'s copy does not have.' },
  camp_set: { title: 'Kestrel\'s field radio', text: 'Switched off by its owner, with the hour pencilled on the case.' },
  search_sheet: { title: 'The search sheet', text: 'An order to find two of your men, typed half an hour after one of them called for help.' },
  gauge_paper: { title: 'A strip from the drum', text: 'Seven months of a level that only rises, torn off between two readings.' },
  waybills: { title: 'Waybills from the works shed', text: 'Cement and pipe going up past Kuhasa at night, under a lorry company\'s stamp.' },
  letter_samples: { title: 'The typed samples', text: 'Four sheets from the orderly room, with the letter that drops below the line. The same machine wrote the evacuation orders.' },
  three_warnings: { title: 'The three warnings', text: 'Ishwar Pant\'s letters of 2024, 2025 and this spring, with the army\'s stamps on them. The third carries the initials of the task force.' },
  true_drawing: { title: 'Sheet 14, Gallery Two', text: 'The gallery that was never there, as it was driven in 2006. It runs under the moraine, below the line where Pant wants to cut.' },
  measurements: { title: 'Lt Bhandari\'s measurements', text: 'The lower gallery, taken with a tape. It is eleven metres longer than the plan on the wall.' },
  written_order: { title: 'The order, in writing', text: 'What Lt Col Sanyal was told to do with the people of Sonapani, with her name under it and the day on it.' },
  office_copy: { title: 'The distribution list', text: 'Who gets a copy of the army\'s movement orders. The fourth is the lorry contractor. It hung on a wall for fifteen years.' },
  lepcha_report: { title: 'Captain Lepcha\'s report', text: 'Eleven delivery notes of Saral Headworks, written on from the back.' },
};
export const EVIDENCE_WORDS: Record<CampaignSave['evidence'][string], string> = { held: 'You have it', copied: 'You have a copy', given: 'Handed over', lost: 'Lost' };
export const WHEREABOUTS_WORDS: Record<CampaignSave['people'][keyof CampaignSave['people']], string | null> = { with_us: null, elsewhere: 'Not with the squad', hurt: 'Hurt, and being looked after', held: 'Being held', lost: 'Lost' };
