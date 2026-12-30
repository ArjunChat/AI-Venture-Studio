import type { EnemyDef } from '../../game/ai/EnemyBrain';
import type { EncounterDef } from '../../game/missions/MissionPackage';
import { tempered } from './mission02Encounters';

/**
 * The same company, at the end of a long week. They have been told to be out of the yard by midnight and to keep the road shut until then, and nobody has told them why.
 * They hear poorly: it rains, and an engine is running. They watch the gate and the lorries, not the river.
 */
const YARD: EnemyDef[] = [
  { id: 'dep_gate', name: 'Man at the gate', trait: 'Does what the paper says, if there is a paper', weapon: 'rifle', nerve: 0.6, keen: 1, aim: 1, post: { x: 30.6, z: 105.9, yaw: -0.5, wait: 24 }, route: [{ x: 35.8, z: 110.4, yaw: -0.3, wait: 8 }],
    lines: { suspicious: 'Who is there? The gate is shut.', nothing: 'Rain on the tin. Again.', contact: 'Halt! Stay out of the lamp!', cover: 'Behind the pillar!', retreat: 'Leave the lorries! Leave them!', found: 'He is on the ground. Somebody come here.', power: 'That was the generator. Not now, not tonight.', missing: 'Say something, somebody.', round: 'Keep him there. I will go along the wall.' } },
  { id: 'dep_light', name: 'Man under the lamp', trait: 'Wet since four in the afternoon', weapon: 'rifle', nerve: 0.5, keen: 1.1, aim: 1.1, post: { x: 38.6, z: 121.6, yaw: 2.6, wait: 14 }, route: [{ x: 38.4, z: 127.6, yaw: 1.5, wait: 12 }, { x: 40.8, z: 118.6, yaw: 0.6, wait: 8 }],
    lines: { suspicious: 'Something by the pipes.', nothing: 'A cat. It has more sense than I have.', contact: 'There! By the pipes, there!', cover: 'Out of the light!', retreat: 'I am done here!', found: 'Man down in the yard!', power: 'I cannot see my own hands.', missing: 'Where did he go?' } },
  { id: 'dep_loader', name: 'Man with the boxes', trait: 'Carries, and does not read what he carries', weapon: 'sidearm', nerve: 0.35, keen: 0.85, aim: 1.3, post: { x: 36.4, z: 116.6, yaw: 1.5, wait: 14 }, route: [{ x: 41.4, z: 118.8, yaw: -0.6, wait: 10 }, { x: 31.0, z: 121.4, yaw: 0.3, wait: 9 }],
    lines: { suspicious: 'Did you say something?', nothing: 'No? Then I did.', contact: 'They are in the yard! They are in the yard!', cover: 'Behind the lorry!', retreat: 'It is only paper! Let them have it!', found: 'He is bleeding, he is bleeding.', power: 'Lovely. In the dark as well.', missing: 'Are you having your tea without me?' } },
  { id: 'dep_clerk', name: 'Man with the keys', trait: 'Wants the office empty by ten', weapon: 'sidearm', nerve: 0.45, keen: 0.95, aim: 1.2, post: { x: 43.0, z: 118.8, yaw: 1.7, wait: 26 }, route: [{ x: 41.6, z: 120.6, yaw: 1.2, wait: 10 }],
    lines: { suspicious: 'We are closed. Who is that?', nothing: 'My nerves. Ten o\'clock, he said.', contact: 'Somebody is at the office!', cover: 'Get down, get down!', retreat: 'I only keep the keys!', found: 'Oh no. Oh, no.', power: 'The lights! Who has touched the generator?', missing: 'Why does nobody answer me?' } },
  { id: 'dep_driver', name: 'Driver of the second lorry', trait: 'Has the engine running and his bag packed', weapon: 'rifle', nerve: 0.55, keen: 0.95, aim: 1.05, post: { x: 31.6, z: 133.6, yaw: 0.6, wait: 18 }, route: [{ x: 30.2, z: 127.4, yaw: -0.9, wait: 9 }],
    lines: { suspicious: 'Is that you with the fuel?', nothing: 'No fuel, then.', contact: 'Hey! Hey, there!', cover: 'Behind the wheels!', retreat: 'I am driving! Who wants to come?', found: 'One of ours is down here!', power: 'I will look at it. It is always me.', missing: 'All right, where is everybody?', round: 'I am going round the shed.' } },
  { id: 'dep_boy', name: 'Boy at the cold store', trait: 'Shares his bread with the man inside', weapon: 'sidearm', nerve: 0.2, keen: 0.85, aim: 1.4, post: { x: 41.4, z: 130.0, yaw: 1.5, wait: 24 }, route: [{ x: 41.6, z: 125.6, yaw: 0.6, wait: 8 }],
    lines: { suspicious: 'Captain? Was that you?', nothing: 'He talks in his sleep.', contact: 'Here! Somebody is here!', cover: 'Please do not!', retreat: 'I never locked it! I want you to know that!', found: 'He is hurt. Can somebody help him?', power: 'I do not like this at all.', missing: 'Hello?' } },
];
/** Brought down from the works after a night with shots at the junction. */
const MORE: EnemyDef = { id: 'dep_extra', name: 'Man from the junction', trait: 'Has been shot at this week, and thinks of little else', weapon: 'rifle', nerve: 0.7, keen: 1.15, aim: 0.95, post: { x: 27.0, z: 123.4, yaw: 1.4, wait: 16 }, route: [{ x: 26.6, z: 126.0, yaw: -0.6, wait: 10 }],
  lines: { suspicious: 'Quiet, all of you. Listen.', nothing: 'All right. This time.', contact: 'That is them! Same as at the junction!', cover: 'Use the timber!', retreat: 'Not twice in a week!', found: 'It has started. Man down!', power: 'They did that at the junction, too.', missing: 'Count off! Now!', round: 'I know how they do this. I will go round.' } };

