import type { EnemyDef } from '../../game/ai/EnemyBrain';
import type { EncounterDef } from '../../game/missions/MissionPackage';
import type { LivingState } from '../../game/story/StoryDirector';

/**
 * Hired guards again, and fewer than at the junction. They were told that thieves in uniform are about, and that two sick men have to be fetched before they hurt themselves.
 * What happened at the junction has reached them: men who were shot at are quicker with a rifle, men who were let be are slower.
 */
export function tempered(crew: EnemyDef[], s: LivingState, holds: number): EnemyDef[] {
  const j = s.decided('junction'), k = j === 'fought' ? { keen: 1.12, nerve: 0.1, aim: 0.92 } : j === 'unseen' || j === 'passed' ? { keen: 0.94, nerve: -0.1, aim: 1.1 } : { keen: 1, nerve: 0, aim: 1 };
  return crew.map((d) => ({ ...d, holds, keen: d.keen * k.keen, nerve: Math.min(1, Math.max(0.1, d.nerve + k.nerve)), aim: d.aim * k.aim }));
}

const SEARCHERS: EnemyDef[] = [
  { id: 'search_lead', name: 'Man with the search sheet', trait: 'Tired, careful, wants to be right', weapon: 'rifle', nerve: 0.6, keen: 1, aim: 1, post: { x: 35.2, z: -37.2, yaw: 2.9, wait: 16 }, route: [{ x: 38.6, z: -33.4, yaw: 3.0, wait: 9 }, { x: 31.6, z: -33.0, yaw: 2.2, wait: 8 }],
    lines: { suspicious: 'Quiet. Was that a stone?', nothing: 'Water. It was only water.', contact: 'Halt! Who are you with?', cover: 'Behind the stones!', retreat: 'Leave it. Leave everything. Up the hill!', found: 'He is hit. Come here, he is hit.', power: 'That bell. Who rings a bell at this hour?', missing: 'Where has he gone now?', round: 'Stay there. I will come at them from the top.' } },
  { id: 'search_tall', name: 'Tall man at the ford', trait: 'Cold feet, good eyes', weapon: 'rifle', nerve: 0.5, keen: 1.15, aim: 1.1, post: { x: 47.4, z: -30.6, yaw: -2.7, wait: 12 }, route: [{ x: 50.6, z: -31.4, yaw: 3.1, wait: 10 }, { x: 43.2, z: -37.4, yaw: -1.2, wait: 6 }],
    lines: { suspicious: 'Something moved down there.', nothing: 'No. A bush.', contact: 'Somebody on the slope!', cover: 'Get down, get down!', retreat: 'I did not sign for this!', found: 'Man on the ground here!', power: 'Do you hear that? The bridge.', missing: 'Answer me, will you?' } },
  { id: 'search_boy', name: 'Boy with the lamp', trait: 'Has never been away from home this long', weapon: 'sidearm', nerve: 0.25, keen: 0.85, aim: 1.4, post: { x: 33.4, z: -34.0, yaw: -1.4, wait: 20 }, route: [{ x: 26.8, z: -39.6, yaw: 1.2, wait: 10 }],
    lines: { suspicious: 'Is somebody there? Please say.', nothing: 'I imagined it. I am tired.', contact: 'They are here! They are here!', cover: 'I do not want this!', retreat: 'I am going home!', found: 'He will not get up!', power: 'A bell! Is it them?', missing: 'Do not leave me by myself!' } },
];
const YARD: EnemyDef[] = [
  { id: 'yard_lead', name: 'Man at the door', trait: 'Has done this work before, and prefers it dull', weapon: 'rifle', nerve: 0.7, keen: 1, aim: 0.95, post: { x: -24.4, z: -97.4, yaw: 3.1, wait: 22 }, route: [{ x: -17.6, z: -96.4, yaw: 2.6, wait: 8 }],
    lines: { suspicious: 'Stand still. Listen.', nothing: 'Nothing. Drink your tea.', contact: 'Hold it! Hands where I can see them!', cover: 'Behind the wall, both of you!', retreat: 'Enough. We go. Leave the woman alone.', found: 'He is down. Do not shoot, let me look at him.', power: 'The lamp again. Go and kick that thing.', missing: 'Call out, wherever you are.', round: 'Keep talking. I go round the house.' } },
  { id: 'yard_young', name: 'Young man with the good boots', trait: 'Polite, cold, easily startled', weapon: 'rifle', nerve: 0.35, keen: 1.1, aim: 1.25, post: { x: -14.6, z: -98.4, yaw: -2.4, wait: 14 }, route: [{ x: -12.2, z: -101.4, yaw: -1.4, wait: 9 }, { x: -17.8, z: -92.8, yaw: 3.0, wait: 7 }],
    lines: { suspicious: 'Is that the goat again?', nothing: 'It is the goat again.', contact: 'There is somebody! There is somebody here!', cover: 'They have rifles!', retreat: 'I am not staying for this!', found: 'He is bleeding. What do I do? What do I do?', power: 'I will look. It is always the fuel.', missing: 'Hello? This is not funny.' } },
  { id: 'yard_smoker', name: 'Man by the woodpile', trait: 'Bored, and listening', weapon: 'rifle', nerve: 0.55, keen: 0.95, aim: 1.05, post: { x: -29.2, z: -98.0, yaw: 2.7, wait: 18 }, route: [{ x: -35.4, z: -98.4, yaw: 2.3, wait: 8 }, { x: -31.0, z: -93.6, yaw: 2.6, wait: 9 }],
    lines: { suspicious: 'Hm. Who is that?', nothing: 'Old houses. They talk.', contact: 'Over there, by the stones!', cover: 'Moving, moving.', retreat: 'Not for this money.', found: 'One of ours is on the ground.', power: 'There goes the light.', missing: 'Where is everybody?', round: 'I will go behind.' } },
];
/** Only there when the recording went out over the ordinary channel. */
const SENT_FOR: EnemyDef = { id: 'yard_driver', name: 'Driver, just arrived', trait: 'Was told to hurry, and told why', weapon: 'rifle', nerve: 0.6, keen: 1.2, aim: 1, post: { x: -21.4, z: -90.2, yaw: 3.0, wait: 15 }, route: [{ x: -27.4, z: -88.4, yaw: 2.9, wait: 9 }],
  lines: { suspicious: 'They said somebody would come.', nothing: 'Not yet, then.', contact: 'That is them! That is who they meant!', cover: 'Down!', retreat: 'To the lorry!', found: 'Man down!', power: 'Lights. Watch the path, not the lights.', missing: 'Say something, one of you.', round: 'Going round the top.' } };

