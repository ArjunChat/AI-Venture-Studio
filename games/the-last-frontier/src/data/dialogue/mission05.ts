import * as rules from '../campaign/rules';
import { getCharacter, type CharacterId } from '../../game/characters/CharacterData';
import { NAMES } from '../story/people';
import { beside, by, knows, nameOf, note, pick, say, when } from './kit';
import type { DialogueContext, DialogueLine } from './mission01';

const { pant: PANT, sarita: SARITA, lepcha: LEPCHA, meher: MEHER, arvind: ARVIND, suri: SURI, signaller: STANZIN, sanyal: SANYAL } = NAMES;
const GATEMAN = 'Man at the works gate', BOY = 'Young Guard', COOK = 'Cook', MINER = 'Man off Shift', SLEEPER = 'Man on the Bunk', FOREMAN = 'Foreman of the Night Shift', OLD = 'Man at the chain', CHIEF = 'Chief of the guards';
type Story = DialogueContext['story'];
const BLANK = { has: () => false, did: () => false, decided: () => undefined }, ask = <T,>(f: (s: NonNullable<Story>) => T) => (s: Story) => f(s ?? BLANK);
const canShow = ask(rules.canShow), galleryOpen = ask(rules.galleryOpen), lineOpen = ask(rules.lineOpen), onTheTable = ask(rules.onTheTable), pantThere = ask(rules.pantThere), stairOpen = ask(rules.stairOpen), stance = ask(rules.stance);
const chief = <T,>(c: DialogueContext, nandita: T, aditya: T) => (c.officer === 'aditya' ? aditya : nandita);
/** One of the companions may have stayed with the people of Sonapani. */
export const away = (c: DialogueContext) => c.story?.decided('guard'), here = (c: DialogueContext, id: CharacterId) => beside(c, id) && away(c) !== id;
/** A companion who is certainly on the mountain, and their name. */
const mate = (c: DialogueContext): [CharacterId, string] => (away(c) === c.squad && c.fourth && c.fourthName ? [c.fourth, c.fourthName] : [c.squad!, c.squadName]);
const told = <T,>(c: DialogueContext, m: Partial<Record<CharacterId, T>>, or: T) => m[mate(c)[0]] ?? or;