const CUT: EnemyDef[] = [
  { id: 'road_old', name: 'Old driver', trait: 'Drove these people here, and carried two of the children', weapon: 'sidearm', nerve: 0.35, keen: 0.9, aim: 1.4, post: { x: 23.2, z: -111.4, yaw: 0.3, wait: 26 }, route: [{ x: 24.2, z: -114.2, yaw: 0.2, wait: 12 }],
    lines: { suspicious: 'Is there somebody on the road?', nothing: 'No. The river throws stones about.', contact: 'There are people there!', cover: 'I am too old for this!', retreat: 'I drive lorries! I drive lorries!', found: 'He is hurt. Leave the guns, he is hurt.', power: 'Who was that?', missing: 'Where have you got to?' } },
  { id: 'road_mate', name: 'Driver\'s mate', trait: 'Nineteen, and would like to be told what is going on', weapon: 'sidearm', nerve: 0.3, keen: 0.9, aim: 1.35, post: { x: 26.4, z: -110.4, yaw: -0.5, wait: 18 }, route: [{ x: 27.2, z: -100.4, yaw: 2.9, wait: 9 }],
    lines: { suspicious: 'Uncle? I heard something.', nothing: 'It was nothing, uncle.', contact: 'Uncle! They have come!', cover: 'Uncle, get down!', retreat: 'Run, uncle!', found: 'Get up. Please get up.', power: 'What was that?', missing: 'Uncle, where are you?' } },
  { id: 'road_guard', name: 'Guard at the lorry', trait: 'Paid by the night, and it is a long one', weapon: 'rifle', nerve: 0.6, keen: 1.05, aim: 1, post: { x: 23.4, z: -100.2, yaw: 2.8, wait: 16 }, route: [{ x: 24.6, z: -102.2, yaw: 0.6, wait: 10 }],
    lines: { suspicious: 'Stop there. Who is it?', nothing: 'Go back to sleep.', contact: 'Stop! The road is shut!', cover: 'Behind the lorry, all of you!', retreat: 'Keep your road!', found: 'Man hit! On the road!', power: 'Quiet!', missing: 'Answer when I call you!', round: 'I am going up over the top.' } },
  { id: 'road_high', name: 'Man above the cut', trait: 'Would see everything, if it were not raining', weapon: 'rifle', nerve: 0.55, keen: 1.1, aim: 1.05, post: { x: 9.4, z: -104.6, yaw: -2.0, wait: 20 }, route: [{ x: 12.0, z: -107.4, yaw: -1.6, wait: 12 }],
    lines: { suspicious: 'Movement. No. Wait.', nothing: 'Grass. I am guarding grass.', contact: 'Below me! They are below me!', cover: 'They can see me up here!', retreat: 'Coming down! I am coming down!', found: 'He is not moving!', power: 'What are you doing down there?', missing: 'Lorry? Talk to me.' } },
];

