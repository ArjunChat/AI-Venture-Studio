import { knowsGallery, onTheTable, stance } from '../campaign/rules';
import { getCharacter } from '../../game/characters/CharacterData';
import { NAMES } from '../story/people';
import { beside, by, knows, nameOf, note, pick, say, when } from './kit';
import type { DialogueContext, DialogueLine } from './mission01';

const { sanyal: SANYAL, elder: ELDER, tara: TARA, padma: PADMA, karim: KARIM, balbir: BALBIR, sentry: SENTRY, suri: SURI, lepcha: LEPCHA } = NAMES;
const BLANKETS = 'Woman with the Blankets', GRANNY = 'Woman by the River', MENDER = 'Man with the Boots', PEELER = 'Woman with the Potatoes', LAD = 'Young Man with the Radio', CART = 'Man with the Handcart', TEA = 'Man at the Tea Stall', CHILD = 'Child', GATE = 'Man at the gate', DRIVER = 'Old driver', MATE = 'Driver\'s mate';
const chief = <T,>(c: DialogueContext, nandita: T, aditya: T) => (c.officer === 'aditya' ? aditya : nandita), mate = <T,>(c: DialogueContext, vikram: T, rohan: T) => (c.squad === 'rohan' ? rohan : vikram);
const day = (c: DialogueContext) => !c.story?.decided('truth');
/** The gate only opens for paper. Either Sanyal wrote some, or the company's own list says that the army has to be shown everything. */
export const canOrder = (s: DialogueContext['story']) => s?.decided('order') === 'in_writing', canCite = (s: DialogueContext['story']) => !!s?.has('their_carbon');
/** Drivers move for somebody who knows one of them. */
export const canTurn = (s: DialogueContext['story']) => !!s?.did('balbir_heard'), knownFace = (c: DialogueContext) => (c.player === 'vikram' || beside(c, 'vikram')) && c.story?.decided('depot') !== 'fought';

