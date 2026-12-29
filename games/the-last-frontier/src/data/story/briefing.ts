import type { LivingState } from '../../game/story/StoryDirector';
import type { IntelId } from './intel';

/** Advice under the objective. The first entry that fits wins; without one the mission's own hint is used. */
export const HINTS: Record<string, { when(s: LivingState): boolean; text: string }[]> = {
  explore: [
    { when: (s) => s.decided('first_question') === 'civilians', text: 'Somebody lights a hearth in Sonapani, north-west of the gate. Survey any two: the settlement, the Deodar Forest, Observation Post Garuda.' },
    { when: (s) => s.decided('first_question') === 'kestrel', text: 'Kestrel was last heard from the Deodar Forest, west of the settlement. Survey any two: Sonapani, the forest, Observation Post Garuda.' },
    { when: (s) => s.decided('first_question') === 'evacuation', text: 'Sonapani was emptied on a forged letter. Survey any two: the settlement, the Deodar Forest, Observation Post Garuda.' },
  ],
  locate_comms: [
    { when: (s) => s.decided('relay_plan') === 'caution' && !s.decided('junction'), text: 'You agreed to look at the uncharted junction first, south of the relay road. The relay station is at the far north-eastern end.' },
    { when: (s) => s.decided('junction') === 'fought', text: 'Whoever pays the men at the junction may have been warned. Follow the power line north-east to the relay station.' },
    { when: (s) => s.has('calendar'), text: 'The list shows two quiet times at the relay tomorrow. Get there tonight. Follow the power line north-east.' },
  ],
  complete: [{ when: (s) => s.has('garuda_log') && s.has('relay_log'), text: 'Lights at 02:10, silence at 02:14. The console should show who needed only four minutes.' }],
};
/** What the terrain board shows on later visits. Everything found is pinned to it. */
export const BOARD: [IntelId, string][] = [
  ['clean_boots', 'Somebody has added a slip of paper at Sonapani: "Our uniform. Clean boots."'], ['one_lamp', 'A brass pin stands in the deodars above the settlement, with a question mark drawn beside it.'],
  ['five_left', 'Four white threads go into the forest. Five come out.'], ['spliced_line', 'A pencil line leaves the relay trunk south of the road. It is on no printed sheet.'], ['calendar', 'Next to the junction, two times are written for tomorrow. Nobody has written what they are for.'], ['headwall', 'Three short strokes are pencilled on the northern headwall, where nobody can live.'],
];
/** What is carried out of the mission. Shown at the end; Stage 5 starts from the same facts. */
export const CARRIED: { when(s: LivingState): boolean; text: string }[] = [
  { when: (s) => s.did('word_kept'), text: 'Dhanraj Negi knows where his neighbours are. He will open his door to you again.' },
  { when: (s) => s.did('promised_elder') && !s.did('word_kept') && s.has('head_counts'), text: 'You know where the people of Sonapani were taken. Dhanraj Negi does not, yet.' },
  { when: (s) => s.did('promised_elder') && !s.has('head_counts'), text: 'You promised Dhanraj Negi an answer and do not have one.' },
  { when: (s) => s.did('aimed_at_elder') && !s.did('made_peace'), text: 'You pointed a weapon at the only witness in Sonapani.' },
  { when: (s) => s.decided('wounded') === 'treated', text: 'The wounded men at the junction were treated. One of them asked for your name.' },
  { when: (s) => s.decided('wounded') === 'left', text: 'The wounded men at the junction were left for the column.' },
  { when: (s) => s.decided('junction') === 'passed', text: 'Four men still guard a line that should not exist. You walked past them.' },
  { when: (s) => s.has('one_line'), text: 'One cable joins the relay to something under the deodars.' },
  { when: (s) => s.has('guide'), text: 'Kestrel was not captured. They followed somebody.' },
  { when: (s) => s.has('borrowed_radio'), text: 'Somebody close to the outpost has used your own frequency.' },
  { when: (s) => s.decided('recording') === 'officer', text: 'One other person has heard the recording.' },
  { when: (s) => s.decided('recording') === 'squad', text: 'Four people know about the recording.' },
  { when: (s) => s.decided('recording') === 'nobody', text: 'You said there was nothing on the recording. You were not believed.' },
];
/** How a companion or officer stands with the player, in words. */
export const STANDING: Record<string, string> = { cold: 'Keeps their distance', wary: 'Has doubts about you', steady: 'Works well with you', firm: 'Trusts you', close: 'Would follow you anywhere' };
