import type { CharacterId } from '../../game/characters/CharacterData';
import type { IntelId } from '../story/intel';
import { NAMES } from '../story/people';
import type { DialogueChoice, DialogueContext, DialogueLine } from './mission01';

type Extra = Omit<DialogueLine, 'speaker' | 'text'>;
const by = <T,>(ctx: DialogueContext, map: Partial<Record<CharacterId, T>>, or: T) => map[ctx.player] ?? or;
/** The duty officer is one of two people, and they do not speak alike. */
const chief = (c: DialogueContext, nandita: string, aditya: string) => (c.officer === 'aditya' ? aditya : nandita);
const say = (speaker: string, text: string, x: Extra = {}): DialogueLine => ({ speaker, text, ...x });
const note = (text: string, x: Extra = {}): DialogueLine => ({ speaker: 'Observation', text, ...x });
const pick = (label: string, effect: DialogueChoice['effect'], ...reply: DialogueLine[]): DialogueChoice => ({ label, effect, reply });
const knows = (c: DialogueContext, i: IntelId) => !!c.story?.has(i);
const { sanyal: SANYAL, dar: DAR, karan: KARAN, pema: PEMA, gonbo: GONBO } = NAMES, LEAD = 'Man at the door', LINE = 'Voice on the line', TAPE = 'Capt Joseph Lepcha, recorded';

/** Gonbo is family to Dhanraj Negi. What was done in Sonapani decides whether his door opens. */
export const gonboTrusts = (s: DialogueContext['story']) => !!s && !s.did('aimed_at_villager') && (s.did('word_kept') || s.did('made_peace') || (s.decided('elder') === 'promised' && !s.did('aimed_at_elder')));
/** The men at the health post can only be told the truth by somebody who has not shot at their friends, and who can show it. */
export const canPersuade = (s: DialogueContext['story']) => !!s && s.decided('searchers') !== 'fought' && s.decided('sent') !== 'now' && (s.has('search_sheet') || (s.has('calendar') && s.decided('junction') !== 'fought'));

