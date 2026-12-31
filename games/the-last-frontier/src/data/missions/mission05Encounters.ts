import type { EnemyDef } from '../../game/ai/EnemyBrain';
import type { EncounterDef } from '../../game/missions/MissionPackage';
import type { LivingState } from '../../game/story/StoryDirector';
import { stance } from '../campaign/rules';
import { tempered } from './mission02Encounters';

/**
 * The last of the works company's guards. They are cold, they are paid by the night, and since the road went they know that nobody is coming to relieve them.
 * They see what the lamps show them. Where a lamp is out they hear better than they see, and they send one man to look at the switch, not six.
 */
const CHAIN: EnemyDef[] = [
  { id: 'chain_old', name: 'Man at the chain', trait: 'Has let four hundred lorries through, and can count to three', weapon: 'rifle', nerve: 0.55, keen: 1, aim: 1, post: { x: 58.2, z: 62.4, yaw: 3.0, wait: 22 }, route: [{ x: 62.4, z: 62.0, yaw: 2.8, wait: 10 }],
    lines: { suspicious: 'Lights out there? No. Wait.', nothing: 'The moon on the ice. Again.', contact: 'Halt! There is no traffic tonight!', cover: 'Behind the concrete!', retreat: 'Let them have the chain!', found: 'He is hit. Come away from the fire!', power: 'Who was that?', missing: 'Have you gone for wood again?', round: 'I am going round by the trees.' } },
  { id: 'chain_tall', name: 'Tall man by the drum', trait: 'Never more than two metres from the fire', weapon: 'rifle', nerve: 0.5, keen: 0.9, aim: 1.05, post: { x: 65.6, z: 59.4, yaw: 2.2, wait: 26 }, route: [{ x: 66.2, z: 54.4, yaw: -1.2, wait: 8 }],
    lines: { suspicious: 'Did you hear a stone?', nothing: 'It is the drum. It ticks.', contact: 'There! On the road!', cover: 'Get out of the light!', retreat: 'I am not dying for a chain!', found: 'Wake up. Hey. Wake up.', power: 'What was that?', missing: 'Now there are only two of us.' } },
  { id: 'chain_flask', name: 'Man with the flask', trait: 'Had been promised that this was his last night', weapon: 'sidearm', nerve: 0.35, keen: 0.95, aim: 1.25, post: { x: 60.4, z: 54.6, yaw: 0.4, wait: 20 }, route: [{ x: 56.4, z: 57.4, yaw: 1.4, wait: 9 }],
    lines: { suspicious: 'Somebody there?', nothing: 'Nobody. Of course nobody.', contact: 'People! There are people!', cover: 'Into the hut!', retreat: 'I have finished! My time is up!', found: 'He is bleeding. Does anybody know what to do?', power: 'I do not like that.', missing: 'Answer me, will you?' } },
];
const LOOKOUT: EnemyDef[] = [
  { id: 'look_east', name: 'Man with the glasses', trait: 'Watches the road, because he was told to watch the road', weapon: 'rifle', nerve: 0.55, keen: 0.95, aim: 0.95, post: { x: -78.2, z: 11.0, yaw: -1.7, wait: 30 }, route: [{ x: -77.6, z: 14.6, yaw: -2.1, wait: 14 }],
    lines: { suspicious: 'That was on our side.', nothing: 'Ice. It cracks when it gets colder.', contact: 'Behind us! They came up the stair!', cover: 'Behind the wall!', retreat: 'Up! Go up, to the works!', found: 'Man down at the lookout!', power: 'Hm?', missing: 'You are supposed to be sitting here.', round: 'I will come at them along the rocks.' } },
  { id: 'look_west', name: 'Man at the small fire', trait: 'Has taken his boots off to warm his feet', weapon: 'rifle', nerve: 0.4, keen: 0.85, aim: 1.2, post: { x: -81.8, z: 11.6, yaw: 0.7, wait: 34 }, route: [{ x: -82.6, z: 15.4, yaw: 2.6, wait: 10 }],
    lines: { suspicious: 'Was that you?', nothing: 'Then it was the wind.', contact: 'My boots! Where are my boots!', cover: 'Down, get down!', retreat: 'I am going! I am going!', found: 'He is not moving. He is not moving.', power: 'What?', missing: 'Where are you off to?' } },
];
const GATE: EnemyDef[] = [
  { id: 'camp_gate', name: 'Man at the works gate', trait: 'Does not like the new firing time, and has said so', weapon: 'rifle', nerve: 0.65, keen: 1.05, aim: 0.95, post: { x: 32.6, z: -43.6, yaw: 2.9, wait: 20 }, route: [{ x: 39.4, z: -43.2, yaw: 3.0, wait: 14 }],
    lines: { suspicious: 'Stand still out there.', nothing: 'All right. Nothing.', contact: 'Halt! At the gate, here!', cover: 'Behind the snow!', retreat: 'They can have the gate! Back!', found: 'One of ours, at the gate!', power: 'My lamp has gone. Go and look at it, somebody.', missing: 'Count yourselves. Now.', round: 'I will go along the fence.' } },
  { id: 'camp_second', name: 'Second man at the gate', trait: 'Would open it for anybody who sounded sure', weapon: 'rifle', nerve: 0.5, keen: 1, aim: 1.1, post: { x: 39.0, z: -52.6, yaw: 2.2, wait: 16 }, route: [{ x: 31.0, z: -53.6, yaw: 1.2, wait: 10 }],
    lines: { suspicious: 'Something moved by the bank.', nothing: 'Snow falls off things. I keep forgetting.', contact: 'There they are! In the lamp!', cover: 'Get behind the barrier!', retreat: 'Out! Everybody out!', found: 'He is hit!', power: 'That was the switch. Lamps do not do that by themselves.', missing: 'Where is everybody?' } },
];
const YARD: EnemyDef[] = [
  { id: 'camp_door', name: 'Man at the core shed', trait: 'Has been guarding two lieutenants who say good morning to him', weapon: 'sidearm', nerve: 0.35, keen: 0.85, aim: 1.3, post: { x: 3.4, z: -79.6, yaw: 2.0, wait: 22 }, route: [{ x: 6.6, z: -92.6, yaw: 1.4, wait: 14 }, { x: 1.4, z: -90.4, yaw: 2.6, wait: 8 }],
    lines: { suspicious: 'Lieutenant? Is that you?', nothing: 'I should have brought the other gloves.', contact: 'Somebody is at the shed!', cover: 'Behind the heap!', retreat: 'I never touched them! Ask them!', found: 'Somebody help me with him!', power: 'Now it is dark on this side as well.', missing: 'Hello? The shed, here. Hello?' } },
  { id: 'camp_west', name: 'Man on the western round', trait: 'Walks to keep warm, always the same way', weapon: 'rifle', nerve: 0.55, keen: 1, aim: 1, post: { x: 4.6, z: -64.4, yaw: 0.9, wait: 9 }, route: [{ x: 18.6, z: -68.0, yaw: -1.2, wait: 6 }, { x: 17.4, z: -79.6, yaw: -0.4, wait: 7 }],
    lines: { suspicious: 'Tracks. Whose are those?', nothing: 'Mine. They are mine.', contact: 'In the west! They came from the lake side!', cover: 'Use the banks!', retreat: 'To the road! To the road!', found: 'He is down, by the banks!', power: 'I will go. I am walking anyway.', missing: 'Nobody on the west side. Nobody at all.', round: 'I know this side. I will get behind them.' } },
  { id: 'camp_yard', name: 'Man by the lorry', trait: 'Was a driver until this morning, when the road went', weapon: 'rifle', nerve: 0.5, keen: 0.95, aim: 1.1, post: { x: 35.6, z: -73.8, yaw: 0.9, wait: 18 }, route: [{ x: 34.0, z: -88.6, yaw: 0.2, wait: 10 }],
    lines: { suspicious: 'Who is that by the heaps?', nothing: 'Nobody. I am talking to a heap.', contact: 'They are inside the fence!', cover: 'Behind the wheels!', retreat: 'I only drive! I only drive!', found: 'He is hurt, over here!', power: 'Lamps. That is all we need.', missing: 'Have they all gone to bed?' } },
  { id: 'camp_tower', name: 'Man under the tower', trait: 'Is supposed to be on top of it', weapon: 'rifle', nerve: 0.6, keen: 1.15, aim: 0.9, post: { x: 44.6, z: -89.6, yaw: 0.8, wait: 20 }, route: [{ x: 50.4, z: -99.4, yaw: -2.4, wait: 9 }],
    lines: { suspicious: 'Movement. East side.', nothing: 'My own breath. Wonderful.', contact: 'I see them! I see them!', cover: 'Behind the legs of the tower!', retreat: 'It is finished! Come down!', found: 'Man down in the yard!', power: 'Something is wrong with the lamps. Wake up, all of you.', missing: 'I can see four posts, and nobody on them.', round: 'Keep them looking at you. I am going round.' } },
  { id: 'camp_office', name: 'Man at the office', trait: 'Carries paper to a stove', weapon: 'sidearm', nerve: 0.4, keen: 0.9, aim: 1.25, post: { x: 54.0, z: -65.8, yaw: 1.2, wait: 22 }, route: [{ x: 52.8, z: -57.6, yaw: 0.6, wait: 10 }],
    lines: { suspicious: 'Mr Suri? Is that you?', nothing: 'He never sleeps, that one.', contact: 'The office! They are at the office!', cover: 'Behind the bank!', retreat: 'Burn it yourselves!', found: 'He is hurt. Mr Suri, he is hurt!', power: 'We are still working in here!', missing: 'Who is holding the door, then?' } },
];
/** Whoever stood guard at the junction has told the others what the army is like. */
const HARD: EnemyDef = { id: 'mouth_chief', name: 'Chief of the guards', trait: 'Has been told to close the tunnel, and has started to ask himself why', weapon: 'rifle', nerve: 0.7, keen: 1.05, aim: 0.95, post: { x: 25.0, z: -106.6, yaw: 0.2, wait: 16 }, route: [{ x: 27.8, z: -109.8, yaw: 0.1, wait: 12 }],
  lines: { suspicious: 'Is the shift still in there?', nothing: 'Then it was water.', contact: 'There are people in the tunnel!', cover: 'Heaps! Use the heaps!', retreat: 'That is enough! Leave it! Leave the tunnel!', found: 'He is alive. Get him to the mess.', power: 'Lamp out at the mouth. Slowly now.', missing: 'I sent two men. Where are they?', round: 'Two of you to the left. I will talk to them from here.' } };