export const RAVINE: EncounterDef = {
  id: 'searchers', x: 36, z: -35, notice: 62, exit: { x: 96, z: -62 }, crew: SEARCHERS, who: (s) => tempered(SEARCHERS, s, 75),
  brief: {
    aditya: 'Three, resting. They have walked all night, look how they sit. We do not need to meet them to know what is on that sheet.',
    nandita: 'Three, and one sheet of paper that all of them keep looking at. I want the paper.',
    rohan: 'Three of them. Same grey, same boots. That one is younger than I am.',
    vikram: 'Those are the boots from the cairn. Tired men look at the ground. Stay above them, or stay in the stream.',
  },
  hint: 'Stay low and use the stream bed. The herders\' bell at the cut bridge would make somebody go and look. The field telephone in the relay hut has a wire that runs this way. Leaving them alone is allowed.',
  outcomes: {
    unseen: { title: 'They still think they are alone', text: 'You have read the search sheet. The three men will go on looking in the wrong places.' },
    talked: { title: 'Sent home by telephone', text: 'They believed the voice on the line and went down to the road. Nobody saw your face.' },
    seen: { title: 'The searchers know you are here', text: 'No shot was fired at them. They will report somebody in uniform who did not answer.' },
    fought: { title: 'A fight in the ravine', text: 'The men who were hurt will live. They were told they were looking for two sick men.' },
  },
  downed: 'He will keep. Tie it, turn him on his side, put his own coat over him.',
  power: { object: 'bridge_bell', sound: 'bell' },
  errands: { halt_sheet: 'Copied, and put back the way it lay. They are looking for two of ours.' },
  record: { decision: 'searchers', place: 'ravine', events: { unseen: 'searchers_unseen', talked: 'searchers_talked', seen: 'searchers_seen', fought: 'searchers_fought', passed: 'searchers_passed' } },
};
export const HEALTH_POST: EncounterDef = {
  id: 'yard', x: -22, z: -98, notice: 46, exit: { x: 22, z: -78 }, crew: [...YARD, SENT_FOR], who: (s) => tempered(s.decided('sent') === 'now' ? [...YARD, SENT_FOR] : YARD, s, 55),
  brief: {
    aditya: 'Men at the only door with a lamp in it. There are people in that house, so nobody fires towards the house. There will be a back door. There is always a back door.',
    nandita: 'They have not gone in. So they were told not to, or somebody in there told them not to. Either way they can be talked to.',
    rohan: 'He is in there. Our man is in there, and they are standing on the step drinking tea.',
    vikram: 'They keep their backs to the fire and their faces to the path. So we do not use the path. Round behind the pens there is a goat track.',
  },
  hint: 'The goat track behind the pens leads to a back door. Their lamp hangs on a generator. From the low wall in front of the houses they can hear a voice. Nobody has to be shot.',
  outcomes: {
    unseen: { title: 'In by the back door', text: 'The men in front of the health post were told that the patient had died in the night. They left with their hats off.' },
    talked: { title: 'You talked them away from the door', text: 'They were paid to fetch two sick men. Nobody had told them who the two men were.' },
    seen: { title: 'They saw you go in', text: 'Nobody fired. Pema Lhamo stood in the doorway until they went.' },
    fought: { title: 'A fight on the doorstep', text: 'Pema Lhamo has more patients than she had yesterday. She has not said anything about it.' },
  },
  downed: 'Bring him to the door. She will take him. She will shout at us first.',
  power: { object: 'clinic_generator' }, errands: {},
  record: { decision: 'yard', place: 'health_post', events: { unseen: 'yard_unseen', talked: 'yard_talked', seen: 'yard_seen', fought: 'yard_fought', passed: 'yard_passed' } },
};