/** Every conversation Mission 02 needs, keyed by interaction target. What people say of their own accord is in living02.ts. */
export const DIALOGUE_02: Record<string, (c: DialogueContext) => DialogueLine[]> = {
  // --- Act 1: the approach -----------------------------------------------------------------------------------------
  officer: (c) => {
    const s = c.story, kept = s?.decided('recording');
    if (c.objective !== 'm2_brief') return [say(c.officerName, chief(c, 'I am here with the vehicle set and a flask. I can hear you. I am not sure who else can.', 'I stay with the vehicle so that there is a vehicle. Go. I hate this part as much as you do.'), { emotion: 'concerned', gesture: 'talkRelaxed' })];
    return [
      say(c.officerName, by(c, { vikram: chief(c, 'Subedar. You did not sleep either. Good, then I need not apologise.', ''), rohan: chief(c, 'Lieutenant. Before anything else: this is not a grave we are going to. It is a camp. Keep it that way in your head.', ''), nandita: chief(c, '', 'You wanted to hear it from the ground. This is the ground. Mind the ice by the wheel.') }, chief(c, 'You are early. I have been early since midnight. Come round this side, out of the wind.', '')), { emotion: 'concerned', gesture: 'talkRelaxed' }),
      kept === 'nobody'
        ? say(c.officerName, chief(c, 'You told me there was nothing on the relay tape. I am going to give you this briefing as if I believed that.', 'You told me the relay tape was empty. We will talk about that when nobody is missing.'), { emotion: 'sad', strength: 0.6, gesture: 'talkFirm', reaction: 'concerned' })
        : say(c.officerName, chief(c, '"They will send someone kind." I have read forty signals tonight looking for a kind person. It is not a word people use on duty.', 'I keep hearing that sentence from the relay. "Someone kind." I have started looking at how people hold a door open.'), { emotion: 'focused', gesture: 'talk2', reaction: 'concerned' }),
      say(c.officerName, chief(c, 'What Sector gives us. Kestrel had a relay camp two kilometres north of here. They sent one message from it, four nights ago at 19:38. Forty-one seconds. Then the camp was struck, and all four moved on.', 'This is what Sector has. A relay camp, two kilometres north. One message, four nights ago, 19:38, forty-one seconds long. After that the camp was struck and all four moved on.'), { emotion: 'focused', gesture: 'talkFirm', reaction: 'focused' }),
      say(c.officerName, chief(c, 'What I have myself. Since ten last night there are two clicks on their frequency, every nine minutes. Dead men do not keep time. Neither do tired ones, not that well.', 'And this I have heard myself. Two clicks on their frequency, every nine minutes, since ten last night. I sat in the vehicle and counted eleven of them.'), { emotion: 'concerned', effect: { intel: 'signal_log' }, reaction: 'surprised', choices: [
        pick('Who told Sector the camp was struck?', undefined, say(c.officerName, chief(c, 'It says "reported". It does not say by whom. I asked for the name and was told, very politely, that it was late.', 'The sheet says "reported". Nobody signs a word like that. I have asked for the name twice.'), { emotion: 'angry', strength: 0.4, gesture: 'talkNervous', reaction: 'focused' })),
        pick('How sure are you of the forty-one seconds?', undefined, say(c.officerName, chief(c, 'Sure of the length. Not of the beginning. It starts on a breath in. People do not press a key and then breathe in.', 'I played it nine times. He sounds as if he is in the middle of something. That may only be me.'), { emotion: 'focused', gesture: 'talk2', reaction: 'focused' })),
        pick('What if we find them?', undefined, say(c.officerName, chief(c, 'Then you listen first and you report second. In that order, whatever the manual says about the order.', 'Then you bring them here, to me, before you bring them to anybody else. I will answer for it.'), { emotion: 'determined', gesture: 'talkFirm', reactionGesture: 'listenAccept' })),
      ] }),
      say(c.officerName, chief(c, 'Lieutenant Colonel Sanyal drove up to Sector herself last night. She will be on the health post radio at Kuhasa if you get that far. She taught me most of this. You can say things to her.', 'Lieutenant Colonel Sanyal came up to Sector last night to look after this personally. There is a radio in the Kuhasa health post. Use that one, it goes straight to her.'), { emotion: 'neutral', gesture: 'talkRelaxed' }),
      say(c.officerName, chief(c, 'And if you meet people with rifles: they may have been told a story about you. Find out what it was before you prove it right.', 'We are not here to win anything this morning. If there are people up there with rifles, go round them if you can. I would rather have an hour than a victory.'), { emotion: 'determined', gesture: 'talkFirm', reactionGesture: 'listenAccept' }),
    ];
  },
  squad: (c) => [say(c.squadName, c.squad === 'rohan' ? 'I have looked at the map until it stopped being a map, sahib. After you have seen the officer, we can go.' : 'See the officer first. The mountain has waited this long, it will wait for one cup of tea.', { emotion: 'neutral', gesture: 'talkRelaxed' })],
  fourth: (c) => [say(c.fourthName ?? '', c.fourth === 'rohan' ? 'They walked up here. Meher and Arvind. On this gravel. I keep looking at the gravel.' : 'Water, batteries, blankets. One blanket more than we are people. I hope it annoys somebody to carry it.', { emotion: c.fourth === 'rohan' ? 'sad' : 'neutral', strength: 0.6, gesture: 'talkRelaxed' })],

  road_board: () => [note('KUHASA MEADOW. Herding rights May to October. No camping in the ravine. The paint is new; the board under it is much older.'), note('Along the lower edge, half painted over: "Works traffic has right of way." No works are shown on any map you were given.')],
  trail_cairn: () => [note('A herders\' cairn, taller than a man\'s waist. Tied under the top stone is a paper luggage label, dry on the inside.'), note('A tidy hand, all capitals. KESTREL UP. FIVE PACKS. SEE YOU ON THE WAY DOWN. M. B.'), note('Lt Meher Bhandari labels everything. She counted five packs. Your briefing has four names.', { effect: { intel: 'five_packs' } })],
  trail_stone: () => [note('A square concrete stone, sunk to its shoulders in the turf. HW 3, and under it 1979.'), note('It is a survey mark. Herders do not number a meadow, and nobody surveys one three times without wanting to put something there.', { effect: { intel: 'survey_stone' } })],
  trail_prints: (c) => [note('Three pairs of boots, going up. The edges are sharp. The frost has not yet closed over them.'), by(c, { vikram: note('New soles, bought together. The short one puts his weight on the outside of his foot. None of them has walked in snow before this year.') }, note('The same sole three times over, hardly worn. They went up during the night, and there is no print coming down.')), note('Whoever they are, they are ahead of you.', { effect: { intel: 'three_ahead' } })],

  // --- Act 2: the abandoned camp -----------------------------------------------------------------------------------
  camp_beds: () => [note('Five sleeping rolls under the open end of the tent. Four lie as people get out of them. The fifth is rolled, strapped and labelled.'), note('Sector reported this camp struck, with four people accounted for. Nobody struck it. And somebody slept in the fifth bed.', { effect: { intel: 'five_beds' } })],
  camp_fire: () => [note('Five tin mugs stand upside down in a row on a flat stone, washed. The ash has been covered with earth and patted flat.'), note('It takes ten minutes to do that properly. They had ten minutes.')],
  camp_tent: () => [note('One tent is down. The pegs are out and the poles lie beside it. Wind breaks poles. This was somebody starting to pack, who was then told not to bother.'), note('Under the cloth lies a paperback with a bus ticket in it, two pages before the end. Nobody leaves two pages, unless they expect to be back tonight.')],
  camp_batteries: (c) => [
    note('Five radio batteries on a board, contacts upward, in order of their serial numbers. Every one was taken out by hand and wiped dry.'),
    note('The clip of the fifth is bent outwards. It has been put back into a set once, and taken out again.'),
    by(c, { nandita: note('Nobody does this for a guard. You do this for equipment you mean to use again. They chose to be silent.') }, note('Somebody who is being marched off does not dry the contacts.'), ), note('So they went off the air on purpose. What frightens a patrol about its own radios?', { effect: { intel: 'own_batteries' } })],
  camp_aerial: (c) => [note('The aerial has been laid along the ground, and the wire is coiled beside it, left over right, tied off with its own end.'), note(by(c, { nandita: 'You were taught that knot, and by whom. Every signaller who went through Sanyal\'s course ties it like that.' }, 'It is the way signallers are taught to do it. It was not torn down. It was put away.'), { effect: { intel: 'aerial_down' } })],
  camp_rations: () => [note('Rations for fourteen days. The packing slip counts five shares. Four of the names you know. The fifth is written in at the bottom: THAPA, SIGS, ON LOAN.'), note('Lent to them for two weeks. On loan is how a man goes missing without being missed.', { effect: { intel: 'five_rations' } })],
  camp_radio: (c) => c.objective === 'm2_set' ? [
    note('Kestrel\'s field radio. The dial has been turned to OFF. On the case somebody has pencilled 21:40, and initialled it: J. L.'),
    note('Captain Lepcha switched it off himself, two hours after the message Sector calls their last.', { effect: { intel: 'set_off' } }),
    note(by(c, { rohan: 'You put it in your pack. It weighs more than it should.', vikram: 'You wrap it in your scarf before you pack it. It belongs to somebody.' }, 'You take the set with you. It is the first thing of theirs that can be handed back.')),
  ] : [note('Kestrel\'s radio, on a folding table. Around it the camp is quiet in the way of a room that people have just left.')],

  // --- Act 3: the ghost signal ------------------------------------------------------------------------------------
  relay_rack: (c) => [
    note('A grey rack, warm to the hand. One plate says LEVEL. Below it a paper drum turns so slowly that you have to look away and back.'),
    note('The pen has drawn one line for seven months. It climbs. It has never once come down.', { effect: { intel: 'level_drum' } }),
    note(by(c, { nandita: 'The relay behind the plate closes. Click. You count under your breath. Click. Nine minutes ago the gap was shorter by the width of a thought.' }, 'Something behind the plate goes click, and a moment later click again. That is your ghost. It has a name plate.'))],
  relay_log: () => [note('Maintenance log, hung on a nail. Oil, lamps, drum paper. The hand changes in April. The care does not.'), note('Then, in red: NO SETS ON 06:40. NO SETS ON 18:10. NO EXCEPTIONS, SEE NEXT PAGE.'), note('The next page has been cut out along the spine with a blade.', { effect: { intel: 'cut_log' } })],
  relay_cable: () => [note('An armoured cable as thick as a wrist leaves the hut through the wall and goes over the edge of the ravine. The steel is brown. The clamps that hold it are bright.'), note('It does not go down to our road. It crosses under the stream and runs north, into the hill.', { effect: { intel: 'old_cable' } })],
  relay_mast: (c) => [note('Two aerials. One points north-east, at the headwall. The other points south-west, along the valley towards Devgarh.'), note(by(c, { nandita: 'Neither faces Himshikhar. Whoever built this was careful not to be a neighbour of yours.' }, 'Neither of them faces any station of ours. We only heard it because the clouds were low.'), { effect: { intel: 'one_way_mast' } })],
  relay_recorder: (c) => {
    if (c.objective !== 'm2_tape') return [c.story?.did('tape_heard') ? note('The reel has run out. The empty end ticks against the machine.') : note('A small tape recorder, wired to the receiver with great patience. A strip of plaster on it says: PLAY ME LAST. LOOK FIRST.')];
    const later = say(c.officerName, chief(c, 'You have found something. I can hear it in how you are not saying it. Hold on to it, then. I would.', 'Say no more on this. Bring it down with you, in your hand.'), { emotion: 'determined' });
    return [
      note('The key goes down with a clack. Hiss, wind, a zip being closed. Then a man\'s voice, unhurried.', { effect: { event: 'tape_heard' } }),
      say(TAPE, 'Five of us came up, four go on. Thapa stays with the machine. If anybody tells you this camp was empty, ask who told them.', { emotion: 'focused', reaction: 'surprised' }),
      say(TAPE, 'If it goes badly for him there is a lamp in Kuhasa that is never put out. They will not ask him his name.', { emotion: 'concerned', reaction: 'focused' }),
      note('A breath in. And here the recording begins that Sector sent you.'),
      say(TAPE, 'Kestrel to Himshikhar. All well. We are moving north along the line tonight. Do not expect us on the net. Kestrel out.', { emotion: 'neutral' }),
      note('Fifty-three seconds. Sector\'s copy runs forty-one. Twelve seconds did not fall off by themselves.', { effect: { intel: 'long_tape' } }),
      note('Your own radio is on your shoulder. One key, and all of it is with Sector in a minute. It would go out on the ordinary channel, like everything else.', { choices: [
        pick('Send it now. They should hear this at once.', { event: 'sent_now', decide: { sent: 'now' } }, note('You hold the key against the loudspeaker for fifty-three seconds. Nobody interrupts.'), say(c.officerName, chief(c, 'Received. So did everybody who was listening. I hope that is only us.', 'Received, all of it. I would have liked to hear that in a smaller room.'), { emotion: 'concerned', reaction: 'concerned' })),
        pick('Keep it. Say only that we are going on to Kuhasa.', { event: 'sent_held', decide: { sent: 'held' } }, note('You take the reel off the machine and button it into your chest pocket.'), later),
      ] }),
    ];
  },
  relay_phone: (c) => {
    const s = c.story, open = !!s && !s.decided('searchers') && knows(c, 'level_drum') || !!s && !s.decided('searchers') && c.objective !== null && !['m2_brief', 'm2_trail', 'm2_signs', 'm2_camp', 'm2_search', 'm2_set', 'm2_judge'].includes(c.objective);
    if (!open) return [note('A field telephone in a leather case. The wire goes out through the wall, east and down. Nobody answers.')];
    return [
      note('You turn the handle. Down in the ravine, not far off, a bell gives half a ring. The line opens. Somebody is breathing hard.', { effect: { parley: ['searchers', 'listen'] } }),
      say(LINE, 'Yes? Halt here. If this is about the dressing, we have not found either of them. Who is this?', { emotion: 'concerned' }),
      note('He sounds cold, and glad of a voice.'),
      say(LINE, 'Which way did you come up? They said we should always ask.', { emotion: 'focused', choices: [
        pick('Over the Thandi Seedhi, like everybody.', { parley: ['searchers', 'refuse'] }, say(LINE, 'Like who? There is no such place on the sheet. Who is this?', { emotion: 'angry' }), note('The line goes dead. That is what the pass is called by those who live here. He had never heard it.')),
        pick('By Bend Nine.', { parley: ['searchers', 'agree'] }, say(LINE, 'Bend Nine. Good. Good. I thought for a moment you were one of them.', { emotion: 'confident' }), say(by(c, { vikram: c.playerName, rohan: c.playerName, nandita: c.playerName }, c.playerName), 'They have been found. Both. Go down to the road and get warm.', { emotion: 'neutral' }), say(LINE, 'Alive? Oh, thank God. The boy has been asking all night whether they were alive.', { emotion: 'confident' }), note('You put the handset back very gently.')),
        pick('Say nothing, and hang up.', { parley: ['searchers', 'refuse'] }, say(LINE, 'Hello? Hello? Somebody is up at the hut. Take the lamp.', { emotion: 'concerned' })),
      ] }),
    ];
  },
  ...Object.fromEntries((['gauge_w', 'gauge_b', 'gauge_e'] as const).map((id) => [id, (c: DialogueContext) => [
    note('An enamel board with marks from one to twelve. The stream stands at the first of them. You could cross it without losing a boot.'),
    note('A brown line runs along the stones at the ninth mark. That is where the water used to be in autumn.', { effect: { intel: 'low_stream' } }),
    ...(knows(c, 'level_drum') ? [note('The drum in the hut has been climbing for seven months. This has been falling. There is only one way for both to be true: it is measuring some other water.', { effect: { intel: 'other_water' } })] : []),
  ]])),
  halt_sheet: (c) => [
    note('A typed sheet in a plastic sleeve, held down with a tin of condensed milk. FOR THE FIELD PARTIES.'),
    note('Two men, unwell, not responsible for what they say. One: head wound, signaller, answers to Thapa. Two: right arm bandaged, older, answers to Havildar.'),
    note('BRING IN UNHURT. BE KIND. DO NOT LET EITHER OF THEM NEAR A RADIO.', { effect: { intel: 'search_sheet' } }),
    note(knows(c, 'received') ? 'Typed two days ago, at 06:10. Thapa made his call at 05:40.' : 'In the corner stands the hour it was typed: two days ago, 06:10. Somebody was in a hurry before breakfast.'),
    note('You copy it, and put the tin back on its ring.')],

  // --- Act 4: the wounded survivor --------------------------------------------------------------------------------
  yard_wall: (c) => {
    const s = c.story; if (!s || s.decided('yard')) return [note('A low wall of dry stone. The step in front of the health post is empty.')];
    if (c.objective !== 'm2_survivor' && c.objective !== 'm2_settlement') return [note('A low wall of dry stone. From here you can see every door in Kuhasa.')];
    const can = canPersuade(s), who = c.playerName;
    return [
      say(who, by(c, { vikram: 'You there, by the fire. I am going to stand up now. I am an old man and I do it slowly.', nandita: 'You at the door. I am behind the wall and I am not alone. I would like to talk before either of us does something loud.', rohan: 'Hello! You at the door. I am going to talk now. Please do not shoot while I am talking.' }, 'You at the door. I am behind the wall. Nobody has to do anything for the next two minutes.'), { emotion: 'focused', effect: { parley: ['yard', 'listen'] } }),
      say(LEAD, s.decided('sent') === 'now' ? 'We were told you would come. We were told you would say something clever, too.' : 'Then talk. My tea is getting cold and so are my hands.', { emotion: 'focused' }),
      say(LEAD, 'We are here for two sick men. The family has asked for them. That is all it is.', { emotion: 'neutral', choices: [
        pick('The man inside is a soldier. Naik Thapa. Whose family sends rifles?', { parley: ['yard', can ? 'agree' : 'refuse'] }, ...(can ? [
          say(LEAD, 'They said a nephew.', { emotion: 'surprised' }),
          say(who, knows(c, 'search_sheet') ? 'I have your sheet. "Do not let him near a radio." Do you write that about a nephew?' : 'I have your list from the junction. Lorry times, head counts. Does that look like a family to you?', { emotion: 'determined' }),
          say(LEAD, 'No. No, it does not. We guard lorries. Nobody said anything about soldiers. Pick up your cups, we are going.', { emotion: 'concerned' }),
        ] : [say(LEAD, s.decided('searchers') === 'fought' ? 'We heard shots in the ravine an hour ago. Those were friends of mine. Do not talk to me about whose family.' : s.decided('sent') === 'now' ? 'They played us your tape on the way up. They said you would tell us he is a soldier. Step out where I can see you.' : 'You say he is a soldier. The sheet says he is confused. You have nothing in your hand. Step out where I can see you.', { emotion: 'angry', strength: 0.6 })])),
        pick('The people inside need quiet. Move back to the woodpile, and nobody has to explain anything.', { parley: ['yard', s.did('searchers_talked') ? 'agree' : 'refuse'] }, ...(s.did('searchers_talked') ? [say(LEAD, 'Is it true, then, that they are both found? The ravine party passed on the radio that they had gone home.', { emotion: 'surprised' }), say(who, 'It is true that they went home.', { emotion: 'neutral' }), say(LEAD, 'Then I do not know what I am guarding. All right. All right, we are going.', { emotion: 'confident', strength: 0.4 })] : [say(LEAD, 'We were told to stay on the step, and nobody has told us anything else. Come out from there.', { emotion: 'focused' })])),
        pick('Forget I said anything.', { parley: ['yard', 'refuse'] }, say(LEAD, 'That is not how it works. You two. Go and look behind that wall.', { emotion: 'angry', strength: 0.4 })),
      ] }),
    ];
  },
  pema: (c) => [
    say(PEMA, c.story?.decided('yard') === 'fought' ? 'You have made me a lot of work on my own doorstep. Wash your hands. There is water in the kettle.' : 'Shut the door, the warmth is expensive. You are the first today who have wiped their feet.', { emotion: c.story?.decided('yard') === 'fought' ? 'angry' : 'neutral', strength: 0.6, gesture: 'talkFirm' }),
    say(PEMA, 'He is in the back. He wakes and he sleeps. He may have ten minutes in him. Do not use eleven.', { emotion: 'determined', gesture: 'present' })],
  karan: (c) => {
    if (c.objective !== 'm2_survivor') return [note('He is asleep. The bandage has been changed not long ago, by somebody who knows how.')];
    const helped = (text: string) => say(PEMA, text, { emotion: 'confident', strength: 0.4, gesture: 'listenAccept' });
    return [
      say(KARAN, 'Are you from the lorry? Pema-ji, are they from the lorry?', { emotion: 'concerned', gesture: 'talkNervous', reaction: 'concerned', choices: [
        pick('No. Lie still. Let me see that bandage first.', { event: 'karan_helped' }, note('Clean linen, tight enough. His hand is ice. You put your own blanket over the one he has, and hold the cup for him until it is empty.'), helped('Good. You may stay longer than I said.'), say(KARAN, 'You are real, then. The lorry people do not hold the cup.', { emotion: 'confident', strength: 0.5 })),
        pick('We are looking for Kestrel. Where are they?', { event: 'karan_pressed' }, say(KARAN, 'I do not know. I do not know. They all ask me that, always first.', { emotion: 'sad' }), say(PEMA, 'He has a hole in his head and you begin with a question. Sit down, so that he does not have to look up at you.', { emotion: 'angry', strength: 0.6, gesture: 'talkFirm', reaction: 'concerned' })),
      ] }),
      say(KARAN, 'Naik Karan Thapa. Signals. I was lent. Two weeks, on a chit. The chit did not go into the operation order. I asked twice. They said nobody would mind.', { emotion: 'neutral', gesture: 'talk', effect: { intel: 'fifth_man' }, reaction: 'surprised' }),
      say(c.playerName, by(c, { rohan: 'Everybody was looking for four people. Nobody has been looking for you at all.', vikram: 'I mind. What happened, son?', nandita: 'I read every line of that order. You were not in it. I am sorry.' }, 'You were not in any report I was given. Tell me what happened.'), { emotion: 'concerned' }),
      say(KARAN, 'The captain told me to stay with the hut and tape whatever came through. He took the batteries out himself. All of ours. He said nobody switches on anything until he is back. He was not afraid. He was careful.', { emotion: 'focused', gesture: 'talk2' }),
      say(KARAN, 'The night after, they came back through the camp, in the dark, all four and somebody with a lamp. I heard Lieutenant Bhandari laugh. They washed the cups and went up again. So they were not missing. Not then.', { emotion: 'surprised', strength: 0.5, reaction: 'surprised', effect: { intel: 'on_their_feet' } }),
      say(KARAN, 'They were to look in again before morning, and nobody did. So I did what he had told me not to. Two mornings ago, twenty to six. I put one battery back and called Sector. "Kestrel is alive, Kestrel is north of Kuhasa, please send somebody."', { emotion: 'concerned', gesture: 'talkNervous' }),
      say(c.playerName, 'And what did they say?', { emotion: 'focused' }),
      say(KARAN, '"Received." One word. A nice voice. I was so glad. An hour later three men came up the path. I thought it was you.', { emotion: 'sad', gesture: 'talkSad', reaction: 'concerned', effect: { intel: 'received', event: 'karan_heard' } }),
      note('You were told that nobody had heard from Kestrel since the last transmission. Somebody had. They wrote down one word, and then they sent for him.'),
      say(KARAN, 'I ran. I fell in the ravine. Gonbo carried me up here on his back, like a sheep. Havildar Dar came the same night, for his arm. He would not lie down. He is up at the shepherds\' wall, watching this door. Because I am in here.', { emotion: 'neutral', gesture: 'talk', reaction: 'focused' }),
      say(PEMA, 'That was eleven. Out. There is a radio on my desk. It belongs to the district, so be polite to it.', { emotion: 'determined', gesture: 'listenDeny' }),
    ];
  },
  clinic_book: () => [note('Pema Lhamo\'s day book. A tooth. Twins. A goat, with an apology for writing down a goat.'), note('Two nights ago: MAN, 23, HEAD. No name, she has written, he gave one but I am leaving it out. And below, in the same night: MAN, 50, ARM, INFECTED. Would not sit until I had taken the battery out of my radio.', { effect: { intel: 'day_book' } })],
  clinic_radio: (c) => {
    const s = c.story; if (c.objective !== 'm2_report') return [note(s?.decided('briefing') ? 'The district radio. The lamp on it is out. Pema has already put the battery back in its drawer.' : 'A district radio, older than its operator. The battery lies next to it, on a folded cloth.')];
    const now = s?.decided('sent') === 'now', open = [
      say(c.playerName, by(c, { rohan: 'Ma\'am, all of it. The camp was never struck. There were five, not four. And Naik Thapa called you. He called Sector, two days ago, and somebody said "received".', vikram: 'I will say it in the order I walked it, madam. Five beds, not four. Cups washed. And a boy here who called Sector two mornings ago, and was answered.', nandita: 'The camp was not struck. There were five of them. And at 05:40 two days ago your own operators took a call from Naik Thapa and wrote down one word.' }, 'The camp was never struck. Five went up, not four. The fifth is here. He called Sector two days ago at 05:40, and somebody answered "received".'), { emotion: 'determined' }),
      say(SANYAL, 'Say the time again. Please.', { emotion: 'focused' }), say(c.playerName, '05:40.', { emotion: 'focused' }),
      say(SANYAL, 'There is one line in the book for that morning. "Weak signal, Kuhasa, unconfirmed." I saw it yesterday, and I asked, and I was told it was a herder with a stolen set. I should have asked twice. I do not enjoy telling you that.', { emotion: 'sad', reaction: 'surprised', effect: { intel: 'one_report' } }),
      say(SANYAL, 'I am not here to take this away from you. I am here so that nobody has to carry it alone. Keep the boy warm. I will find out whose handwriting that is.', { emotion: 'determined' }),
    ], guarded = [
      say(c.playerName, by(c, { rohan: 'There is a wounded signaller here, ma\'am. He is alive. The rest I would like to check before I say it.', vikram: 'We have one wounded man, madam. The rest is footprints. I do not report footprints until I know whose they are.', nandita: 'One survivor, stable. There are details that do not agree with each other. I will give them to you when they do.' }, 'One survivor, wounded, stable. There are details I cannot confirm yet. You will have them when I can.'), { emotion: 'neutral' }),
      say(SANYAL, 'That was a careful sentence. I used to teach people to make sentences like that.', { emotion: 'confident', strength: 0.4 }),
      say(SANYAL, now ? 'I have heard the tape you sent. So I know that there is more, and you know that I know. Let us both leave it there until you have slept.' : 'You are allowed to keep something back. Only tell me one thing: is it because you are not sure of it, or because you are not sure of me? No. Do not answer that on a radio.', { emotion: 'concerned', reaction: 'concerned' }),
      say(SANYAL, 'I will tell you what I have when you tell me what you have. That is not a threat. It is only how two people carry a table.', { emotion: 'neutral' }),
    ];
    return [
      note('Pema puts the battery in for you, looks at the clock, and says: five minutes. The set hums, then opens.'),
      say(SANYAL, by(c, { nandita: 'Nandita. You take two sugars and you pretend it is one. Sit down. Tell me what frightened you up there.', rohan: 'Lieutenant Deshmukh. Rohan, isn\'t it? Two of them were your friends. Sit down before you talk to me. I can hear you standing.', vikram: 'Subedar Rawat. I am told you do not like this radio. I do not like it either. Take your time.' }, 'This is Devika Sanyal. Captain, you have been on your feet since yesterday. Sit. Then tell me what frightened you up there.'), { emotion: 'confident', strength: 0.4 }),
      note(knows(c, 'sheet_time') || (knows(c, 'search_sheet') && knows(c, 'received')) ? 'Thapa called at 05:40. The order to look for him was typed at 06:10. Between those two times lies one desk at Sector. You do not know whose.' : 'A nice voice, Thapa said. This one is nice as well. You have no reason to think anything of it. You think it anyway.', { choices: [
        pick('Report frankly. Everything, with the times.', { event: 'told_sanyal', decide: { briefing: 'open' } }, ...open),
        pick('Report guardedly. One survivor, and the rest unconfirmed.', { event: 'guarded_sanyal', decide: { briefing: 'guarded' } }, ...guarded),
      ] }),
    ];
  },

  // --- Act 5: the witness -----------------------------------------------------------------------------------------
  gonbo: (c) => [say(GONBO, c.story?.did('aimed_at_villager') ? 'You have already shown me what you do with your hands. I have nothing to add.' : gonboTrusts(c.story) ? 'Dhanraj is my wife\'s uncle. He sent word about you. It was a short word, and it was a good one.' : c.story?.did('aimed_at_elder') ? 'You are the ones who held a rifle on Dhanraj. News walks faster than you do.' : 'I do not know you. I carried your boy because he was heavy and it was raining.', { emotion: gonboTrusts(c.story) ? 'confident' : 'concerned', strength: 0.6, gesture: 'talkRelaxed', effect: { event: 'gonbo_heard' } })],
  dar: (c) => {
    const s = c.story; if (c.objective !== 'm2_dar') return [note(s?.decided('dar') ? 'He is looking at the headwall. He does not need anything from you just now.' : 'A man sits against the stones with one arm bound to his chest. He does not turn round. He holds up his good hand, flat: wait. And then he points down, at the health post.')];
    const trusted = gonboTrusts(s), early = 'He goes down the path between two of yours without looking at the headwall.';
    const drivers: DialogueLine[] = [
      say(DAR, 'Havildar Yusuf Dar. Twenty-nine years. I have not deserted. I would like that to be written down before anything else.', { emotion: 'determined', gesture: 'talkFirm', reaction: 'concerned' }),
      say(c.playerName, by(c, { vikram: 'I know your name, brother. I hoped it was you up here. Yesterday I was hoping it was somebody else.', rohan: 'It is written down, Havildar. The lieutenants. Meher and Arvind. Are they alive?', nandita: 'It is written down. What are you afraid a radio would do?' }, 'It is written down. Tell me about your captain.'), { emotion: 'concerned' }),
      say(DAR, 'There is work going on inside that hill. Blasting, twice a day. A set switched on in the wrong place could have fired a charge under people. That is why we were silent. Not to hide from you. So as not to kill anybody.', { emotion: 'focused', gesture: 'talk2', reaction: 'surprised', effect: { intel: 'no_batteries' } }),
      say(c.playerName, 'Which people?', { emotion: 'focused' }),
      say(DAR, 'No. The captain asked me to let him say that part himself. The lieutenants stayed up there because they wanted to. I will tell you what I saw with my own eyes, and where I was standing.', { emotion: 'determined', gesture: 'listenDeny' }),
      say(DAR, 'Two nights ago the captain and I came down to fetch young Thapa and to report in person. On the upper track there was a lorry with a stamp on the door. Four men. Our uniform. They called him sir.', { emotion: 'concerned', gesture: 'talk', reaction: 'focused' }),
      say(DAR, 'He looked at them, and he told me to tie my bootlace. I was wearing buckles. So I went down on one knee behind a rock and I stayed there. He got into that lorry by himself, and he thanked the man who held the door.', { emotion: 'sad', gesture: 'talkSad', reaction: 'sad', effect: { intel: 'captain_taken' } }),
      say(DAR, 'One of the drivers I have seen before. He sat three tables from me, in our own cook house, in September. He took no salt. So you understand that I do not know who I am talking to.', { emotion: 'focused', gesture: 'talkNervous', reaction: 'surprised', effect: { intel: 'cook_house', event: 'dar_heard' } }),
      note(s?.decided('briefing') === 'open' ? 'You have just told Sector everything you knew. You did not know this.' : 'Sector knows that you are keeping something back. Now it is a person.'),
    ];
    const third = trusted
      ? [pick('He stays with us. Gonbo\'s people hide him, and no one is told.', { event: 'dar_sheltered', decide: { dar: 'sheltered' } }, say(GONBO, 'There is a room behind my sheep that has never been on a list. He can have it. He will have to like sheep.', { emotion: 'confident' }), say(DAR, 'I like sheep. Thank you. When you find the captain, tell him I still have not tied that boot.', { emotion: 'confident', strength: 0.5, gesture: 'listenAccept' }))] : [];
    return [
      say(DAR, 'Take the battery out. Please. Then I will tell you my name.', { emotion: 'determined', gesture: 'listenDeny', reaction: 'surprised', choices: [
        pick('Take the battery out, and show it to him.', { event: 'battery_out' }, note('You lay the battery on the wall between you. He looks at it the way people look at a dog that has bitten them once.'), say(DAR, 'Thank you. You are the first who did not ask why first.', { emotion: 'neutral', gesture: 'listenAccept' })),
        pick('Tell me why. Then I will.', { event: 'battery_argued' }, say(DAR, 'Then we sit here, and you hold your radio, and I hold my arm. I have been doing it for two days.', { emotion: 'angry', strength: 0.5, gesture: 'talkFirm' }), note('It is a long minute. In the end it is you who opens the clip.')),
      ] }),
      ...drivers,
      say(DAR, 'So. What do you do with me? I am asking. The last people did not let anybody ask.', { emotion: 'concerned', gesture: 'talk', choices: [
        pick('Call it in. Sector has to know we have a witness.', { event: 'dar_called', decide: { dar: 'called' } }, note('You put the battery back. The call takes twenty seconds, on the ordinary channel. A calm voice thanks you and says a lorry will be sent.'), say(DAR, 'A lorry.', { emotion: 'sad' }), note('He does not say anything else. He sits down where he can see the road.')),
        pick('Come down to the health post. Pema can look at that arm.', { event: 'dar_clinic', decide: { dar: 'clinic' } }, say(DAR, 'With the boy. Yes. Then there are two of us in one room with one lamp. But the arm smells, I know it does. Yes.', { emotion: 'concerned', gesture: 'listenAccept' }), note(early)),
        ...third,
      ] }),
      ...(trusted ? [] : [note(s?.did('aimed_at_elder') || s?.did('aimed_at_villager') ? 'There was one more door in Kuhasa. Gonbo\'s. He has heard how you hold a rifle on unarmed people, and he has shut it.' : 'There is a third house in Kuhasa, Gonbo\'s. He has watched all this from the path, and he has not offered it. You are a stranger here. Nobody has spoken for you.')]),
      say(DAR, 'It is nearly twenty to seven. Look through those glasses, at the top of the headwall. Do not ask me. Look.', { emotion: 'determined', gesture: 'present', reaction: 'focused' }),
    ];
  },
  hide_glasses: (c) => {
    const called = c.story?.decided('dar') === 'called'; if (c.objective !== 'm2_dawn') return [note('Heavy old binoculars, tied to the wall with a bootlace. They point at the northern headwall. Ice, shadow, nothing.')];
    return [
      note(called ? '06:31. You are only finding the focus. Dar has his good hand over his ear, and he is frowning at his watch.' : '06:40. The ice on the headwall is turning from blue to grey. Dar puts his good hand over his ear.'),
      note('A light, high up, where there can be no lamp. It is white and it lasts no longer than a blink.', { effect: { event: 'first_shot' } }),
      note('You count. At eleven the sound comes, and it does not come through the air. It comes up through your knees.', { effect: { intel: 'morning_shot' } }),
      note(called ? 'Nine minutes early. Dar says it aloud, once. In all these months they have never been early. Somebody told them to hurry.' : 'Dar takes the hand away. "That is one," he says. "This evening there will be another."'),
      note('Below the headwall a thread of snow is still sliding. Behind it, somewhere, there is a great deal of water.'),
    ];
  },

  // --- the old works shed -----------------------------------------------------------------------------------------
  shed_waybill: (c) => [note('A clipboard with waybills, since March. Cement. Pipe. Lamp oil. Always up, always at night, every second one initialled by the same foreman.'), note('Lorries go up full past Kuhasa and come down empty, and the way down is not signed for. The route is given as BEND NINE.', { effect: { intel: 'cement_up' } }), note(knows(c, 'pass_word') || knows(c, 'clean_boots') ? 'So that is what they call the Thandi Seedhi. A number. No wonder nobody in Sonapani understood them.' : 'There are nine bends below the pass. People who live here use its name.')],
  shed_crates: () => [note('Long flat boxes with stone in them. Drill cores, laid in order like pencils. Labels: HW 3, 41 M, SOUND ROCK. HW 3, 88 M, WET.'), note('The stamp on the lid belongs to the army\'s own engineers, 1979. We measured this hill once. Somebody has kept the results, and it was not us.', { effect: { intel: 'survey_crate' } })],
};