/** Every conversation Mission 05 needs, keyed by interaction target. What people say of their own accord is in living05.ts. */
export const DIALOGUE_05: Record<string, (c: DialogueContext) => DialogueLine[]> = {
  // --- the lorry shed -------------------------------------------------------------------------------------------------
  officer: (c) => (c.objective === 'm5_gauge' ? gauge(c) : c.objective === 'm5_shed' ? table(c) : [say(c.officerName, chief(c, 'I stay on the set down here until the road is yours. Somebody has to write down who went up, and at what time.', 'I will bring the others up as soon as the chain is down. Go. I shall try not to ask you every five minutes.'), { emotion: 'focused', gesture: 'talk' })]),
  squad: (c) => [say(c.squadName, by({ player: c.squad! }, { vikram: 'I have been up here once, with a mule. The mule went home.', rohan: 'I have put on everything I own. I can no longer bend my arms.' }, 'Ready.'), { emotion: 'neutral', gesture: 'talkRelaxed' })],
  fourth: (c) => [say(c.fourthName!, c.fourth === 'aditya' ? 'Everybody in this shed should be asleep. I have rarely been so glad to see so many people disobeying a doctor.' : 'Two weeks. They have been up there for two weeks, and it is a forty minute walk.', { emotion: 'focused', gesture: 'talkRelaxed' })],
  pant: (c) => {
    const s = c.story; if (s?.did('snow_down')) return [say(PANT, s.decided('drawing') === 'shown' ? 'I have drawn the line again, further to the north. I have had a lieutenant check it. She found two mistakes. I was very happy.' : 'I am quite well, thank you. I should only like to have my pencil back. Somebody has borrowed it.', { emotion: 'focused', gesture: 'talkRelaxed' })];
    const sent = s?.decided('pant') === 'arrested', open: DialogueLine[] = sent ? [say(PANT, 'Colonel Sanyal had me fetched out of a locked room this evening. She gave me a blanket and an apology. The blanket is excellent.', { emotion: 'neutral', gesture: 'talkRelaxed' })] : [say(PANT, 'You must forgive me. I have counted everybody in this shed twice. It is a habit. It comes out right both times, and I am very glad.', { emotion: 'neutral', gesture: 'talkRelaxed' })];
    if (s?.decided('drawing')) return [say(PANT, s.decided('drawing') === 'shown' ? 'Further to the north. It will be a longer cut, and we have less time for it. But there is rock under it. Real rock. I went to school with that rock.' : 'One cut, in the east, at first light. I have worked it out eleven times. I should only like somebody to say that it is right.', { emotion: s.decided('drawing') === 'shown' ? 'determined' : 'concerned', strength: 0.6, gesture: 'talk' })];
    if (!canShow(s)) return [...open, say(PANT, 'One cut, in the east, at first light. There is good rock under it. I have it from the plan on my wall, and that plan has a stamp.', { emotion: 'focused', gesture: 'talk' })];
    return [...open,
      say(PANT, 'One cut, in the east, at first light. There is good rock under it. I have it from the plan on my wall, and that plan has a stamp.', { emotion: 'focused', gesture: 'talk' }),
      note('Sheet 14 is in your map case. It is the drawing that was taken off that wall in 2006. Where he wants to cut, there is no rock. There is a gallery.', { choices: [
        pick('Show him the drawing.', { event: 'drawing_shown', decide: { drawing: 'shown' } },
          say(c.playerName, by(c, { nandita: 'Mr Pant. I would like you to read this, and I would like you to sit down first.', vikram: 'Sahib. You will not like this one. It is better that you do not like it here than up there.', rohan: 'Sir, I am sorry. I really am. Could you look at this?' }, 'Mr Pant. This was behind the mess accounts. I think that you should see it before anybody lights anything.'), { emotion: 'concerned' }),
          say(PANT, 'This is my station.', { emotion: 'focused', strength: 0.5, gesture: 'talkRelaxed' }), say(PANT, 'That is not my tunnel.', { emotion: 'surprised', strength: 0.9, gesture: 'listen', reaction: 'concerned' }),
          say(PANT, 'It goes right under the cut. I would have opened the roof over it. The whole lake, into one hole, and out at the bottom. In four minutes. Not four days.', { emotion: 'sad', strength: 0.9, gesture: 'talkSad', reaction: 'sad' }),
          say(PANT, 'Eleven times I have worked it out. Every time it was correct. Would you give me a pencil, please, and would you all be quiet for a quarter of an hour?', { emotion: 'determined', strength: 0.5, gesture: 'talk' })),
        pick('Keep it back. He has to stay on his feet tonight.', { event: 'drawing_kept', decide: { drawing: 'withheld' } },
          say(c.playerName, 'It is good work, Mr Pant. Try to rest for an hour.', { emotion: 'neutral' }), say(PANT, 'You are very kind. You looked at your map case just now. My wife used to do that, with the bills.', { emotion: 'concerned', strength: 0.5, gesture: 'listen' }), note('He does not ask. He folds his plan along the old creases and puts it in his coat.')),
      ] }),
    ];
  },
  sarita: (c) => {
    const s = c.story;
    if (s?.did('snow_down')) return [say(SARITA, s.decided('works') === 'crew' ? 'You went to the men first. Mohan was behind a door for twenty years, because somebody went to the papers first.' : s.decided('warning') === 'silent' ? 'My daughter is down there. She does not know what time it is. I do. I wanted to say that aloud to somebody.' : 'My daughter knows. She will be shouting at people by now. She does it well.', { emotion: s.decided('warning') === 'silent' ? 'sad' : 'neutral', gesture: 'talkRelaxed' })];
    if (s?.did('stair_climbed')) return [say(SARITA, 'That is it. That is what all the letters were about. Now you know how big it is.', { emotion: 'sad', strength: 0.5, gesture: 'talkRelaxed' }), say(SARITA, 'I go in here once a week, with a stick, and I scratch a line. The stick is there. You can see for yourself where I scratched in September. Go on. The camp is behind the ravine, on the other side of the stones.', { emotion: 'neutral', gesture: 'talk' })];
    if (s?.did('shed_left')) return [say(SARITA, 'There are nineteen rungs. The fourth one turns, so do not hold on to it. I will go first. If I fall, do not catch me, just move over.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' })];
    return [say(SARITA, stairOpen(s) ? 'The stair is all right. I was up there on Sunday. It is only cold. People always say "only", and then they are surprised.' : 'I will come up behind you, with him. Do not ask me about the stair. I take people up there whom I know.', { emotion: stairOpen(s) ? 'neutral' : 'concerned', gesture: 'talkRelaxed' })];
  },
  lepcha: (c) => [say(LEPCHA, c.story?.did('snow_down') ? 'I have two lieutenants back, and both of them have corrected my report. I could not ask for more.' : by(c, { rohan: 'You will see Meher before I do. Tell her that I have kept her pencil. No, do not tell her that. She will ask for it.', vikram: 'I should be going up there myself. My legs and I have had words about it. Bring them down, Rawat.' }, 'I should be going up there myself. I stood up a moment ago, and my knees had another opinion. Bring them down.'), { emotion: 'concerned', strength: 0.5, gesture: 'talkRelaxed' })],

  // --- the way up -----------------------------------------------------------------------------------------------------
  chain_call: (c) => {
    const flash = knows(c, 'three_flashes'), who = c.playerName;
    return [
      note('From here one can see the hut, the drum with the fire in it, and three men who look into the fire. The road between you and them is as straight as a ruler.', { effect: { parley: ['chain', 'listen'] }, choices: [
        pick(flash ? 'Flash the torch three times.' : 'Flash the torch.', { parley: ['chain', flash ? 'agree' : 'refuse'] }, ...(flash ? [
          say(OLD, 'Three. That is one of ours. At this hour? Let it down, let it down.', { emotion: 'surprised' }), note('A chain rattles into the snow. Then you walk into the light, on foot, and nobody says anything for quite a while.'),
          say(OLD, 'You are not a lorry.', { emotion: 'surprised' }), say(who, by(c, { rohan: 'No. We get that a lot.', vikram: 'No. The lorries are finished, brother. The road went into the river this evening. Did nobody ring you?', nandita: 'No. There will not be another one. The road is in the river. Has nobody told you?' }, 'No. The road below Kuhasa is gone. There is nobody coming to relieve you.'), { emotion: 'neutral' }),
          say(OLD, 'They told us that the telephone was being repaired. Right. That is that, then. Boys, put the fire out. We are walking down.', { emotion: 'determined', strength: 0.4 }),
        ] : [say(OLD, 'One flash? What is that supposed to be? Hey! Who is out there?', { emotion: 'concerned' })])),
        ...(c.story?.did('balbir_heard') ? [pick('Call over that the road is gone, and that Balbir Singh\'s buses stand at Devgarh.', { parley: ['chain', 'agree'] }, say(OLD, 'Gone? What do you mean, gone?', { emotion: 'surprised' }), say(who, 'Forty metres of it. It went this evening. You are guarding a cul-de-sac.', { emotion: 'neutral' }), say(OLD, 'I have been saying since the twentieth that somebody should look at that bank. Come on, boys. There is a warm hall at Kuhasa.', { emotion: 'angry', strength: 0.4 }))] : []),
        pick('Put the torch away.', { parley: ['chain', 'refuse'] }, note('One of them has lifted his head. After a moment he holds his hands over the fire again.')),
      ] }),
    ];
  },
  gate_call: (c) => {
    const who = c.playerName, plan = knows(c, 'firing_plan');
    return [
      say(who, 'Good evening. I am going to stand here with empty hands for a moment. Please do the same.', { emotion: 'focused', effect: { parley: ['camp', 'listen'] } }),
      say(GATEMAN, 'Halt. Who is that? Did you come up on foot?', { emotion: 'concerned', choices: [
        ...(stance(c.story) === 'ally' ? [pick('Lieutenant Colonel Sanyal has withdrawn the permission for this site. She has signed it herself, and it is on your radio.', { parley: ['camp', 'agree'] },
          say(GATEMAN, 'So it is true. They said at the office that it was a trick.', { emotion: 'surprised' }), say(who, 'What do you say?', { emotion: 'neutral' }), say(GATEMAN, 'I say that my feet are cold, and that somebody should have asked me that on Tuesday. Boys! We are going down. Leave the lamps on for them.', { emotion: 'determined', strength: 0.5 }))] : []),
        ...(plan ? [pick('Your night shift is in the refuge box until six. The load goes off at four. I have read the plan.', { parley: ['camp', 'agree'], event: 'shift_told' },
          say(GATEMAN, 'At four? No. They told us six. They told the shift six.', { emotion: 'surprised', strength: 0.8 }), say(who, 'Somebody has crossed it out. With a green pen.', { emotion: 'focused' }), say(GATEMAN, 'He has got a green pen. Right. We are going over there, all of us, and we are going to ask him about it. You can go where you like.', { emotion: 'angry', strength: 0.6 }))] : []),
        pick('The road to the south is gone. Nobody is going to relieve you.', { parley: ['camp', 'refuse'] }, say(GATEMAN, 'Then we have all the time in the world. Stay where you are! You, get the others!', { emotion: 'angry', strength: 0.5 })),
        pick('Step back into the dark.', { parley: ['camp', 'refuse'] }, note('The voice at the gate says: "There was somebody there. Standing up. Politely."')),
      ] }),
    ];
  },
  ice_wall: (c) => [note('A frozen waterfall, higher than a house. Somewhere under the ice there is iron: a dark line, then another, always an arm\'s length apart.'), note(c.story?.did('shed_left') ? 'Somebody who knew where the rungs are could go up here. Nobody who knows has offered.' : 'You will need somebody who has done this before.')],
  shed_map: (c) => [note(`The map has been folded so often that the works lies in a hole. Somebody has drawn ${galleryOpen(c.story) ? 'a line in pencil through the inside of the hill, from Dhruva to the camp, and written beside it: dry' : 'the gauge gallery from Dhruva, and crossed it out again: water'}.`), note(stairOpen(c.story) ? 'A second line goes up in the west, in small steps. Beside it, in another hand: 19 rungs. The 4th turns.' : 'In the west somebody has pencilled small steps, and nothing beside them. Sarita Negi has seen you look at them. She looks at the stove.')],
  gauge_book: () => [note('The same measurements, every four hours, in the same small hand. For seven months. On Sundays somebody has drawn a very small cup of tea in the margin.'), note('The last entry is from this evening. "91.4. If anybody reads this: it is quicker now. I. P."')],

  // --- under the lamps ------------------------------------------------------------------------------------------------
  boy: (c) => {
    const s = c.story; if (s?.did('boy_out')) return [say(BOY, 'I am going. I am just tying it again. It is a good bandage.', { emotion: 'confident', strength: 0.5, gesture: 'talkRelaxed' })];
    return [
      say(BOY, 'Stop. I am supposed to say stop.', { emotion: 'concerned', gesture: 'talkNervous' }), say(BOY, 'It is you. From the junction. You tied up my leg.', { emotion: 'surprised', strength: 0.8, gesture: 'talk', reaction: 'surprised', effect: { event: 'boy_met' } }),
      say(c.playerName, by(c, { vikram: 'And you are standing on it. I told you to lie down for a week.', rohan: 'You kept the bandage! Is it all right? You are limping.' }, 'You should be lying down with that.'), { emotion: 'concerned' }),
      say(BOY, 'They only pay for standing. There are two at the gate, and the older one is all right. If I say that I have seen lamps down on the road, they will both go and look. I would do that. I do not want anybody to get hurt who, you know. Who ties things up.', { emotion: 'concerned', strength: 0.6, gesture: 'talkNervous', choices: [
        pick('Do that. And then go down to Kuhasa, and do not come back up here.', { event: 'boy_out' }, say(BOY, 'My mother thinks that I am working in a hotel. Perhaps I could do that. Work in a hotel.', { emotion: 'confident', strength: 0.5, gesture: 'talkRelaxed' }), say(c.playerName, by(c, { rohan: 'You would be good at it. You are very polite.', vikram: 'They need people who say stop nicely. Go.' }, 'It is warmer. Go.'), { emotion: 'neutral' })),
        pick('No. Go home the way we came. You have done enough standing about for other people.', { event: 'boy_out' }, say(BOY, 'I will tell them on the way that my leg is bad. They will carry me. They are like that.', { emotion: 'surprised', strength: 0.4, gesture: 'talk' }), note('He shouts something towards the gate, in a very convincing voice. It is convincing because it does hurt.')),
      ] }),
    ];
  },
  cook: (c) => [say(COOK, c.story?.did('snow_down') ? 'Tea. For everybody. I do not want to know who belongs to whom.' : 'If you are here to shoot somebody, the door is over there. If you are cold, there is tea. I am paid to cook, not to shout.', { emotion: 'neutral', gesture: 'talkRelaxed' }), ...when(!c.story?.did('snow_down'), say(COOK, 'The night shift has not come in to eat. Eleven plates. They always come at two. I asked at the office. They said: later.', { emotion: 'concerned', strength: 0.6, gesture: 'talk', reaction: 'concerned' }))],
  miner: () => [say(MINER, 'I have been drilling in there since June. The rock sweats. I told them. They gave me a dry pair of gloves.', { emotion: 'concerned', strength: 0.4, gesture: 'talkRelaxed' })],
  sleeper: () => [say(SLEEPER, 'My shift is at six. If something falls on us before that, do not wake me up.', { emotion: 'neutral', gesture: 'talkRelaxed' })],
  foreman: (c) => [say(FOREMAN, c.story?.decided('works') === 'crew' ? 'Eleven. I have counted them. I have made each of them say his name. Eleven. Which of you was digging with his hands?' : 'Eleven, all of them. Two will lose toes. It was the cook who dug, and your lieutenant with the beard, and the ones who used to guard us. Where were you?', { emotion: 'sad', strength: 0.7, gesture: 'talk' })],
  meher: (c) => (c.objective === 'm5_find' || !c.story?.did('works_reached') ? found(c) : meher(c)),
  arvind: (c) => {
    const s = c.story; if (s?.did('snow_down')) return [say(ARVIND, s.decided('works') === 'crew' ? 'We drank tea with them for two weeks. I know what every one of their children is called. Thank you.' : 'I was digging. When I looked up, you came out of the office with a picture frame.', { emotion: s.decided('works') === 'crew' ? 'confident' : 'angry', strength: 0.5, gesture: 'talk' })];
    return [say(ARVIND, by(c, { rohan: 'Rohan. You still owe me a scarf. No. I had a joke about that. I have forgotten how it went.' }, 'I used to tell jokes. Ask anybody. I will tell you one when we are down.'), { emotion: 'sad', strength: 0.5, gesture: 'talkRelaxed' }), say(ARVIND, 'There are sixty people up here, and most of them share their cigarettes. Please try to remember that when it gets loud.', { emotion: 'concerned', gesture: 'talk' })];
  },
  core_boxes: () => [note('Grey sticks of concrete, laid out by year and labelled twice: once on a rusty tag, and once in neat small letters by somebody who could not bear the tag.'), note('2011. A dark ring, as thin as a thread. 2015. 2019. This year\'s stick is dark right through, and it leaves water on your glove.')],
  air_log: (c) => [note('"Air, core shed: minus nine. Air, mast: minus eleven. Air, snowfield by the rock: plus four." Every four hours, for two weeks. Behind the plus four there are at first one, then two, then three question marks.'), ...when(knows(c, 'warm_hole'), note('You have seen that place. There is a rung in it.')), ...when(!knows(c, 'warm_hole') && !knows(c, 'shaft'), note('"Snowfield by the rock." That must be north of here, below the headwall.'))],
  snow_hole: (c) => [note('A round hole in the middle of the snow, as wide as a man. The rim is wet. The air that comes up is warm, and it smells of cellar.'), note(knows(c, 'shaft') ? 'Rungs, and the same steel as in the shaft above Dhruva. So there are two of them. They were careful people, in 1966.' : 'An arm\'s length down there is an iron rung in the wall, and below it another. Somebody built this to get out of something.')],
  firing_plan: () => [note('FIRING PLAN, GALLERY ONE. 06:00, site to be cleared at 05:30. The six has been crossed out. Next to it, in green ink and a good handwriting, stands a four.'), note('Night shift, eleven men, in the refuge box until 06:00. Nobody has crossed anything out there.')],
  cert_frame: () => [note('On the left the certificate: PLUG, GALLERY ONE. INSPECTED ON SITE. SOUND. Signed by S. Suri, on the eleventh of November 2011.'), note('On the right a photograph. The same man, with very large scissors, in front of a very large building by the sea. The date is on the ribbon. It is the eleventh of November 2011.')],
  suri: (c) => (c.objective === 'm5_suri' ? sitting(c) : c.story?.did('suri_done') ? [say(SURI, 'Six hundred. I keep thinking about Friday.', { emotion: 'sad', strength: 0.6, gesture: 'talkRelaxed' })] : [
    say(SURI, c.story?.did('suri_met') ? 'Good evening. I had hoped that we would meet at my office. I had not thought that it would be this one.' : 'Good evening. Nikhil Suri. You will find that this is private ground, and that I am very tired.', { emotion: 'neutral', gesture: 'talkRelaxed' }),
    say(SURI, 'By the morning there will be thirty metres of rock in front of that plug. Nobody will ever have to worry about it again. I do not see what there is to talk about.', { emotion: 'determined', strength: 0.5, gesture: 'talkFirm', reaction: 'concerned' }),
  ]),

  // --- Gallery One ----------------------------------------------------------------------------------------------------
  added_charge: (c) => [
    note('Grey boxes, stacked against the wall like bricks, with great care. A red wire goes in at the top. The labels say Saral Headworks. Pant\'s boxes have a label in pencil.'),
    note('It does not point at the lake. It points at the roof. Whoever stacked this does not want to let anything out. He wants to close something, and have nobody ask about it again.', { effect: { event: 'charge_seen' } }),
    say(MEHER, by(c, { rohan: 'Do not touch it. I know that you were not going to. I am saying it for the record. I will follow the wire, and you will look at the door. In that order.' }, 'I will follow the wire. Nobody touches anything, nobody comes in, and nobody asks me how long. Look at the door, please.'), { emotion: 'focused', gesture: 'talk' }),
  ],
  mouth_call: (c) => {
    const plan = knows(c, 'firing_plan'), who = c.playerName;
    return [
      say(who, 'You out there. I am going to stay in here, and you are going to stay out there. I want to talk to whoever is in charge.', { emotion: 'focused', effect: { parley: ['mouth', 'listen'] } }),
      say(CHIEF, 'The tunnel is to be cleared. It is closed at four. After that it stays closed. That is all I have been told.', { emotion: 'neutral', choices: [
        pick('It was six this morning. Who is in the refuge box between four and six?', { parley: ['mouth', plan ? 'agree' : 'refuse'], ...(plan ? { event: 'shift_told' as const } : {}) }, ...(plan ? [
          say(CHIEF, 'The night shift. They come out at half past five.', { emotion: 'neutral' }), say(who, 'I have read the plan. Somebody has crossed out the six and written four. Next to the night shift nobody has written anything.', { emotion: 'determined' }),
          say(CHIEF, 'Eleven men. My wife\'s brother is in there.', { emotion: 'surprised', strength: 0.9 }), say(CHIEF, 'Rifles down. Down, I said! Somebody run to that box. You in there, whoever you are. Take your time.', { emotion: 'angry', strength: 0.7 }),
        ] : [say(CHIEF, 'How would I know? Is that a question, or do you know something?', { emotion: 'concerned' }), note('You do not know it. You have only guessed, and he can hear that.')])),
        ...(stance(c.story) === 'ally' ? [pick('Colonel Sanyal has withdrawn the army\'s permission for this site. As of tonight you are guarding somebody else\'s mistake.', { parley: ['mouth', 'agree'] }, say(CHIEF, 'Is that the order that came at ten? They told us that it was a forgery.', { emotion: 'surprised' }), say(who, 'Did it have a mistake in it?', { emotion: 'neutral' }), say(CHIEF, 'No. That is what I said. I said, the forged ones never have her handwriting on them. All right. We are going. And I would like that in writing.', { emotion: 'determined', strength: 0.4 }))] : []),
        pick('Say nothing more.', { parley: ['mouth', 'refuse'] }, note('Outside somebody says: "There is a person in there." Somebody else says: "Then you go and look."')),
      ] }),
    ];
  },
  relay_set: (c) => warning(c),
  refuge_dig: (c) => {
    const [, M] = mate(c);
    return [
      note('Snow, stones and half a tree lie where the refuge box stood. Under them somebody is knocking. Three knocks, a pause, three knocks. In the east the office window is as bright as day.'),
      say(SURI, 'There are eleven of them in there! They were supposed to be out at half past five! Somebody help me!', { emotion: 'concerned', strength: 1, choices: [
        pick('Everybody over here. Dig.', { event: 'crew_dug', decide: { works: 'crew' } },
          say(M, told(c, { rohan: 'Hands! Use your hands! No, there, where it is loose! I can hear them, keep knocking, we can hear you!', vikram: 'Not from above. From the side, or it comes down on them. You, take that beam. You, with the good coat, take the other end.', aditya: 'Two rows. One digs, one carries away. Change over when I say so. Mr Suri, that shovel is the right way round now.' }, 'Dig. All of us.'), { emotion: 'determined', strength: 0.8 }),
          note('Guards, soldiers, a cook and a man in a clean collar. For half an hour nobody asks who belongs to whom. Behind you something collapses with a great many sparks, and nobody turns round.'), say(FOREMAN, 'Eleven. Is it eleven? Say your names, all of you. Again.', { emotion: 'sad', strength: 0.9 })),
        pick('Not yet.', undefined, note('The knocking goes on.')),
      ] }),
    ];
  },
  office_fire: (c) => [
    note('The stove was full of paper when the slide shook the hut. Now the curtain is on fire, and the ceiling. On the back wall two frames shine as if somebody had just cleaned them. Behind you somebody is knocking on steel, under two metres of snow.', { choices: [
      pick('Go in and get the certificate.', { event: 'cert_saved', decide: { works: 'certificate' } },
        note('Six steps in, six steps out. The glass cracks in your hand. On the back of the certificate an invitation is pinned: a grand opening, by the sea, on the same day. Your sleeve smokes.'),
        say(ARVIND, 'Over here! Will somebody help us? There are eleven people under this!', { emotion: 'angry', strength: 0.9 }), note('By the time you reach them the cook has a hand through. They get them out, all eleven. It takes twice as long, and it is eleven below zero.')),
      pick('Not yet.', undefined, note(`The frames are still hanging. ${knows(c, 'other_city') ? 'You know what they say. Nobody will believe that you know it.' : 'You can read one word from here: SOUND.'}`)),
    ] }),
  ],
};