/** Every conversation Mission 04 needs, keyed by interaction target. What people say of their own accord is in living04.ts. */
export const DIALOGUE_04: Record<string, (c: DialogueContext) => DialogueLine[]> = {
  // --- the school kitchen ---------------------------------------------------------------------------------------------
  sanyal: (c) => (c.objective === 'm4_order' ? answer(c) : c.objective === 'm4_tea' ? tea(c) : after(c)),
  officer: (c) => {
    const O = c.officerName; if (c.objective === 'm4_call') return closing(c);
    if (c.objective === 'm4_tea') return [say(O, chief(c, 'Say hello to her first. She will offer you tea, and you will take it, and only then will it be work. I have been through it.', 'She outranks everybody in this kitchen, including the stove. Go on. I will stay by the window and look as if I were not listening.'), { emotion: 'focused', gesture: 'talkRelaxed' })];
    return [say(O, chief(c, 'I stay with her. If she makes a telephone call, I want to see her face while she does it.', 'I stay here. Somebody should be in the room when she changes her mind, in either direction.'), { emotion: 'focused', gesture: 'talk' })];
  },
  squad: (c) => [say(c.squadName, mate(c, c.objective === 'm4_tea' ? 'Go in. I will stay out here where people talk. In there they only discuss.' : 'With you.', c.objective === 'm4_tea' ? 'There is a pot in there with a spoon standing up in it. That is the tea. Good luck.' : 'Ready.'), { emotion: 'neutral', gesture: 'talkRelaxed' })],
  fourth: (c) => [say(c.fourthName!, c.fourth === 'aditya' ? 'I have met her twice. Both times I came out having agreed to something. Read before you nod.' : 'I counted them. I got forty, and then a very small person came out from behind a goat and said that I had missed her.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' })],

  // --- the people of Sonapani -----------------------------------------------------------------------------------------
  elder: (c) => (c.objective === 'm4_people' ? meet(c) : c.objective === 'm4_tell' ? tell(c) : c.objective === 'm4_mill' ? fetch(c) : c.objective === 'm4_place' ? settle(c) : [say(ELDER, c.story?.decided('guard') ? 'Go. Somebody has to look at that river, and I have looked at it enough.' : day(c) ? 'They have put the salt in twice. Sit down, eat it, and say that it is good.' : 'We are ready. We have been ready since you were a child.', { emotion: 'neutral', gesture: 'talkRelaxed' })]),
  blankets: (c) => {
    const s = c.story, t = s?.decided('truth'), g = s?.decided('guard');
    if (g) return [say(BLANKETS, g === 'nobody' ? 'So we look after ourselves. That is all right. We have had some practice this month.' : t === 'told' ? 'The children sleep in their shoes tonight. They think that it is a game. I have not told them otherwise.' : 'A few days, you said. I have unpacked half.', { emotion: t === 'told' ? 'determined' : 'concerned', strength: 0.5, gesture: 'talkRelaxed' })];
    if (t) return [say(BLANKETS, t === 'told' ? 'Water. All right. Water I can carry children away from. It was the not knowing that I could not carry.' : 'A precaution. My husband was a precaution man. He had a word like that for everything that was going to go wrong.', { emotion: t === 'told' ? 'determined' : 'concerned', gesture: 'talkFirm' })];
    return [say(BLANKETS, 'Forty-one people, and twenty-six blankets. The army has counted the people five times, and nobody has counted the blankets.', { emotion: 'neutral', gesture: 'talk' }), say(BLANKETS, 'They were good to us, the ones who took us away. One of them carried my mother down the steps. I would like to hate them, and it does not work.', { emotion: 'concerned', gesture: 'talkRelaxed', reaction: 'concerned' })];
  },
  mender: (c) => {
    const s = c.story, t = s?.decided('truth'); if (s?.decided('guard')) return [say(MENDER, 'Nineteen pairs. All of them stand by the door, with the toes pointing out.', { emotion: 'neutral', gesture: 'talkRelaxed' })];
    if (t) return [say(MENDER, t === 'told' ? 'Tell me how far we walk, and I will tell you which ones will not make it. The boots, I mean.' : 'For a few days nobody needs new heels. I have done them all the same.', { emotion: 'focused', gesture: 'talkRelaxed' })];
    return [say(MENDER, 'They gave us twenty minutes to pack. Half of us came down the mountain in slippers. So I sit here.', { emotion: 'neutral', gesture: 'talkRelaxed' }), say(MENDER, 'Show me yours. Hm. Who tied that? Your left one will let water in on Thursday.', { emotion: 'confident', strength: 0.3, gesture: 'talk' })];
  },
  peeler: (c) => {
    const s = c.story, t = s?.decided('truth'); if (s?.decided('guard')) return [say(PEELER, 'There is still some in the pot. Nobody walks anywhere on an empty stomach, and I do not ask why they walk.', { emotion: 'neutral', gesture: 'talkRelaxed' })];
    if (t) return [say(PEELER, 'I left the cow with my neighbour in Kuhasa. Higher up than here. I was cross about it for a week. Now I am less cross.', { emotion: 'concerned', gesture: 'talkRelaxed' })];
    return [say(PEELER, 'My potatoes are still in the ground up there. These come in a sack from the plains. They taste of the sack.', { emotion: 'angry', strength: 0.3, gesture: 'talk' })];
  },
  lad: (c) => {
    const s = c.story, t = s?.decided('truth'); if (s?.decided('guard')) return [say(LAD, 'I will sit up as well. I would only lie there and listen for it.', { emotion: 'determined', strength: 0.5, gesture: 'talkRelaxed' })];
    if (t) return [say(LAD, t === 'told' ? 'So that is why there is no music on this thing. It is the hill that talks on every station.' : 'A precaution. The radio says road works. The army says an exercise. At least you have found a new word.', { emotion: t === 'told' ? 'concerned' : 'angry', strength: 0.5, gesture: 'talk' })];
    return [say(LAD, 'It clicks. Every station, all day. My uncle says that the battery is weak. I have put in three.', { emotion: 'concerned', strength: 0.4, gesture: 'talkNervous', reaction: 'focused' }), say(LAD, 'I was up at the pasture when they emptied the village. I came home, and the kettle was still warm, and there was nobody. You try that once.', { emotion: 'sad', strength: 0.5, gesture: 'talkRelaxed' })];
  },
  granny: (c) => {
    const s = c.story; if (!day(c)) return [say(GRANNY, 'Do you hear that? No. That is what I mean. You should hear it from here.', { emotion: 'concerned', gesture: 'talkNervous' })];
    if (s?.has('dry_river')) return [say(GRANNY, 'I come every day. It does not like it when nobody looks.', { emotion: 'neutral', gesture: 'talkRelaxed' })];
    return [
      say(GRANNY, 'It is loud today. That is good. You should not be afraid of it when it is loud.', { emotion: 'neutral', gesture: 'talkRelaxed', reaction: 'focused' }),
      say(GRANNY, 'In 2006 it went quiet. In the rain! You could walk across. The boys went down with baskets and picked up fish. My sister\'s boy had eleven.', { emotion: 'sad', strength: 0.5, gesture: 'talk', effect: { intel: 'dry_river' }, reaction: 'concerned' }),
      say(GRANNY, 'Then it came back. All of it, at once. The army told us that there had been an avalanche. Up there, in October. I said to the officer: my dear, avalanches are not brown.', { emotion: 'angry', strength: 0.4, gesture: 'talkFirm' }),
    ];
  },
  cart: (c) => [say(CART, day(c) ? by(c, { vikram: 'Subedar sahib. You still walk as if the road owed you money.' }, 'If you want something carried, I carry. If you want something said, ask Karim. He charges less for it.') : 'I am going up to my brother\'s tonight. He lives higher. There is no reason. I just like to visit him.', { emotion: 'neutral', gesture: 'talkRelaxed' })],
  teaman: (c) => [
    say(TEA, day(c) ? 'Two kinds of people come here. Those who sit down, and those from the works. Them I give paper cups.' : 'I am shutting. I do not know why. My cat has gone up on the roof, and she never does anything without a reason.', { emotion: 'neutral', gesture: 'talkRelaxed' }),
    ...when(day(c), say(TEA, 'They tip well. That is what I do not like. Nobody tips for road maintenance.', { emotion: 'concerned', strength: 0.4, gesture: 'talk' })),
  ],
  padma: (c) => [
    say(PADMA, day(c) ? 'I have thirty pupils and forty-one guests. We are doing fractions. Everybody has an opinion about how to divide a goat.' : c.story?.decided('shelter') === 'school' ? 'The stoves are lit. I have taken down the map of the world, because it falls on people.' : 'The hall is swept. If they come back in the night, for any reason, that door is not locked. It never has been.', { emotion: 'neutral', gesture: 'talkRelaxed' }),
    ...when(day(c), say(PADMA, 'A child asked me whether a letter can lie. I said no, only the person who writes it. She asked me how you can tell. If you find out, come back and say it to the class.', { emotion: 'concerned', strength: 0.5, gesture: 'talk', reaction: 'concerned' })),
  ],
  tara: (c) => [
    say(TARA, day(c) ? 'If it bleeds, sit. If it only hurts, stand. If you want to talk about Sonapani, my grandfather is in the school yard, and he is better at it.' : c.story?.decided('depot') === 'fought' ? 'I have two men in the corridor who say that they fell off a lorry. Both of them. Off the same lorry.' : 'I stay open. When it rains like this, somebody always falls off something.', { emotion: day(c) ? 'focused' : 'concerned', gesture: 'talkFirm' }),
    ...when(day(c) && !knows(c, 'grey_cough'), say(TARA, 'You may look at the book. The names I have covered. The coughs I have not.', { emotion: 'concerned', strength: 0.5, gesture: 'present' })),
  ],
  karim: (c) => [
    say(KARIM, day(c) ? 'Rope, lamp oil, sweets, torch batteries. For the army I also have patience, but it is running out.' : 'We are closed. For you we are a little bit open.', { emotion: 'neutral', gesture: 'present' }),
    ...when(day(c) && !knows(c, 'bread_sixty'), say(KARIM, 'You want to know something, I can see that. I do not talk about customers. I will go and count the soap now. The book is open on the counter, and I am a slow counter.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' })),
  ],
  balbir: (c) => {
    const s = c.story; if (s?.did('balbir_heard')) return [say(BALBIR, day(c) ? 'Three flashes. And you did not get it from me. You got it from the way I looked at my shoes.' : 'My two buses are full of diesel. I have turned them round to face uphill. A man may park as he likes.', { emotion: 'neutral', gesture: 'talkRelaxed' })];
    return [
      say(BALBIR, by(c, { vikram: 'Rawat sahib! You have got old. No, do not say it, I have a mirror.' }, 'The bus to Sonapani? Tonight at nine. That one was written on the board by somebody who has never driven it in the rain.'), { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' }),
      say(BALBIR, 'I drove some of them down, you know. The people. My cousin and I, and two from the works. We were told that a hillside was coming. I had a boy asleep on my knees all the way. He still has my cap.', { emotion: 'sad', strength: 0.4, gesture: 'talk', reaction: 'concerned', choices: [
        pick('Why do all the lorries slow down on the works road?', { event: 'balbir_heard', intel: 'three_flashes' }, say(BALBIR, 'There is a chain. You flash your lamps three times, and it goes down. Because of thieves, they say. I have driven up there for nineteen years. There is nothing to steal but the view.', { emotion: 'neutral', gesture: 'talk2' }), say(BALBIR, 'The ones who drive for them now are ordinary people. My cousin is one. If you meet him, tell him that his mother is waiting with the food. He will do a good deal for that sentence.', { emotion: 'concerned', gesture: 'talkRelaxed' })),
        pick('Did nobody ask who had signed the order?', { event: 'balbir_heard', intel: 'three_flashes' }, say(BALBIR, 'I asked. They showed me a stamp. A stamp is what you get instead of an answer.', { emotion: 'angry', strength: 0.4 }), say(BALBIR, 'And now I wait for three flashes from a man I cannot see, and a chain goes down, and I drive cement up a mountain in the dark. My cousin still does it. He has a daughter at college. Tell him to come home, if you see him. His mother has cooked.', { emotion: 'concerned', gesture: 'talkRelaxed' })),
      ] }),
    ];
  },
  sentry: (c) => [say(SENTRY, day(c) ? 'Four days I have guarded two buses, sir. They have not tried anything.' : c.story?.did('road_gone') ? 'I heard it go, sir. I was looking at that road, and then I was looking at a river.' : 'Nobody has gone down since six, sir. Nobody has come up, either. It is a very quiet road.', { emotion: day(c) ? 'neutral' : 'concerned', gesture: 'talkRelaxed' })],
  suri: (c) => {
    const s = c.story; if (s?.did('suri_met')) return [say(SURI, 'I have a great deal of paper to put into boxes. You will forgive me if I go on with it.', { emotion: 'neutral', gesture: 'talkRelaxed' })];
    return [
      say(SURI, 'Good afternoon. Nikhil Suri, Saral Headworks. We are neighbours, in a way. I have been meaning to bring your post some mangoes.', { emotion: 'confident', strength: 0.4, gesture: 'present', reaction: 'focused' }),
      say(SURI, 'Is there something that I can help you with? We are only maintaining the road.', { emotion: 'neutral', gesture: 'talkRelaxed', choices: [
        pick('You certified a plug in 2011. Has anybody been in to look at it since?', { event: 'suri_met', intel: 'paid_friday' }, say(SURI, 'My father signed that certificate. He was the most careful man I have ever known. It has held for fifteen years.', { emotion: 'concerned', strength: 0.5 }), say(SURI, 'I have six hundred people who are paid on Friday. Tell me which of them you would like to telephone, and I will give you the number.', { emotion: 'angry', strength: 0.35, gesture: 'talkFirm', reaction: 'angry' })),
        pick(knows(c, 'saral_gate') ? 'The lock on your gate in Gallery One is new. The gate is from 2011.' : 'Your lorries carry a lot of cement for a road that has no cement in it.', { event: 'suri_met', intel: 'paid_friday' }, say(SURI, 'You have been very thorough.', { emotion: 'surprised', strength: 0.4, gesture: 'listen' }), say(SURI, 'I have six hundred people who are paid on Friday. If something is wrong, I can put it right, quietly, by Friday. If somebody shouts, I can put nothing right at all. I would like you to think about the difference.', { emotion: 'concerned', gesture: 'talkFirm', reaction: 'focused' })),
        pick('There is a lake above your works, and there are people below them.', { event: 'suri_met', intel: 'paid_friday' }, say(SURI, 'I drive past it every morning. I look at it every morning. Do you believe that I do not?', { emotion: 'sad', strength: 0.5, gesture: 'talkNervous' }), say(SURI, 'I have six hundred people who are paid on Friday, and one plug, and it will be stronger by the end of the week than it has ever been. That is what I can do. What can you do?', { emotion: 'concerned', gesture: 'talkFirm', reaction: 'concerned' })),
      ] }),
    ];
  },

  // --- after dark -----------------------------------------------------------------------------------------------------
  yard_gate: (c) => {
    const s = c.story, who = c.playerName, paper = canOrder(s), list = canCite(s);
    return [
      say(who, by(c, { rohan: 'Hello, the gate! It is the army. It is only a little bit of the army.', vikram: 'You at the gate. You have been standing in that puddle for an hour. There is a dry place half a metre to your left.', nandita: 'Good evening. I am here about the paperwork. I am told that you have some.' }, 'You at the gate. I am going to stay where I am, and you are going to stay where you are, and we will talk.'), { emotion: 'focused', effect: { parley: ['depot', 'listen'] } }),
      say(GATE, 'The yard is shut. We are moving. If you want something, write to the office.', { emotion: 'neutral', choices: [
        pick('I have a movement order for the river road tonight, with a colonel\'s name on it. Your lorries are in the way of it.', { parley: ['depot', paper ? 'agree' : 'refuse'] }, ...(paper ? [say(GATE, 'Hold it up to the lamp. That is a real one. That is a real signature. The others we get always have the same one.', { emotion: 'surprised' }), say(who, 'Then you know what it is worth. You are to be off this road by nine.', { emotion: 'determined' }), say(GATE, 'They told us twelve. I would sooner have nine, if I am honest. Hey! Leave the rest! We are going!', { emotion: 'confident', strength: 0.4 })] : [say(GATE, 'Then show me. No? They said that somebody would come and say that he had a paper.', { emotion: 'angry', strength: 0.4 })])),
        pick('Copy four goes to you, copy one stays with us. We are here to compare them.', { parley: ['depot', list ? 'agree' : 'refuse'] }, ...(list ? [say(GATE, 'The carbon copies? Now? At night?', { emotion: 'surprised' }), say(who, 'They have hung on a wall in the block office for fifteen years, with your company\'s name on them. By tomorrow a good many people will want to compare. Would you like to be standing here when they do?', { emotion: 'determined' }), say(GATE, 'I guard a gate. I have never copied anything in my life. Boys! Engines! We were never here!', { emotion: 'concerned', strength: 0.7 })] : [say(GATE, 'I do not know anything about copies. And I do not think that you do.', { emotion: 'focused' })])),
        pick('Never mind. It is raining. Good night.', { parley: ['depot', 'refuse'] }, say(GATE, 'Good night, he says. You two, go and see where he goes.', { emotion: 'concerned' })),
      ] }),
    ];
  },
  cut_call: (c) => {
    const s = c.story, who = c.playerName, cousin = canTurn(s), face = knownFace(c), V = c.player === 'vikram' ? who : nameOf(c, 'vikram') ?? who;
    return [
      say(who, by(c, { vikram: 'You with the lorry. Turn that lamp down, you are blinding the river.', rohan: 'Hello! There are forty-one people behind me and one of them needs the toilet. Can we talk?' }, 'You at the lorry. Nobody here is going to run at you. I want to talk to whoever drives that thing.'), { emotion: 'focused', effect: { parley: ['river_road', 'listen'] } }),
      say(DRIVER, 'The road is shut until midnight. I do not know why. Do not ask me why.', { emotion: 'concerned', choices: [
        pick('Your cousin Balbir says that your mother is waiting with the food.', { parley: ['river_road', cousin ? 'agree' : 'refuse'] }, ...(cousin ? [say(DRIVER, 'He said that? He is at the bus stand? What did she cook?', { emotion: 'surprised' }), say(who, 'You drove these people down from Sonapani. They are behind that bend. The boy still has Balbir\'s cap.', { emotion: 'neutral' }), say(DRIVER, 'Those are the same people? Nobody told me that it was the same people. Get in, lad. We are moving this thing. And you with the rifle, you can walk.', { emotion: 'angry', strength: 0.5 })] : [say(DRIVER, 'I have four cousins, and none of them is called what you think. Go back.', { emotion: 'concerned' })])),
        ...(c.player === 'vikram' || beside(c, 'vikram') ? [pick(c.player === 'vikram' ? 'It is Rawat. You drove me to my mother\'s funeral.' : 'There is somebody here whom you know. Subedar, say something.', { parley: ['river_road', face ? 'agree' : 'refuse'] }, ...(face ? [say(V, c.player === 'vikram' ? 'You did not take any money for it. I have not forgotten that, and I have not forgotten your number plate.' : 'It is Rawat. You drove me to my mother\'s funeral, and you took no money for it.', { emotion: 'neutral' }), say(DRIVER, 'Rawat sahib? What are you doing out there in the wet?', { emotion: 'surprised' }), say(V, 'I am bringing Sonapani to bed. You are standing on the stairs.', { emotion: 'confident', strength: 0.4 }), say(MATE, 'Uncle, that is the lady with the blankets. I carried her mother. What are we doing here?', { emotion: 'concerned' }), say(DRIVER, 'What we should have been doing an hour ago. Start her up.', { emotion: 'determined' })] : [say(DRIVER, 'We heard shots from the yard, sahib. My nephew loads boxes in that yard. Do not come any closer.', { emotion: 'angry', strength: 0.6 })]))] : []),
        pick('Move the lorry. That is an order.', { parley: ['river_road', 'refuse'] }, say(DRIVER, 'Whose? I have had three different ones today.', { emotion: 'angry', strength: 0.4 })),
      ] }),
    ];
  },
  lepcha: (c) => {
    const s = c.story, who = c.playerName; if (s?.decided('lepcha')) return [say(LEPCHA, s.decided('lepcha') === 'freed' ? 'I have slept for an hour in a room with a window. I had forgotten how much one looks out of them.' : 'Go. I am not going anywhere. That is rather the point of the bolt.', { emotion: 'neutral', gesture: 'talkRelaxed' })];
    return [
      say(LEPCHA, 'If that is the bread, you are early. If it is not the bread, please close the door, there is a draught.', { emotion: 'neutral', strength: 0.5, gesture: 'talkRelaxed', reaction: 'surprised' }),
      say(who, by(c, { rohan: 'Sir? Captain Lepcha? Sir, it is Rohan Deshmukh. You taught me to read a map. You said that I was the worst you had ever had.', vikram: 'Captain sahib. You have got thin. They have been feeding you on conversation.' }, 'Captain Lepcha. Kestrel. We have been following you for a week.'), { emotion: 'surprised', gesture: 'talk' }),
      say(LEPCHA, by(c, { rohan: 'You were. And you have found me, so I take it back. Meher and Arvind, are they well?', vikram: 'Rawat. Then it is all right. I was beginning to think that they would send somebody young. Meher and Arvind?' }, 'Then you have seen where we were. Meher and Arvind stayed up there. Are they well?'), { emotion: 'concerned', strength: 0.6, gesture: 'talk', reaction: 'focused' }),
      say(LEPCHA, 'I came down to telephone. I walked into an office and asked for the telephone, and a very polite man said that of course I might use it, and closed the door behind me. Eleven days. I have had time to write my report. Company stationery. It seemed only fair.', { emotion: 'confident', strength: 0.4, gesture: 'present', choices: [
        pick('Get your papers. You are coming with us, now.', { event: 'lepcha_freed', decide: { lepcha: 'freed' }, intel: ['kestrel_report', 'apples'] }, say(LEPCHA, 'Eleven sheets, numbered. Take them. If only one of us gets past that gate, it should be the one that can be photocopied.', { emotion: 'determined', gesture: 'present' }), say(LEPCHA, 'And be kind to the boy outside. He gave me half his bread, every day, and thought that I did not notice which half.', { emotion: 'neutral', strength: 0.4, gesture: 'talkRelaxed' })),
        pick('Not yet. If you go missing now, the whole yard wakes up. I will come back for you.', { event: 'lepcha_left', decide: { lepcha: 'left' }, intel: 'apples' }, say(LEPCHA, 'I would say the same, in your place. I would also not enjoy saying it.', { emotion: 'sad', strength: 0.5, gesture: 'listenAccept', reaction: 'concerned' })),
      ] }),
    ];
  },

  // --- things ---------------------------------------------------------------------------------------------------------
  sector_note: () => [note('"To the residents of Sonapani. The lake above the village has been inspected from the air and is stable. Return home: today. Ground survey: planned."'), note('The survey has a date. It is eleven days from now. Somebody has underlined "today" with a school crayon, and written beside it: WHO WENT UP?')],
  dinner_board: () => [note('Three meals a day, forty-one portions, in chalk. Under it a rule about goats, which must have had a reason.')],
  shop_ledger: () => [note('Bread, sixty loaves, daily, since the second week of June. Paid in cash, by the works. They told the block office that there is a night watchman up there, and a dog.'), note('One line is different. "Cold store, 1 loaf." Every day, for eleven days. What does a cold store want with bread?')],
  clinic_register: () => [note('The names are covered with a strip of paper. "Cough, grey. Cough, grey. Cough, grey, blood. Occupation: road maintenance." Fourteen times in five weeks.'), note('Nobody gets that from a road. You get it from stone, indoors.')],
  office_list: () => [note('"Movement orders, convoys and escorts. Distribution. 1: Sector. 2: Post commanders. 3: Block office. 4: Contractor, transport, to keep the road clear."'), note('The sheet has hung here so long that the wall behind it is a different colour. Nobody listened in on you. Nobody was bought. You sent it to them yourselves, every week, with a stamp.', { effect: { event: 'list_found' } })],
  bus_times: () => [note('Everything to Kuhasa is suspended. Below it, in fresh paint: SONAPANI, TODAY, 21:00. Forty-one seats. Nobody has asked the forty-one.')],
  pier_mark: (c) => (c.objective === 'm4_river' || c.story?.did('pier_read') ? [
    note('You hold the torch over the side. This afternoon the water stood at the fourth line. It is a hand\'s width below the fifth.'), note('The rain has not stopped. It is running down your neck. And the river is falling.', { effect: { event: 'pier_read', intel: ['river_drop', 'pier_marks'] } }),
  ] : [note('Lines of paint, one above the other, each with a year. Sixty years of high water, kept by somebody with a steady hand.'), note('The highest is October 2006. The very lowest is October 2006 as well. The day before.', { effect: { intel: 'pier_marks' } })]),
  depot_book: (c) => [
    note('Delivery book, Saral Headworks. "Pant, Ishwar, for the crest: one load." His signature is as neat as print. He asked for exactly that, and he got it.'),
    note(`On the next line the same goods again. The same quantity. "Gallery One, behind the gate." Signed: N. Suri.${knowsGallery(c.story!) ? ' Gallery One lies beside the gallery that nobody admits to.' : ''}`, { emotion: 'surprised' }),
    say(c.playerName, by(c, { rohan: 'He asked for one. There are two. Does he know that there are two? He does not, does he.', vikram: 'One load to open the lake, and one to shut the tunnel. In the same hill, in the same week. God help whoever is standing between them.', nandita: 'Two loads. Pant has done his sums for one. Every number in that gauge room is wrong, and he does not know it.' }, 'Two. He planned for one. He has checked every figure up there twice, and nobody has told him that there is a second one in the hill.'), { emotion: 'concerned', effect: { event: 'book_read' } }),
  ],
  depot_boxes: () => [note('Delivery notes, to be burned. On the back of some of them somebody has written, small and very straight. "Day 4. No contact. They are civil. The bread is good."')],
  cold_sign: () => [note('COLD STORE. APPLES ONLY. There is a bolt on the outside. It has been oiled. On the step stands a tin plate, washed up.', { effect: { intel: 'apples' } })],
  cold_empty: () => [note('A blanket, folded into a square. A plate. Nobody is here any more.'), note('They took him with them on the last lorry. On the wall somebody has scratched one line for each day. There is one for today.')],
};

// --- longer passages --------------------------------------------------------------------------------------------------------------------------------
/** Tea first. She is kind, and she is never quite answering. */
function tea(c: DialogueContext): DialogueLine[] {
  const s = c.story, O = c.officerName, player = c.player === 'nandita';
  return [
    say(SANYAL, by(c, { aditya: 'Captain. You take two sugars and you pretend that it is one. Sit. Tell me what frightened you up there.', nandita: 'Nandita. Your reports have got shorter, and so has your hair. One of those is my fault. Sit. Tell me what frightened you up there.', rohan: 'Lieutenant Deshmukh. You have not eaten since yesterday, and you are about to tell me that you have. Sit. What frightened you up there?', vikram: 'Subedar Rawat. I have read your file. It is mostly a list of people whom you brought home. Sit, please. What frightened you up there?' }, ''), { emotion: 'confident', strength: 0.5, gesture: 'present', reaction: 'surprised' }),
    ...(player ? [say(c.playerName, 'You do that with everybody. You did it to me for three years.', { emotion: 'neutral', gesture: 'talk' }), say(SANYAL, 'And you wrote the best reports in the building, so I will not apologise.', { emotion: 'confident', strength: 0.5, gesture: 'talkRelaxed' })] : c.officer === 'nandita' ? [say(O, 'She does that. She did it to me for three years.', { emotion: 'neutral', gesture: 'talk' }), say(SANYAL, 'And you wrote the best reports in the building, so I will not apologise.', { emotion: 'confident', strength: 0.5, gesture: 'talkRelaxed' })] : []),
    say(SANYAL, 'Well?', { emotion: 'neutral', gesture: 'listen', choices: [
      pick('A door with seven names beside it.', { event: 'sanyal_tea' }, say(SANYAL, 'Yes. I did not know about that until Tuesday. I knew that there was something there that nobody wanted to say. I took that for tact.', { emotion: 'sad', strength: 0.6, gesture: 'talkSad', reaction: 'concerned' })),
      pick('A lake. And how long we have known about it.', { event: 'sanyal_tea' }, say(SANYAL, 'Two years and one month. I counted this morning, because I was sure that you would.', { emotion: 'concerned', gesture: 'talkRelaxed', reaction: 'surprised' })),
      pick('That everybody up there was telling the truth.', { event: 'sanyal_tea' }, say(SANYAL, 'That is the worst thing that can happen to an officer. With liars one knows where to start.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed', reaction: 'focused' })),
    ] }),
    say(SANYAL, 'Here is the order. The people of Sonapani go home tonight. Two lorries, nine o\'clock, lamps in the windows by morning. A newspaper has asked about an empty village. By the weekend it will not be empty.', { emotion: 'focused', gesture: 'talkFirm', reaction: 'concerned' }),
    say(player || c.officer === 'nandita' ? (player ? c.playerName : O) : O, chief(c, 'And the lake?', c.player === 'nandita' ? 'And the lake?' : 'And the lake, ma\'am?'), { emotion: 'concerned', gesture: 'talk' }),
    say(SANYAL, 'Has been there for twenty years. A survey is planned. It is signed, it is reasonable, and I have read it nine times looking for the sentence that is a lie. There is none. That is what kept me awake.', { emotion: 'concerned', strength: 0.6, gesture: 'talkRelaxed', reaction: 'focused' }),
    say(SANYAL, s?.decided('briefing') === 'guarded' ? 'You told me on the telephone that you were not sure of everything. I noticed. So go and be sure. Look at them, look at the town, and then come back and say yes or no to my face.' : 'I do not want an answer yet. I want you to have looked at them first. Go and eat with them. Then come back, and say yes or no to my face.', { emotion: 'neutral', gesture: 'talkFirm' }),
  ];
}
/** The answer. What is on the table decides what the word "writing" is worth. */
function answer(c: DialogueContext): DialogueLine[] {
  const s = c.story!, O = c.officerName, table = onTheTable(s), N = c.player === 'nandita' ? c.playerName : c.officer === 'nandita' ? O : null;
  return [
    say(SANYAL, 'You have seen them, and you have that look. I used to have it. Go on.', { emotion: 'neutral', gesture: 'listen', reaction: 'focused' }),
    say(SANYAL, 'They go home tonight. Yes, or no?', { emotion: 'focused', gesture: 'talkFirm', choices: [
      pick('Yes. It is an order, and I will see it done properly.', { event: 'order_obeyed', decide: { order: 'obeyed', shelter: 'home' } },
        say(SANYAL, 'Thank you. I will not pretend that it is a small thing. I will sign for the lorries.', { emotion: 'sad', strength: 0.5, gesture: 'listenAccept', reaction: 'concerned' }),
        say(O, chief(c, 'You heard what she said about the sentence. There is none that is a lie. That does not make it true.', 'Then we do it as well as it can be done. Every name, every blanket. I would have given that order myself, a week ago.'), { emotion: 'concerned', gesture: 'talk' })),
      pick('No. I am not putting them back under that lake.', { event: 'order_refused', decide: { order: 'refused' } },
        say(SANYAL, 'Then I have to write down that you said that, and the time. Fourteen fifty.', { emotion: 'sad', strength: 0.6, gesture: 'talkSad', reaction: 'determined' }),
        say(SANYAL, 'I cannot help you after this. I am not angry. I would like you to know that I looked for a way to be angry with you, and there was none.', { emotion: 'sad', strength: 0.6, gesture: 'talkRelaxed' })),
      pick('Ask me in writing. What it is for, who knew about the lake, and your name under it.', { event: 'order_written', decide: { order: 'in_writing' } },
        ...(table === 'originals' ? [note('You put the three warnings on the table between the cups. They are stamped. They are real, and they are still a little damp.')] : table === 'witness' ? [say(O, chief(c, 'Havildar Dar is in the clinic at Kuhasa. You have spoken to him, ma\'am. He told you what he saw, and you wrote it down. I have your copy.', 'You have heard Havildar Dar with your own ears, ma\'am. He is not a rumour.'), { emotion: 'determined', gesture: 'present' })] : []),
        ...(N ? [say(SANYAL, 'I took one page, to give a tired man a week. That is all I did.', { emotion: 'sad', strength: 0.6, gesture: 'talkNervous' }), say(N, 'You taught me that the missing page is the report.', { emotion: 'determined', strength: 0.6, gesture: 'talk' }), say(SANYAL, 'I did, didn\'t I. I was hoping that you had forgotten one lesson.', { emotion: 'sad', strength: 0.5, gesture: 'talkRelaxed', reaction: 'sad' })] : [say(SANYAL, 'I took one page out of a log, to give a tired man a week. That is all I did. It looks different when somebody asks for it in ink.', { emotion: 'sad', strength: 0.6, gesture: 'talkNervous', reaction: 'focused' })]),
        ...(table ? [say(SANYAL, 'Give me the pen. "For the reassurance of the press." There. "In knowledge of three written warnings." There. That is my name, under the word lake.', { emotion: 'determined', gesture: 'talkFirm', reaction: 'surprised' }), say(SANYAL, 'They stay out of that valley. I shall be on the telephone all night, and for once I will be the one who asks. Go. Before I remember my pension.', { emotion: 'confident', strength: 0.5, gesture: 'listenAccept' })]
          : [say(SANYAL, 'I can write that they stay in Devgarh until the matter is clarified. I can put my name to that. I may not write the word lake. I have no paper that says it, and neither have you.', { emotion: 'concerned', gesture: 'talkFirm', reaction: 'concerned' }), say(SANYAL, 'Take it. It is worth one night. After that it depends on what you can show me.', { emotion: 'sad', strength: 0.4, gesture: 'present' })])),
    ] }),
  ];
}
function after(c: DialogueContext): DialogueLine[] {
  const s = c.story, o = s?.decided('order'); if (!s || !o) return [say(SANYAL, 'You have not eaten with them yet. I can smell it. Go on. It is lentils.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' })];
  const at = stance(s); return [say(SANYAL, at === 'ally' ? 'I have woken a general. He was very polite, and so was I, and we both understood that it was not a polite conversation.' : at === 'against' ? 'I have to report that I have not seen you. So please do not stand there.' : o === 'obeyed' ? 'The lorries are fuelled. I have put a sweet into every blanket. I know what that is worth. You need not tell me.' : 'One night, on my signature. Use it.', { emotion: at === 'ally' ? 'determined' : 'sad', strength: 0.5, gesture: 'talkRelaxed' })];
}
/** Forty-one people, and the old man who came down to count them himself. */
function meet(c: DialogueContext): DialogueLine[] {
  const s = c.story, kept = s?.did('word_kept'), aimed = s?.did('aimed_at_elder') && !s.did('made_peace');
  return [
    say(ELDER, aimed ? 'I know you. You had something in your hand, the last time. Today you may have a plate.' : kept ? 'There you are. You told me forty-one, and I believed you, and I still came down to count. Do not take it badly. I am old.' : by(c, { vikram: 'Vikram. You have let your hair go grey, and you did not ask anybody. Sit.' }, 'You were at my fire. Now you are at theirs. It is the same pot.'), { emotion: aimed ? 'concerned' : 'neutral', gesture: 'talkRelaxed', reaction: 'focused' }),
    say(CHILD, 'Forty. And me!', { emotion: 'confident' }),
    say(ELDER, 'Forty-one. She is not really my granddaughter. Everybody under ten is.', { emotion: 'confident', strength: 0.4, gesture: 'talk' }),
    ...(c.player === 'rohan' || beside(c, 'rohan') ? [say(c.player === 'rohan' ? c.playerName : nameOf(c, 'rohan')!, 'I got forty. I counted three times.', { emotion: 'surprised', strength: 0.5 }), say(ELDER, 'Because you counted heads. Count voices.', { emotion: 'neutral', gesture: 'talkFirm' })] : []),
    say(BLANKETS, 'We have heard that there is a new letter. The first letter was a lie, and it was kind. What is this one?', { emotion: 'concerned', gesture: 'talkFirm', reaction: 'concerned', choices: [
      pick('This one is true. I do not think that it is kind.', { event: 'elder_met', trust: { elder: 6 } }, say(ELDER, 'Well. That is new. Nobody in a uniform has ever put it to me in that order.', { emotion: 'surprised', strength: 0.4, gesture: 'listenAccept' })),
      pick('I have not answered it yet. I wanted to see you first.', { event: 'elder_met', trust: { elder: 4 } }, say(ELDER, 'You are seeing us. We are the ones with the lentils. Look as long as you want.', { emotion: 'neutral', gesture: 'present' })),
      pick('That is for Lt Col Sanyal to say.', { event: 'elder_met', trust: { elder: -4 } }, say(BLANKETS, 'She said that it was for you to say.', { emotion: 'angry', strength: 0.4, gesture: 'talkNervous' })),
    ] }),
    say(ELDER, 'My house has a crack in the north wall. It was a hair in spring. Now I can put a coin in. I have not told them. I am telling you.', { emotion: 'concerned', strength: 0.5, gesture: 'talk', reaction: 'concerned' }),
  ];
}
/** Where they sleep, and how much of it they are told. */
function tell(c: DialogueContext): DialogueLine[] {
  const s = c.story!, home = s.decided('order') === 'obeyed', V = beside(c, 'vikram') ? nameOf(c, 'vikram') : null, A = nameOf(c, 'aditya');
  return [
    say(ELDER, 'You were in there for a long time. That is either good or bad.', { emotion: 'neutral', gesture: 'listen', reaction: 'focused' }),
    ...(home ? [
      say(c.playerName, 'You are going home tonight. The lorries leave at nine.', { emotion: 'neutral', gesture: 'talk' }), say(BLANKETS, 'Home. Just like that. Did somebody go up and look?', { emotion: 'surprised', gesture: 'talkNervous' }),
      ...(V ? [say(V, 'No. Nobody went up and looked. I want that to be said in front of them.', { emotion: 'angry', strength: 0.6, gesture: 'talkFirm', reaction: 'surprised' }), ...(A ? [say(A, 'Subedar.', { emotion: 'concerned', gesture: 'talk' }), say(V, 'Sir. I have carried people down from there once. I will carry them up, if I am told to. I will not be told that it is nothing.', { emotion: 'angry', strength: 0.5, gesture: 'talkFirm' })] : [])] : []),
    ] : [
      say(c.playerName, 'You are not going back. Not tonight, and not until somebody has stood on that lake and told me what it is doing.', { emotion: 'determined', gesture: 'talkFirm' }), say(BLANKETS, 'And where do we sleep? The sawmill has holes in the roof that you could throw a dog through.', { emotion: 'concerned', gesture: 'talk', choices: [
        pick('In the school. Two stoves, a sound roof, and it is dry.', { decide: { shelter: 'school' } }, say(PADMA, 'I will move the desks. The river is a hundred metres from my door, you know that.', { emotion: 'concerned', strength: 0.4, gesture: 'talkRelaxed' })),
        pick('Up on the threshing floors. It is cold, and it is as high as this town goes.', { decide: { shelter: 'ridge' } }, say(ELDER, 'In this rain, at night. The old ones will curse you.', { emotion: 'concerned', gesture: 'talk' }), say(ELDER, 'My grandfather threshed up there. He used to say that the floor is where you put what you cannot afford to lose.', { emotion: 'neutral', gesture: 'listenAccept' })),
      ] }),
    ]),
    say(ELDER, 'And why? You need not make it pretty. But tell them something. They have been looking at that door for an hour.', { emotion: 'concerned', gesture: 'talkFirm', reaction: 'focused', choices: [
      pick('There is a lake above your valley, and a wall that may not hold. The man who lied to you was right about the danger.', { event: 'people_told', decide: { truth: 'told' } },
        say(BLANKETS, 'So the kind one was the liar, and he was right. And the honest ones wanted us back up there.', { emotion: 'angry', strength: 0.6, gesture: 'talkFirm', reaction: 'sad' }), say(CART, 'What do we listen for? If it comes. What does it sound like?', { emotion: 'concerned', gesture: 'talkNervous' }), say(GRANNY, 'Like nothing. It sounds like nothing. That is when you go.', { emotion: 'determined', gesture: 'talkFirm' }), say(ELDER, 'Then we know. Shoes stay on. Whoever is afraid may say so. I will start. I am.', { emotion: 'determined', gesture: 'listenAccept' })),
      pick('It is a precaution. A few days, no more. There is no reason to be afraid.', { event: 'people_calmed', decide: { truth: 'calmed' } },
        say(ELDER, 'Hm. "A few days." The last one said that too. He had better shoes.', { emotion: 'concerned', strength: 0.5, gesture: 'listenDeny', reaction: 'concerned' }), say(BLANKETS, 'Leave it, Dhanraj. The children have stopped crying. I will take a few days.', { emotion: 'sad', strength: 0.4, gesture: 'talkRelaxed' }), say(CHILD, 'Why does he look at the ground when he says it?', { emotion: 'neutral' })),
    ] }),
    say(ELDER, 'We go back to the sawmill and pack. It does not take long. Fetch us there when it is dark.', { emotion: 'neutral', gesture: 'talkRelaxed' }),
    ...tonight(c),
  ];
}
/** What the squad has seen from the yard in the meantime. */
function tonight(c: DialogueContext): DialogueLine[] {
  const who = c.fourth === 'aditya' ? c.fourthName! : c.squadName, smoke = c.fourth === 'aditya' ? 'There is smoke at the river, below the bus stand. That is the works company, burning paper. Two lorries have backed up to the office door. Whatever they wrote down this summer will be gone by midnight.' : mate(c, 'Somebody is burning paper, down at the works yard. I can smell it. Wood smells honest. Two lorries at the door. Whatever is written down there will be ash by midnight.', 'The works company is burning its files. In the rain! Two lorries at the door. If there is something in that office, we have until midnight.');
  return [say(who, smoke, { emotion: 'determined', gesture: 'talk2', reaction: 'determined' })];
}
/** At the sawmill, with the bundles tied. */
function fetch(c: DialogueContext): DialogueLine[] {
  const s = c.story!, R = c.player === 'rohan' ? c.playerName : nameOf(c, 'rohan') ?? c.playerName, to = s.decided('shelter');
  return [
    say(ELDER, s.did('gunfire') || s.decided('depot') === 'fought' ? 'We heard it. I told them that it was a lorry with a bad engine. They were polite about it.' : 'You are wet. Good. Then we are all the same.', { emotion: s.decided('depot') === 'fought' ? 'concerned' : 'neutral', gesture: 'talkRelaxed', reaction: 'focused' }),
    say(R, 'Forty-one. I have counted twice. One of them is a goat\'s blanket. Forty.', { emotion: 'focused', gesture: 'talk' }), say(CHILD, 'And me.', { emotion: 'confident' }), say(R, 'Forty-one. Thank you. I will need you to do that every hour.', { emotion: 'confident', strength: 0.5, gesture: 'listenAccept' }),
    say(CART, 'There is a lorry across the road, down in the cut. It came half an hour ago. It is not broken down. They have lit a lamp and sat down.', { emotion: 'concerned', gesture: 'talkNervous', reaction: 'concerned' }),
    say(ELDER, `We will come as far as the bend and wait behind the stones. When you say so, we walk. ${to === 'home' ? 'The lorries for home are on the other side of it.' : to === 'ridge' ? 'It is a long way up to the floors, for old legs.' : 'The school has stoves. I have promised them the stoves.'} There is the terrace path too, behind the shed. It is steep. But nobody ever shut that one.`, { emotion: 'determined', gesture: 'talkFirm', effect: { event: 'people_fetched' } }),
  ];
}
/** Who stays. */
function settle(c: DialogueContext): DialogueLine[] {
  const s = c.story!, to = s.decided('shelter'), fought = s.decided('river_road') === 'fought', name = (id: 'squad' | 'fourth') => (id === 'squad' ? c.squadName : c.fourthName!), first = (id: 'squad' | 'fourth') => getCharacter(c[id]!).name.split(' ')[0];
  const go = (id: 'squad' | 'fourth') => pick(`${first(id)} stays with them.`, { event: 'guard_named', decide: { guard: c[id] as 'aditya' | 'rohan' | 'vikram' } }, say(name(id), { rohan: to === 'home' ? 'Me? Up there with them? By myself? Yes. Yes, of course. I will ring in every hour, and I will count voices.' : 'Me? In charge? Of all of them? Yes. All right. I am not going to ask whether you are sure, in case you are not.', vikram: to === 'home' ? 'Then I am going home as well. I had hoped for better weather. I will keep them near the stairs and I will keep them awake.' : 'Good. My knees thank you. I know all their names and most of their secrets. Nobody will get lost.', aditya: to === 'home' ? 'I will go with them. I signed for a valley without reading what was in it. I can at least sit in it.' : 'I will stay. It is the first post I have been given this week where I know exactly what has to be brought through the night.' }[c[id] as 'aditya' | 'rohan' | 'vikram'], { emotion: 'determined', gesture: 'talkFirm', reaction: 'focused' }));
  return [
    say(ELDER, fought ? 'They have stopped shaking. The little ones asked me whether that was the hillside. I said yes. God forgive me, I said that it was only the hillside.' : to === 'home' ? 'Everybody is on. Forty-one, and the goat. They are very quiet. I would sooner that they complained.' : to === 'ridge' ? 'Well, we are up. My back has died, and nobody has fallen. You can see every lamp in the town from here. It is like being rich.' : 'They are asleep already, half of them. It is the stoves. A warm floor is a kind of lie as well, but I like it.', { emotion: fought ? 'sad' : 'neutral', gesture: 'talkRelaxed', reaction: fought ? 'sad' : 'focused' }),
    say(BLANKETS, 'And now you go off somewhere, and we read in the newspaper how it ended. Or does somebody stay?', { emotion: 'concerned', gesture: 'talk', choices: [
      go('squad'), go('fourth'),
      pick('I cannot spare anybody. I am sorry.', { event: 'left_alone', decide: { guard: 'nobody' } }, say(ELDER, 'No. I thought not. Then I will do the counting. I have a helper.', { emotion: 'sad', strength: 0.5, gesture: 'listenAccept', reaction: 'sad' })),
    ] }),
    say(ELDER, 'Listen. No, listen. Do you hear the river? It has been shouting at us for four days. When did it stop?', { emotion: 'concerned', strength: 0.7, gesture: 'talkNervous', reaction: 'surprised' }),
  ];
}
function closing(c: DialogueContext): DialogueLine[] {
  const s = c.story!, O = c.officerName, at = stance(s), g = s.decided('guard');
  return [
    say(O, chief(c, 'That was the road. The whole bend below the works track. Harpreet Sodhi was looking at it. He says that it did not even make much of a fuss.', 'The road has gone. Forty metres, below the works track. Nobody was on it. I have asked three times, and nobody was on it.'), { emotion: 'concerned', strength: 0.7, gesture: 'talk', reaction: 'concerned' }),
    say(O, chief(c, 'A hand\'s width in an hour. While it rains. There is only one way that a river does that.', 'It is raining, and it is falling. I am not an engineer. I do not need to be.'), { emotion: 'determined', gesture: 'talk2' }),
    say(c.playerName, by(c, { vikram: 'Something up there is holding its breath.', rohan: 'It is being held back. Something has slipped into it, up there, and it is holding it back.', nandita: 'Something has come down across the outflow. It is filling up behind it. This is what 2006 looked like, the day before.' }, 'Something is holding it back. It is what the old woman said. First it goes quiet.'), { emotion: 'focused', gesture: 'talk' }),
    say(O, at === 'ally' ? 'Sanyal has got the district out of bed. They will wake the lower villages one by one, by telephone. It will take until morning. She says that we should not wait for her.' : at === 'against' ? 'Sector does not answer us any more. Not by accident. As far as the net is concerned, we are not here.' : 'Sanyal has passed it on. "Noted." I have come to hate that word. She said that she was sorry, and I think that it was true.', { emotion: at === 'ally' ? 'confident' : 'angry', strength: 0.5, gesture: 'talkRelaxed', reaction: 'focused' }),
    say(O, chief(c, 'Two loads in one hill, a lake on top of them, and a man with a stopwatch who thinks that there is only one. Nobody can get up here from below any more. So it is us.', 'Pant has a plan for one charge, and there are two in the hill. No relief can reach us. So there is no choosing any more who goes.'), { emotion: 'determined', gesture: 'talkFirm', reaction: 'determined' }),
    ...when(g && g !== 'nobody', say(O, g === 'rohan' ? 'Rohan has asked me for a second torch and a list of names. I think that he has grown two centimetres.' : g === 'vikram' ? 'Vikram is telling them a story about a bear. It has been going on for half an hour, and nobody is looking at the river.' : 'Aditya has read them the whole situation, twice. They liked the second time better.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' })),
    say(c.playerName, by(c, { vikram: 'There is a stair up there that people used before there was a road. I was hoping never to show it to anybody.', rohan: 'Then we go up. Now, before I think about it.' }, 'Up, then. Tonight.'), { emotion: 'determined', gesture: 'talkFirm', effect: { event: 'devgarh_left', intel: 'road_cut' } }),
  ];
}