const MOUTH: EnemyDef[] = [HARD,
  { id: 'mouth_left', name: 'Man on the left', trait: 'Keeps close to the heap', weapon: 'rifle', nerve: 0.55, keen: 1, aim: 1, post: { x: 19.6, z: -103.0, yaw: -0.7, wait: 14 }, route: [{ x: 22.0, z: -108.6, yaw: -0.6, wait: 10 }],
    lines: { suspicious: 'I saw a lamp in there.', nothing: 'A drip with a lamp behind it.', contact: 'At the timbers! There!', cover: 'Down behind the bank!', retreat: 'I am going back!', found: 'He is hit! Left side!', power: 'Dark. All right. Dark for them as well.', missing: 'Left side here. Where is the right?', round: 'I am going along the rock.' } },
  { id: 'mouth_right', name: 'Man on the right', trait: 'Younger than he has written down', weapon: 'rifle', nerve: 0.45, keen: 1, aim: 1.1, post: { x: 34.4, z: -104.8, yaw: 0.9, wait: 14 }, route: [{ x: 31.4, z: -109.8, yaw: 0.8, wait: 10 }],
    lines: { suspicious: 'There is somebody breathing in there.', nothing: 'It is the tunnel. It does that.', contact: 'I see one! By the door!', cover: 'Behind the drums!', retreat: 'This is not what I was hired for!', found: 'Help! Right side!', power: 'I cannot see the edge.', missing: 'Is nobody going to answer?' } },
];
const MORE: EnemyDef[] = [
  { id: 'mouth_quiet', name: 'Man who says nothing', trait: 'Was at the junction, and has seen how this goes', weapon: 'rifle', nerve: 0.7, keen: 1.1, aim: 0.95, post: { x: 29.6, z: -98.6, yaw: 0.2, wait: 18 }, route: [{ x: 23.2, z: -99.4, yaw: -0.2, wait: 10 }],
    lines: { suspicious: 'Listen.', nothing: 'No.', contact: 'There.', cover: 'Down.', retreat: 'Enough.', found: 'Carry him.', power: 'It was them.', missing: 'One short.', round: 'Going round.' } },
  { id: 'mouth_new', name: 'New man', trait: 'Has been here for two days', weapon: 'sidearm', nerve: 0.3, keen: 0.9, aim: 1.35, post: { x: 37.8, z: -97.4, yaw: 0.8, wait: 18 }, route: [{ x: 35.4, z: -101.6, yaw: 0.7, wait: 10 }],
    lines: { suspicious: 'Is that normal?', nothing: 'They say that is normal.', contact: 'They are shooting! Are they shooting?', cover: 'Where do I go?', retreat: 'I want to go home!', found: 'He is hurt. Sir, he is hurt.', power: 'Is that normal, too?', missing: 'Sir? Anybody?' } },
];
const none = (s: LivingState) => (s.did('guards_recalled') || stance(s) === 'ally');