/** The table in the shed: everything on it, and everybody around it, comes from earlier missions. */
function table(c: DialogueContext): DialogueLine[] {
  const s = c.story, O = c.officerName, paper = [...(s?.decided('water') === 'archive' ? ['three stamped warnings and a drawing'] : knows(c, 'gallery_two') ? ['a drawing that officially does not exist'] : []), ...(s?.decided('order') === 'in_writing' ? ['an order with a colonel\'s name on it'] : []), ...(s?.did('list_found') ? ['a list with a drawing pin in it'] : []), ...(s?.decided('lepcha') === 'freed' ? ['eleven delivery notes'] : [])];
  const G = away(c), gone = G && G !== 'nobody' ? getCharacter(G as CharacterId).name.split(' ').slice(-1)[0] : null, ways = [stairOpen(s), galleryOpen(s)];
  return [
    say(O, paper.length ? `Let us see what we have. ${paper.map((p, i) => (i ? p : p[0].toUpperCase() + p.slice(1))).join(', ')}. And a thermos. The thermos is the only thing here that nobody has tried to take away from us.` : 'Let us see what we have. A map with a hole in it, and a thermos. I have had better tables.', { emotion: 'focused', gesture: 'present' }),
    say(O, onTheTable(s) && stance(s) === 'ally' ? `${SANYAL} rang ten minutes ago. She has withdrawn the permission for the site, over her own name. Half of the guards will believe it. She said to tell you that she has never been so frightened by a pen.` : s?.decided('order') === 'refused' ? `${SANYAL} rang. She wants it noted that this is not a military operation. I have noted it. I have also noted the time.` : `${SANYAL} rang. She said: I cannot order this. Then she did not hang up for a while. I do not know what to write down for that.`, { emotion: 'concerned', strength: 0.5, gesture: 'talk', effect: stance(s) === 'ally' ? { event: 'guards_recalled' } : undefined }),
    ...when(gone, say(O, `${gone} rings from Devgarh every hour. ${s?.decided('truth') === 'told' ? 'They sit there with their shoes on, and somebody has brought the goat inside.' : 'They are asleep. They think that we are up here because of the road.'}`, { emotion: 'neutral', gesture: 'talkRelaxed' })),
    say(O, `So. How do we get up there? The road, past a chain and three men.${ways[0] ? ` Or the Cold Stair, if you walk behind ${SARITA} and step where she steps.` : ''}${ways[1] ? ' Or back to Dhruva, and through the hill. The door is shut, so the gallery is dry. It comes out behind the camp.' : ''}`, { emotion: 'focused', gesture: 'talk2', reaction: 'focused' }),
    say(O, chief(c, 'You will decide that on the way, as usual. I only ask for one thing. Up there are sixty people who are cold and have not been told anything. We know how that feels. Two weeks ago that was us.', 'I am not going to choose for you. I have lately had some practice in not choosing. Bring me two lieutenants, and find out what that second load is for. And if anybody up there wants to go home, let them.'), { emotion: 'determined', strength: 0.5, gesture: 'talkFirm', effect: { event: 'shed_left' } }),
  ];
}
function found(c: DialogueContext): DialogueLine[] {
  const R = c.player === 'rohan' ? c.playerName : here(c, 'rohan') ? nameOf(c, 'rohan')! : null, V = c.player === 'vikram' ? c.playerName : here(c, 'vikram') ? nameOf(c, 'vikram')! : null, who = R ?? V ?? c.playerName, first = R ? 'Rohan' : V ? 'Subedar' : c.player === 'aditya' ? 'sir' : 'ma\'am';
  return [
    say(who, `Meher.${R ? ' Meher, we came to get you out.' : ' Lieutenant. We came to get you out.'}`, { emotion: 'surprised', strength: 0.8 }), say(MEHER, 'I know. It is very nice. Hold this end of the tape.', { emotion: 'focused', gesture: 'present' }),
    say(who, R ? 'Meher.' : 'Lieutenant.', { emotion: 'concerned' }), say(MEHER, `Hold it level, ${first}. Then you can rescue me.`, { emotion: 'focused', gesture: 'talk' }),
    ...when(R, say(MEHER, 'You are still wearing them on the correct feet. Good.', { emotion: 'confident', strength: 0.5, gesture: 'talkRelaxed', reaction: 'confident' })),
    say(ARVIND, 'She has been like this for two weeks. They locked us in here with sixty years of rock, and she has put it in order.', { emotion: 'sad', strength: 0.4, gesture: 'talkRelaxed' }),
    ...when(c.story?.decided('lepcha') === 'left', say(LEPCHA, 'Good morning. They brought me up on the last lorry, under a tarpaulin, like a piano. I hold no grudge. I had two excellent officers waiting for me.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' })),
    say(MEHER, 'We could have left. There is a loose board in the back wall. But then nobody would have been measuring. The plug is wet right through, and they are drilling in front of it. On Tuesday they carried in boxes that are not on the plan.', { emotion: 'concerned', strength: 0.6, gesture: 'talk', reaction: 'concerned' }),
    say(MEHER, 'Gallery One, on the right, behind the timbers. I have to see where the wire goes. I need five minutes, and I need nobody standing in the door. Can you give me that?', { emotion: 'determined', gesture: 'talkFirm' }), say(c.playerName, by(c, { rohan: 'You can have ten.', vikram: 'Five. And you put your gloves on.', nandita: 'You can have that. Show us where.' }, 'You will have your five minutes.'), { emotion: 'determined' }),
  ];
}
function meher(c: DialogueContext): DialogueLine[] {
  const s = c.story;
  if (s?.did('snow_down')) return [say(MEHER, s.decided('warning') === 'opened' ? 'The plug has a crack that I can put my hand in. I did not put my hand in. I measured it.' : 'The load is in its boxes again, and the boxes are labelled. If anybody would like to know what is in them, they can read.', { emotion: 'focused', gesture: 'talkRelaxed' })];
  if (s?.did('wire_traced')) return [say(MEHER, 'It ends at the set in the relay hut. The same switch. I am sorry. I followed it twice, because I did not like it the first time.', { emotion: 'concerned', gesture: 'talk' })];
  return [say(MEHER, s?.did('charge_seen') ? 'Do not talk to me. I am counting.' : 'Gallery One, on the right, behind the timbers. I will come as soon as the yard is quiet.', { emotion: 'focused', gesture: 'talk' })];
}
/** One switch, and two things that hang on it. */
function warning(c: DialogueContext): DialogueLine[] {
  const s = c.story, line = lineOpen(s), ridge = s?.decided('shelter') === 'ridge', G = away(c), who = c.playerName;
  return [
    note('An old set, warm to the touch. On one side the cable goes up to the mast that Devgarh\'s siren hangs on. On the other a red wire goes out under the door, and down to the tunnel.'),
    say(MEHER, 'I will say it once, and then it is yours. If you switch this on, the siren in Devgarh goes off, and so does the load. Everybody is out of the gallery. I have counted. But the plug will crack, and whatever hangs behind it will jump. If I cut the wire, nothing goes off. Neither does the siren.', { emotion: 'focused', gesture: 'talk', reaction: 'concerned', effect: { intel: 'one_switch' } }),
    say(ARVIND, `${ridge ? 'Your forty-one are up on the terraces. The town is not.' : 'Down there they are asleep.'} ${G && G !== 'nobody' ? 'Somebody of yours is with them. One person cannot ring every bell.' : 'Nobody is sitting up with them.'}`, { emotion: 'concerned', strength: 0.7, gesture: 'talkNervous' }),
    ...when(line, note('Behind the set, under a piece of sacking, stands a field telephone that is older than the hut. It hangs on neither of the two.')),
    note(line ? 'Three ways, and one of them is a telephone.' : `Two ways. ${s?.decided('stanzin') === 'relieved' ? 'There is an old telephone behind the set as well. You turn the handle. Nobody sits at the other end any more.' : 'There is an old telephone behind the set as well. You turn the handle, and hear nothing. Somewhere down there a cable has been hanging loose for a week, and nobody has looked.'}`, { choices: [
      pick('Switch it on. The town has to know.', { event: 'warn_opened', decide: { warning: 'opened' }, intel: 'door_sprung' },
        say(who, 'Everybody away from that rock. Now.', { emotion: 'determined', strength: 0.8 }), note('The needle climbs. Far below, very small, something begins to howl, and stops, and howls again. Then the floor jumps.'),
        say(MEHER, `That was the load. And a second later something else. Steel.${s?.decided('water') === 'door' ? ' I think that was your door.' : ''}`, { emotion: 'concerned', strength: 0.8, gesture: 'listen', reaction: 'concerned' })),
      pick('Cut the wire. We cannot risk the plug.', { event: 'warn_silent', decide: { warning: 'silent' } },
        say(MEHER, 'Cut. It is safe. I will label it.', { emotion: 'focused', gesture: 'talkRelaxed' }), note('The set goes dark, and with it the lamp on the mast. Far below the town lies in the valley like something that somebody has put down. Not one window is lit.'), say(ARVIND, 'So nobody knows it but us.', { emotion: 'sad', strength: 0.8, gesture: 'talkSad', reaction: 'sad' })),
      ...(line ? [pick('Cut the wire, and turn the handle of the old telephone.', { event: 'warn_line', decide: { warning: 'line' }, intel: 'old_line' },
        note('It rings once.'), say(STANZIN, 'Himshikhar. I am here. I was just looking at it, and it rang.', { emotion: 'surprised', strength: 0.7 }), say(who, by(c, { vikram: 'Stanzin. Write this down, boy, and then ring every number that you have.', rohan: 'Stanzin! You are awake! Of course you are awake. Listen.' }, 'Stanzin. I need you to wake up a town.'), { emotion: 'determined' }),
        say(STANZIN, 'I have written it down. In two places. I will ring the clinic first, because Tara Negi shouts the loudest. Then the school, the block office and the bus stand. Is there a word that I should say?', { emotion: 'determined', strength: 0.6 }), say(who, 'Say: uphill.', { emotion: 'determined' }), say(STANZIN, 'Uphill. I will ring you back when they have all said it to me.', { emotion: 'determined' }))] : []),
    ] }),
  ];
}
function sitting(c: DialogueContext): DialogueLine[] {
  const s = c.story, crew = s?.decided('works') === 'crew', who = c.playerName;
  return [
    say(SURI, crew ? 'Eleven. Did you see? They all came out. I had crossed out the six. I had meant to tell them. I had it on a piece of paper.' : 'You have it, then. It hung there for fifteen years. I looked at it every morning, and I never once read the date.', { emotion: 'sad', strength: 0.9, gesture: 'talkSad', reaction: 'concerned' }),
    say(who, by(c, { nandita: 'You knew that your father was never here.', vikram: 'You drove past that lake every morning. You told us so yourself.' }, 'What did you think was going to happen this morning, Mr Suri?'), { emotion: 'focused' }),
    say(SURI, 'I thought that if the gallery was closed, it would be as if it had been true. It has held for fifteen years.', { emotion: 'concerned', strength: 0.6, gesture: 'talkNervous' }), say(MEHER, 'So does everything, until the last day.', { emotion: 'neutral', gesture: 'talkRelaxed', reaction: 'focused' }),
    say(SURI, 'What do I do now? Everybody always asks me that. I have never had to ask it.', { emotion: 'sad', strength: 0.8, gesture: 'talkNervous', choices: [
      pick('Send everybody down who can walk. Then give me the key to the gate in Gallery One.', { event: 'suri_done' }, say(SURI, 'Yes. Yes, I can do that. Here. The small one is for the padlock. You have to lift it a little.', { emotion: 'determined', strength: 0.4, gesture: 'present' }), note('He gets up. He goes to the first of the guards and says please.')),
      pick('Nothing. You have done enough. Give me your keys, and go and sit with your people.', { event: 'suri_done' }, say(SURI, 'They are not going to want me there.', { emotion: 'sad', strength: 0.7, gesture: 'listen' }), say(who, 'No. Go anyway.', { emotion: 'neutral' }), note('He takes the keys off the ring one by one, and says what each of them is for. Then he goes over to the mess. It is a long way.')),
    ] }),
  ];
}
/** The gauge clicks without a gap. */
function gauge(c: DialogueContext): DialogueLine[] {
  const s = c.story, O = c.officerName, P = pantThere(s), shown = s?.decided('drawing') === 'shown';
  return [
    say(O, `We came up with the first lorry. ${s?.decided('chain') === 'fought' ? 'There is blood in the snow at the chain. I have written down whose.' : 'There is nobody at the chain. The fire is out, and somebody has folded the blankets.'}`, { emotion: 'focused', gesture: 'talk' }),
    say(MEHER, 'Quiet, please. All of you. Listen.', { emotion: 'focused', strength: 0.7, gesture: 'listen' }), note('On the desk stands the repeater of the old gauge. It clicks for every centimetre. In the first night one could drink a cup of tea between two clicks.', { effect: { event: 'no_gap', intel: 'no_gap' } }),
    note('It does not stop.'),
    ...(P ? [say(PANT, shown ? 'That is not a rise. That is a slope. We do not have until first light. We have the time it takes to walk down there and do it properly.' : 'That is too fast for my figures. My figures are correct. So something is different from what I was told. I should very much like to know what.', { emotion: 'determined', strength: 0.7, gesture: 'talk', reaction: 'concerned' })] : [say(MEHER, 'It cannot be the rain alone. The bank has begun to give. An hour. Perhaps two. I do not like the word perhaps.', { emotion: 'concerned', strength: 0.8, gesture: 'talk', reaction: 'concerned' })]),
    say(O, chief(c, 'Then it is tonight. The key fits the gate at the end of Gallery One. Behind it are the old valves, and behind those is the door. I will write the report afterwards. I know how it begins. It begins with: I do not know.', 'Then it is tonight. The key fits the gate at the end of Gallery One. Behind it are the old valves, and the door. We all go as far as the gate. After that nobody goes any further because of an order. Not even one of mine.'), { emotion: 'determined', strength: 0.7, gesture: 'talkFirm' }),
    say(c.playerName, by(c, { rohan: 'I will count us. Properly. Before anybody says anything.', vikram: 'Then let us go down, before I start thinking about my knees.', nandita: 'Bring the lamp. All of the lamps.' }, 'Get your coats. We are going down.'), { emotion: 'determined' }),
  ];
}