export const WORKS_YARD: EncounterDef = {
  id: 'depot', x: 36, z: 124, notice: 48, exit: { x: 2, z: 124 }, crew: [...YARD, MORE], who: (s) => tempered(s.decided('junction') === 'fought' ? [...YARD, MORE] : YARD, s, 60),
  brief: {
    aditya: 'Two lorries, one gate, and they are loading paper before they load tools. I will take the gate if it comes to that. I would like it not to come to that.',
    nandita: 'They are burning what they cannot carry. The book will be on the desk until the very end. Clerks are like that. I was one.',
    rohan: 'That is a lot of men for an office. And one of them is guarding the fruit.',
    vikram: 'They all look at the gate, because that is where a man would come. The wall stops behind the coal. A goat would know that.',
  },
  hint: 'There is a gap in the wall behind the coal heaps, in the west, and the generator stands beside it. A companion can switch it off. The fence on the river side stops no one, and the office has a side door there. From the road, the man at the gate can hear a voice. Nobody has to be shot.',
  outcomes: {
    unseen: { title: 'They never knew', text: 'The lorries left at ten with everything that was in the yard, except what you had read.' },
    talked: { title: 'You sent them home early', text: 'They were told to be out by midnight. You gave them a reason to be out by nine.' },
    seen: { title: 'The yard knows you were here', text: 'Nobody fired. By tomorrow somebody will have been told that the army reads delivery books.' },
    fought: { title: 'A fight in the yard', text: 'The clinic has four beds. Tara Negi has put two of them in the corridor.' },
  },
  downed: 'He will live. Get him out of the rain, and put something under his head.',
  power: { object: 'yard_power', place: 'depot_power' }, errands: { depot_boxes: 'Delivery notes, all of them. They were going to burn them, and somebody has written on the backs.' },
  record: { decision: 'depot', place: 'depot', events: { unseen: 'depot_unseen', talked: 'depot_talked', seen: 'depot_seen', fought: 'depot_fought', passed: 'depot_passed' } },
};
export const RIVER_ROAD: EncounterDef = {
  id: 'river_road', x: 22, z: -108, notice: 38, exit: { x: 12, z: -166 }, crew: CUT, who: (s) => tempered(CUT, s, 45),
  brief: {
    aditya: 'Four, and one of them is above us. There are forty-one people behind that bend. Whatever happens here, they will hear it, and they will remember it.',
    nandita: 'Two of them are drivers. Look how they stand. Those two did not come here to keep anybody from anything.',
    rohan: 'One lorry. One stupid lorry. And behind us somebody is asking whether we are there yet.',
    vikram: 'I know that lorry. I know who drives it. He gave me a lift to my mother\'s funeral.',
  },
  hint: 'The terrace path begins behind the sawmill and comes out above the town. It is slow and it is safe. From the bend they can hear a voice. If it has to be the hard way, the man above the cut comes first.',
  outcomes: {
    unseen: { title: 'Round by the terraces', text: 'Forty-one people and a goat, in the dark, in the rain, and four men who will swear that nobody came by.' },
    talked: { title: 'The drivers moved it', text: 'They had brought these people here. It did not take long to remind them.' },
    seen: { title: 'They saw you', text: 'Nobody fired. The lorry is still there, and everybody went past it by the fields.' },
    fought: { title: 'Shots at the river road', text: 'Behind the bend forty-one people sat on the ground with their hands over the children\'s ears.' },
  },
  downed: 'Turn him on his side. There is a nurse in this town. We will need her.',
  errands: {}, record: { decision: 'river_road', place: 'river_road', events: { unseen: 'road_unseen', talked: 'road_talked', seen: 'road_seen', fought: 'road_fought', passed: 'road_passed' } },
};