export const THE_CHAIN: EncounterDef = {
  id: 'chain', x: 61, z: 58, notice: 46, exit: { x: 88, z: 50 }, crew: CHAIN, who: (s) => tempered(none(s) ? CHAIN.slice(0, 2) : CHAIN, s, 60),
  brief: {
    aditya: 'Three men, one chain, one fire. They have looked into that fire all night. They cannot see further than the end of their own boots.',
    nandita: 'They are waiting for a lorry that cannot come any more. I wonder whether anybody has told them.',
    rohan: 'A chain. We have been up and down half a mountain, and now there is a chain.',
    vikram: 'Look at the tall one. He would marry that drum. Leave them their fire, and go round by the pipes.',
  },
  hint: 'The road goes straight through. In the east a shelf with old pipes leads round the post and comes out below the works. A lamp can be seen from the hut, and there may be a signal for it.',
  outcomes: {
    unseen: { title: 'Round by the pipes', text: 'Three men went on guarding a road that ends in a river.' }, talked: { title: 'Three flashes', text: 'The chain went down, as it always does. Then they saw who was walking over it, and nobody wanted to be the first to say something.' },
    seen: { title: 'They saw you', text: 'Nobody fired. In a night like this it is a long way to the next man.' }, fought: { title: 'Shots at the chain', text: 'It was heard at the works. By now they have put more wood on the fire up there, and are standing further away from it.' },
  },
  downed: 'He will live. Put him by the drum, and leave the fire burning.', errands: {},
  record: { decision: 'chain', events: { unseen: 'chain_unseen', talked: 'chain_talked', seen: 'chain_seen', fought: 'chain_fought', passed: 'chain_passed' } },
};
export const THE_LOOKOUT: EncounterDef = {
  id: 'lookout', x: -80, z: 13, notice: 34, exit: { x: -50, z: -91 }, crew: LOOKOUT, who: (s) => tempered(LOOKOUT, s, 50),
  brief: {
    aditya: 'Two, with their backs to us. It is a good post. It has only ever been good in one direction.',
    nandita: 'They are looking at the road. All of them are always looking at the road.',
    rohan: 'He has taken his boots off. He is sitting on a mountain, on guard, in his socks.',
    vikram: 'The path goes behind the wall. On the soles, not on the heels. If a stone goes, sit down and be a stone.',
  },
  hint: 'The path runs past behind the old wall. Kneel, keep to the rocks on the western side, and give them no reason to turn round.',
  outcomes: {
    unseen: { title: 'Behind their backs', text: 'One of them turned a sock over on a warm stone while you went by.' }, seen: { title: 'They saw you', text: 'Nobody fired. One of them had no boots on, and both of them knew it.' },
    fought: { title: 'A fight on the stair', text: 'It could be seen from the works, and it could be heard from everywhere.' },
  },
  downed: 'Bring him to the fire. And find his boots.', errands: {},
  record: { decision: 'lookout', events: { unseen: 'lookout_unseen', seen: 'lookout_seen', fought: 'lookout_fought', passed: 'lookout_passed' } },
};
export const THE_WORKS: EncounterDef = {
  id: 'camp', x: 26, z: -72, notice: 52, exit: { x: 50, z: 22 }, crew: [...GATE, ...YARD],
  who: (s) => tempered((none(s) ? [GATE[0], YARD[0], YARD[1]] : [...GATE, ...YARD]).map((d) => (['chain', 'lookout'].some((e) => s.decided(e as 'chain') === 'fought') ? { ...d, keen: d.keen * 1.1 } : d)), s, 45),
  brief: {
    aditya: 'Three masts. Where they shine, we do not exist. So we decide where they shine. Take them one at a time, and give people a moment to be annoyed about each.',
    nandita: 'Three circles of light, and a great deal of night between them. The office is in the east. It is the only chimney that is burning paper.',
    rohan: 'Meher is in there. A hundred metres. I am perfectly calm. I would just like it to be noted that I am perfectly calm.',
    vikram: 'They have put the lamps up so that they can see. Now everybody out there can see them, and they cannot see anybody. That is how it goes with lamps.',
  },
  hint: 'Each mast has its own switch, on a post where its light ends. One man will come to look at it, and leave his place to do so. The snow banks hide somebody who kneels. In the mess and the bunk hut are people off shift, without weapons, and they have no reason to raise an alarm for anybody. The fence has a gap in the east. The men at the gate can be talked to, by somebody who has something true to say.',
  outcomes: {
    unseen: { title: 'A dark walk', text: 'The lamps were replaced twice that night, and the man who did it swears that it was the cold.' }, talked: { title: 'Off their posts', text: 'It took one sentence that was true. After that, nobody up there wanted to be the last to leave.' },
    seen: { title: 'The works knows you are here', text: 'Nobody fired. Somebody ran to the office, and the stove in there was fed faster.' }, fought: { title: 'A fight under the lamps', text: 'The mess has a long table. The cook cleared it without being asked, and boiled water.' },
  },
  downed: 'Into the mess with him. There is a stove in there, and a cook who is nobody\'s enemy.', errands: { flood_west: 'West lamp is out. They will think that it was the frost.', flood_gate: 'Gate lamp is out. Give them a moment to swear.', flood_mouth: 'The lamp at the tunnel is out.' },
  record: { decision: 'camp', place: 'works', events: { unseen: 'camp_unseen', talked: 'camp_talked', seen: 'camp_seen', fought: 'camp_fought', passed: 'camp_passed' } },
};
export const THE_MOUTH: EncounterDef = {
  id: 'mouth', x: 27, z: -106, notice: 30, exit: { x: 50, z: 22 }, crew: [...MOUTH, ...MORE],
  who: (s) => tempered(s.decided('camp') === 'fought' || s.decided('camp') === 'seen' ? [...MOUTH, ...(none(s) ? [] : MORE)] : MOUTH, s, 26),
  brief: {
    aditya: 'They come from two sides, and there is one door. One of us left, one of us right, and nobody goes further out than the first timber.',
    nandita: 'They think that the night shift is still in here. That may be the most useful thing about them.',
    rohan: 'Meher needs five minutes. She has never in her life needed longer than she said. So we hold for five minutes.',
    vikram: 'A man who looks from a lamp into a hole sees a hole. Put our lamp out, and stand still.',
  },
  hint: 'Whoever stands in the dark behind the timbers is hard to see. A voice carries out to them. If you have read the firing plan, you know something that they ought to know. It ends when Lt Bhandari has followed the wire.',
  outcomes: {
    unseen: { title: 'They looked in', text: 'They stood at the tunnel mouth and looked into the dark for some time. Then they went back, and told each other that they had checked it.' }, talked: { title: 'What the plan said', text: 'Nobody had told them that there was a shift in the refuge. They took their caps off, and then they took their rifles down.' },
    seen: { title: 'You held the door', text: 'They saw that somebody was in there who would not come out. Nobody wanted to be the one to go in.' }, fought: { title: 'Held', text: 'It lasted as long as it takes to follow a wire with a lamp. Lt Bhandari did not look up once.' },
  },
  downed: 'He is breathing. Lay him on his side, out of the wind.', errands: {},
  record: { decision: 'mouth', place: 'works', events: { unseen: 'mouth_unseen', talked: 'mouth_talked', seen: 'mouth_seen', fought: 'mouth_fought', passed: 'mouth_passed' } },
};
