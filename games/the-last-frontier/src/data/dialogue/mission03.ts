import { NAMES } from '../story/people';
import { beside, by, knows, nameOf, note, pick, say, when } from './kit';
import type { DialogueContext, DialogueLine } from './mission01';

const { pant: PANT, sarita: SARITA, joshi: JOSHI, signaller: STANZIN, sanyal: SANYAL } = NAMES, TUBE = 'Voice in the tube', LINE = 'Voice on the line';
/** The officer is Nandita Rao, unless she is the one you play. */
const chief = (c: DialogueContext, nandita: string, aditya: string) => (c.officer === 'aditya' ? aditya : nandita);
/** Gives the squad's line to whoever of the two is there. */
const mate = (c: DialogueContext, vikram: string, rohan: string) => (c.squad === 'rohan' ? rohan : vikram);

export const DIALOGUE_03: Record<string, (c: DialogueContext) => DialogueLine[]> = {
  officer: (c) => {
    const s = c.story, O = c.officerName;
    if (c.objective === 'm3_call') return homeOrder(c);
    if (c.objective !== 'm3_brief') return [say(O, chief(c, 'I will bring the vehicle up to the cutting when there is something to carry. Or somebody.', 'I am staying with the vehicle until somebody has to be driven. I hope nobody has to be driven.'), { emotion: 'focused', gesture: 'talkRelaxed' })];
    return [
      say(O, chief(c, 'This is where they stopped. Four of them, one fire, and a fifth who came out of those trees and knew their names.', 'Four came in, five went out, and here is the fire. I have walked round it six times and it still says the same thing.'), { emotion: 'focused', gesture: 'talk2', reaction: 'focused' }),
      say(O, chief(c, `Sector has answered us in writing. Nobody at Sector ever answers in writing. I will read it as it stands.`, 'The order came up with the bread. Typed, signed, and very clear. That alone made me read it twice.'), { emotion: 'concerned', gesture: 'talkFirm' }),
      say(O, '"Find the persons responsible. Detain them. Seal the entrance. Touch nothing. Sanyal, Lieutenant Colonel."', { emotion: 'neutral', gesture: 'talk', reaction: 'concerned', choices: [
        pick('Responsible for what?', undefined, say(O, chief(c, 'It does not say. She taught me never to send an order with a hole in it. So the hole is there on purpose.', 'I asked that. I was told that I would know it when I saw it. I have never liked that sentence.'), { emotion: 'angry', strength: 0.4, gesture: 'talkNervous', reaction: 'focused' })),
        pick('"The entrance." We never told her there was one.', undefined, say(O, chief(c, 'No. We did not. I noticed that at five this morning, and I have not sat down since.', 'I read past that. Twice. Thank you. Now I am going to be worried in a more useful direction.'), { emotion: 'surprised', strength: 0.6, gesture: 'talk2', reaction: 'determined' })),
        pick('"Touch nothing" is not how you treat a threat.', undefined, say(O, chief(c, 'It is how you treat a room before the inspector comes.', 'No. It is how my mother used to talk about the good cabinet.'), { emotion: 'concerned', strength: 0.6, reaction: 'focused' })),
      ] }),
      say(O, chief(c, 'One more thing, and it cannot wait. She wants Stanzin off his set by tonight. "Irregular entries in the log." He has written down every carrier he ever heard, with the time. That is what is irregular.', 'There is a second sheet. Stanzin is to be relieved. "Irregular entries." I have looked at his log. It is the only complete one in the whole valley.'), { emotion: 'angry', strength: 0.5, gesture: 'talkFirm', reaction: 'concerned' }),
      say(O, chief(c, 'If he is to stay, somebody has to sign under his name. That goes to Sector, and it does not come back off.', 'I can keep him there if one of us vouches for him in writing. It will be read at Sector. It will be remembered there, too.'), { emotion: 'focused', gesture: 'present', choices: [
        pick('Give me the pen. He stays.', { event: 'vouched_stanzin', decide: { stanzin: 'vouched' } }, say(O, chief(c, 'Here. He will pretend that he has not heard about it, and he will say thank you to the radio.', 'Good. I signed above you, so that you would not be lonely on the page.'), { emotion: 'confident', strength: 0.6, gesture: 'listenAccept' })),
        pick('Relieve him. We cannot fight Sector on two fronts.', { event: 'relieved_stanzin', decide: { stanzin: 'relieved' } }, say(O, chief(c, 'As you say. The relief is a boy from Sector signals with very good manners. He will answer exactly what he is asked.', 'All right. Somebody from Sector will sit there tonight. I will tell Stanzin myself. He should not get it on paper.'), { emotion: 'sad', strength: 0.6, gesture: 'listenDeny' })),
      ] }),
      ...when(s?.decided('dar') === 'called', say(O, chief(c, 'And the lorry that went up for Havildar Dar came back empty. Two of us were looking for him, and he saw us first.', 'They did not find Dar. He was gone when the lorry got there. I was relieved, and then I thought about why I was relieved.'), { emotion: 'concerned' })),
      say(O, chief(c, 'The next quiet time on their list is 16:10. Whatever they do up there, they will do it then. I would like you to be out from under this hill by that time.', 'Their list says 16:10. I do not know what happens then. I would rather that it did not happen on top of you.'), { emotion: 'determined', gesture: 'talkFirm', reactionGesture: 'listenAccept' }),
    ];
  },
  // --- the way in ---------------------------------------------------------------------------------------------------
  sign_prints: (c) => [note('Somebody has dragged a branch over the ground, carefully, walking backwards. Under the strokes there are boots: five pairs, all going the same way.', { effect: { intel: 'one_walker' } }), ...when(knows(c, 'one_lamp'), note('One lamp, walking. Dhanraj Negi has been watching this person from his window for nine nights.'))],
  sign_splice: (c) => [note('The wire comes down the trunk, is joined, and goes on into the ground. Grey tape, tight and even, wound the wrong way round.', { effect: { intel: 'left_hand' } }), by(c, { vikram: note('You know this hand. You have known it since the junction, and you have said half of it.') }, note(c.squad === 'vikram' || c.fourth === 'vikram' ? 'Subedar Rawat looks at the tape for a moment longer than it needs, and says nothing.' : 'It is the same hand that mended the line at the junction.'))],
  sign_pole: () => [note('A pole from the first line, 1966 burnt into the wood. The insulators are white and new. Put your ear to it and it hums, a little flat.', { effect: { intel: 'kept_line' } })],
  milestone: () => [note('THANDI SEEDHI, 9 KM. The milestone faces a wall of rock. There used to be a road here, and it went through.', { effect: { intel: 'pass_word' } })],
  door_bolt: () => [
    note('The bolt is as thick as a wrist, and the plate that holds it is forty years old. With the iron bar from the rail wagon it would take two people and one minute. Everybody inside would hear it.', { choices: [
      pick('Break it open.', { event: 'station_forced', decide: { station_entry: 'forced' } }, note('It gives on the third pull. Somewhere behind the door somebody is running, and there is a smell of burning paper.')),
      pick('Leave it.', undefined, note('You put the bar back on the wagon, quietly, the way one closes somebody else\'s gate.')),
    ] }),
  ],
  door_tube: (c) => [
    note('The brass is worn bright at the height of a mouth. When you bend down to it, you can hear a clock ticking on the other end.'),
    say(TUBE, 'You have been standing there for some time. It is cold. What do people here call the pass?', { emotion: 'neutral', choices: [
      ...(knows(c, 'pass_word') ? [pick('Thandi Seedhi. The Cold Stair.', { event: 'station_invited', decide: { station_entry: 'invited' } }, say(TUBE, 'Yes. And the people who emptied the village did not know that. Come in, please. Wipe your boots, she has just swept.'))] : []),
      pick('Open this door. That is an order.', undefined, say(TUBE, 'I am afraid I have been retired for some time. Good afternoon.')),
      pick('I do not know what they call it.', undefined, say(TUBE, 'That is honest. Then ask somebody who lives here, or read what is written on the stones. I will be here.')),
      ...(knows(c, 'kestrel_message') ? [pick('"They will send someone kind."', undefined, say(TUBE, 'Ah. So you did find it. That was not a password, that was a hope. I still have to ask you about the pass.'))] : []),
    ] }),
  ],
  // --- the rooms ----------------------------------------------------------------------------------------------------
  listen_chart: (c) => [note('A chart in pencil, every night since January. Who called, on which line, and whether anybody answered.'), note('Garuda, 02:10, no. Outpost, 02:31, no. Kuhasa, 05:40, yes. Beside that, in quotation marks: "received".', { effect: { intel: 'answered_calls' } }), ...when(knows(c, 'received'), note('Naik Thapa told you that word himself. Somebody down here heard it at the same moment as he did.'))],
  listen_keys: () => [note('Sixty keys, polished by thumbs. Five of the lamps are lit: Himshikhar, Garuda, Kuhasa, Junction, Headwall. From this chair you could have heard every word anybody in the valley has said this winter.')],
  bunk_calendars: () => [note('Calendars, one nail to a year. 1967 to 1994, with a crest and a pay parade marked in red. Then a gap where the wall is a little cleaner.'), note('Then 2007, and every year since. No crest. Each day has been ticked, with a different pen but always the same small tick.', { effect: { intel: 'watch_kept' } })],
  bunk_beds: (c) => [note('Four beds, made by soldiers. A card on each one: MEHER, KEEP OFF THE MAPS. ARVIND. J. LEPCHA. K. THAPA, BED 5 IS THE FLOOR.', { effect: { intel: 'kestrel_beds' } }), by(c, { rohan: note('Her pencil is on the crate beside the bed, sharpened at both ends. She has always done that. She was here, and she was bored enough to label things.') }, note('The bolt of this room is on the inside.'))],
  type_machine: (c) => [note('A field typewriter, older than anybody who still uses it. There is a sheet in it: TO ALL RESIDENTS OF SONAPANI. Next to it lies a copy, in case the first one smudged.'), note(knows(c, 'same_machine') ? 'You type one word. The e drops below the line. You had three papers and one machine, and here is the machine.' : 'You type one word. The e drops below the line, as it does in both of the evacuation letters.', { effect: { intel: 'typed_here' } })],
  type_manual: (c) => [note('"Relay, Operation and Shutdown. Chapter four: four minutes, four switches, key out before shutdown." It is open at that page. The author is Captain I. Pant, Engineers, 1988.', { effect: { intel: 'relay_author' } }), ...when(knows(c, 'four_minutes'), note('Whoever shut the relay down needed no instructions. He had written them.'))],
  plant_board: (c) => [note('Four switches, one minute each, and a key on a string. One pump for the whole station, and it is held together with bicycle tubes.'), ...when(knows(c, 'half_sign'), note('KEY OUT BEFORE SHUTDOWN. This is the other half of the enamel sign in the relay bunker.'))],
  old_phone: (c) => {
    const s = c.story, kept = s?.decided('stanzin') === 'vouched', wired = s?.decided('junction') !== 'passed';
    if (s?.did('stanzin_thanked')) return [say(kept ? STANZIN : LINE, kept ? 'Still here, sir. I have written down that you rang, and then I rubbed it out again. This line does not exist, does it?' : 'Outpost signals. Is there anything else, sir? I am supposed to keep the line free.', { emotion: 'neutral' })];
    if (!wired) return [note('You lift it. There is a click, and then only wind. The line is open somewhere between here and the outpost. If anybody knew where the junction is, it could be mended.')];
    return kept ? [
      say(STANZIN, 'Outpost, Wangdus. I am sorry, but this is not a line. I mean it is not on my board. I mean, who is that?', { emotion: 'surprised' }),
      say(STANZIN, 'Oh. Good. Excuse me, I am standing up. Sir, I know that you signed for me. I will not mention it. I only wanted to say that I will not mention it.', { emotion: 'confident', strength: 0.5, effect: { event: 'stanzin_thanked', intel: 'old_line' } }),
      say(STANZIN, 'It goes through the junction, over the old trunk. No radio in it anywhere. Nobody at Sector can hear this one. I shall put a cushion beside it.', { emotion: 'focused' }),
    ] : [
      say(LINE, 'Outpost signals, Lance Naik Bedi. Who is speaking, please, and on whose authority?', { emotion: 'neutral', effect: { event: 'stanzin_thanked' } }),
      say(LINE, 'I have no such line on my sheet, sir. I will have to report it to Sector. Would you like to give me a reason that I can write down?', { emotion: 'concerned', strength: 0.4 }),
      note('You hang up. For a line like this you would need somebody on the other end who can keep it out of a book.'),
    ];
  },
  sarita: (c) => {
    const s = c.story, way = s?.decided('station_entry'), V = nameOf(c, 'vikram');
    if (s?.did('second_shot')) return [say(SARITA, 'Not now. Take his other arm, or get out of the doorway.', { emotion: 'determined', gesture: 'talkFirm' })];
    return [
      say(SARITA, way === 'forced' ? 'You are the ones who do not knock. I was burning letters for ten minutes because of you. They were not even secret. They were his.' : way === 'unnoticed' ? 'Nobody comes up the back. I nearly hit you with a kettle. Next time, call out.' : 'So you know what the pass is called. That puts you ahead of everybody with a signature. There is tea. It is bad.', { emotion: way === 'forced' ? 'angry' : 'neutral', strength: 0.6, gesture: 'talk', reaction: 'concerned' }),
      by(c, { vikram: say(SARITA, 'And you are Rawat\'s boy. Vikram. You used to steal our apricots. You have been standing in that passage with a face like a tax letter.', { emotion: 'surprised', strength: 0.5, gesture: 'present', reaction: 'sad' }) }, V && beside(c, 'vikram') ? say(V, 'Sarita. They tied that hand to the desk, in school. I see that it did not help.', { emotion: 'sad', strength: 0.6, gesture: 'talkRelaxed' }) : say(SARITA, 'You are looking at my hands. Yes. The left one. They tied it to the desk when I was six, and I learned to write with both, to annoy them.', { emotion: 'confident', strength: 0.4, gesture: 'present' })),
      say(SARITA, 'I am Sarita Negi. Dhanraj is my father-in-law. I walk past his window every night with a lamp, so that he knows somebody does. He thinks that I moved to the plains.', { emotion: 'sad', strength: 0.5, gesture: 'talkRelaxed', effect: { event: 'sarita_heard' }, reaction: 'surprised', choices: [
        pick('He lights his stove every morning. He is waiting for somebody.', undefined, say(SARITA, 'I know what he is waiting for. It is behind a door downstairs. Go and read it. Then you may tell me how I should have put it in a letter.', { emotion: 'sad', gesture: 'talkFirm' })),
        pick('Why did you empty the village?', undefined, say(SARITA, 'Because the honest letters were sent back. A false one takes four days. People pack for a false letter. It has a crest on it.', { emotion: 'determined', gesture: 'talkFirm', reaction: 'concerned' })),
        pick('Where is Kestrel?', undefined, say(SARITA, 'Up at the works, helping him to measure. They ate all the lentils. The girl put a label on my kettle that says KETTLE.', { emotion: 'confident', strength: 0.4, gesture: 'talk', reaction: 'surprised' })),
      ] }),
    ];
  },
  joshi: (c) => {
    const s = c.story, R = nameOf(c, 'rohan');
    if (s?.did('joshi_heard')) return [say(JOSHI, s.did('second_shot') ? 'Please do not wait for me, sir. I can crawl very fast. I have practised.' : 'It itches under the splint. Mrs Negi says that is the bone thinking.', { emotion: 'concerned', strength: 0.5 })];
    return [
      ...(R && beside(c, 'rohan') ? [say(R, 'It is Joshi. The sentry from Himshikhar. He is alive. He is trying to salute lying down.', { emotion: 'surprised', gesture: 'talk' })] : by(c, { rohan: [note('He is trying to salute lying down. You have looked for this man for two days, and you had stopped saying his name aloud.')] }, [note('The badge on the chair says Himshikhar Relay. This is the sentry who was not there.')])),
      say(JOSHI, 'I should not have left the post, sir. I rang through at two, and nobody answered. I rang again. So I went to look.', { emotion: 'sad', strength: 0.8, gesture: 'talkNervous', reaction: 'sad' }),
      say(JOSHI, 'There was a lamp on the path. I ran after it. That was my mistake, sir, the running. I went over the edge by the third culvert.', { emotion: 'concerned', reaction: 'focused' }),
      say(JOSHI, 'The lamp came back for me. It was the old gentleman, and he carried me with that lady, all night. He said "I am so sorry" the whole way. I thought, that is a strange kind of enemy.', { emotion: 'surprised', strength: 0.4, effect: { intel: 'joshi_post' }, choices: [
        pick('You went to look. That is what a sentry is for.', { event: 'joshi_heard', trust: { joshi: 8 } }, say(JOSHI, 'Thank you, sir. Could you perhaps say that to my havildar as well? In those words?', { emotion: 'confident', strength: 0.6 })),
        pick('Have they kept you here?', { event: 'joshi_heard' }, say(JOSHI, 'They asked if I wanted to be carried down or to stay until the bone was set. I stayed. It is warm. I know I should have reported it, sir. The telephone in there only rings, it never answers.', { emotion: 'concerned', strength: 0.5 })),
        pick('Who shut down the relay?', { event: 'joshi_heard' }, say(JOSHI, 'He did. The old gentleman. He told me straight away. He wanted to know if he had frightened me.', { emotion: 'surprised', strength: 0.5, reaction: 'surprised' })),
      ] }),
      say(JOSHI, 'He is in the gauge room, sir. At the end of the passage. Please do not shout at him. He counts everything twice, and then he counts us.', { emotion: 'focused', strength: 0.4 }),
    ];
  },
  // --- the engineer -------------------------------------------------------------------------------------------------
  pant: (c) => {
    const s = c.story, o = c.objective, way = s?.decided('station_entry');
    if (o === 'm3_decide') return sentence(c);
    if (o !== 'm3_pant') return [say(PANT, s?.decided('pant') === 'arrested' ? 'I have written down the readings for the next six hours, as they ought to be. If they are not like that, please run.' : s?.did('second_shot') ? 'The wheel turns to the right. Fifty-two turns. I have counted them every night for twenty years.' : 'Please do not lean on the third gauge. It is shy.', { emotion: 'concerned', gesture: 'talkRelaxed' })];
    return [
      say(PANT, way === 'forced' ? 'You have broken the bolt. It was a good bolt. Never mind. I should have opened, I was looking for my other shoe.' : way === 'unnoticed' ? 'You have needles on your collar. So you came by the shaft. I drew that shaft, and I have never dared to climb it. Is it very high?' : 'Two, three, four of you, with the one by the vehicle. Good. Forgive me. I count people. It is a habit that came too late.', { emotion: way === 'forced' ? 'sad' : 'neutral', strength: 0.6, gesture: 'talk', reaction: 'focused' }),
      say(PANT, 'Ishwar Pant. Engineers, once. I wrote your two letters, and I put out your relay. There is nobody behind me. I am sorry if you had expected somebody larger.', { emotion: 'neutral', gesture: 'present', reaction: 'surprised', choices: [
        pick('You frightened forty-one people out of their houses.', undefined, say(PANT, 'Yes. I practised on a kinder version, and nobody would have packed for it. I am told that they are warm, and that they are very angry. I hold on to the first part.', { emotion: 'sad', gesture: 'talkRelaxed' })),
        pick('Why not simply tell the army?', undefined, say(PANT, 'I sent it to the army three times. I kept the receipts. I used to be the army.', { emotion: 'concerned', strength: 0.7, gesture: 'talkFirm', reaction: 'sad' })),
        ...(c.player === 'nandita' ? [pick('I built a whole invasion out of your typing.', { event: 'theory_withdrawn' }, say(PANT, 'Was it a good one?', { emotion: 'surprised', strength: 0.5, gesture: 'talk' }), say(c.playerName, 'It was excellent. It explained everything. That should have worried me.', { emotion: 'sad', strength: 0.5 }))] : [pick('Our intelligence says that you are an army.', undefined, say(PANT, 'With one typewriter? I am flattered. Was it a good theory?', { emotion: 'surprised', strength: 0.5, gesture: 'talk' }), say(PANT, 'The good ones explain everything. That is how one can tell.', { emotion: 'neutral', gesture: 'talkRelaxed' }))]),
      ] }),
      say(PANT, 'Come and look at the sixth gauge. The red one. That is Chhaya Tal, above the headwall. There was a puddle up there when I was a lieutenant. Now it is a lake, behind a heap of gravel and old ice.', { emotion: 'focused', gesture: 'present', effect: { intel: 'the_lake' }, reaction: 'concerned' }),
      ...when(knows(c, 'level_clicks'), say(PANT, 'You have heard it already, I think. Two clicks. That is this needle. Lieutenant Bhandari said that somebody clever would fall in love with it.', { emotion: 'confident', strength: 0.4, gesture: 'talk' })),
      say(PANT, 'It has gone up for seven months. When it reaches the lip, all of it comes down in one night. Himshikhar, the junction, Sonapani, and then Devgarh, which has a school.', { emotion: 'concerned', gesture: 'talkFirm', reaction: 'concerned' }),
      say(PANT, 'So I want to open it first. One cut, on the eastern side, where there is only an empty gorge. Slowly. Kestrel is up there now, checking my sums. Your captain thought I was mad. He stayed to prove it, and then he sent for a shovel.', { emotion: 'determined', gesture: 'present', effect: { event: 'pant_heard', intel: 'pants_plan' }, reaction: 'surprised', choices: [
        pick('And if you are wrong about the ground?', undefined, say(PANT, 'Then I am the man who drowned the valley. I have thought about that sentence. There is nobody else who will do the sum, so I do it again every evening.', { emotion: 'sad', gesture: 'talkRelaxed', reaction: 'concerned' })),
        pick('Who else is blasting in this hill?', undefined, say(PANT, 'Saral Headworks. They say that they are repairing their plug. One does not repair a plug with that much noise. I have asked them to stop. They sent a man with a very clean collar.', { emotion: 'angry', strength: 0.4, gesture: 'talk', reaction: 'focused' })),
      ] }),
      say(PANT, 'You should not believe me. Nobody has, and they were not stupid. The letters are on my desk, down the ramp. Read the stamps, not the letters. Then come back up and do what you have been told to do.', { emotion: 'neutral', gesture: 'talkFirm', reactionGesture: 'listenAccept' }),
    ];
  },
  // --- the drawing office -------------------------------------------------------------------------------------------
  file_one: () => [note('Two pages, typed, no spelling mistakes. "A lake that is not on the map cannot be answered for by those who live below it." Sent to Sector two years ago in March.'), note('Stamped across it: RETURNED. NO STATION OF THIS NAME. NO FILE.', { effect: { intel: 'first_warning' } })],
  file_two: () => [note('The second one is shorter. He has learned something. Sector sent it on to Saral Headworks for comment, and Saral wrote back that the plug was certified in 2011.'), note('On the margin, in green ink: "Noted." Then a full stop, pressed so hard that it went through the paper.', { effect: { intel: 'second_warning' } })],
  file_three: (c) => third(c),
  draw_register: () => [note('Every sheet that was ever drawn here, in four hands. Sheets 1 to 13 have a tick. Sheet 14: "Gallery Two, as driven, 2006".'), note('It is crossed out in red ink: WITHDRAWN. Below it, small, in pencil: "Not burned. Under mess accounts."', { effect: { intel: 'register_note' } })],
  plan_chest: (c) => [note('Five drawers, each one labelled. They stick, and they are heavy, and the last one to open them had cold hands: there are candle drips on the wood.', { choices: [
    pick('Survey 1979', undefined, note('Contours of the headwall. The moraine is drawn as a neat brown triangle, by somebody who had never slept on it.')),
    pick('Gallery One', undefined, note('Sheets 1 to 9. The gallery runs north, straight and honest, and stops at the headwall. On every sheet someone has rubbed something out next to Door Four, and the paper is thin there.')),
    pick('Doors', undefined, note('Door Four, twice. In the first drawing the wheel is on the dry side. In the second, from 2007, it is on the wet side, and next to it stands: "So that it can never again be done to somebody else."', { effect: { intel: 'wet_side' } })),
    pick('Mess accounts', { event: 'chest_opened', intel: 'gallery_two' }, note('Onions, lamp oil, onions. Under them lies a folded sheet of linen. SHEET 14, GALLERY TWO, AS DRIVEN.'), note('A second gallery. It leaves the first one behind Door Four and goes east, under the moraine. The last forty metres are drawn in blue: water. It passes exactly below the place where Pant wants to cut.'), ...(knows(c, 'pants_plan') ? [note('He does not know. He was posted away the winter they drove it, and he believes the plan on his wall.')] : [])),
    pick('Leave it for now', undefined, note('You push the drawer shut. It needs a shoulder.')),
  ] })],
  box_originals: (c) => (c.objective === 'm3_water' ? [
    note('The stamped originals, the receipts, and the only true drawing are in here. The water stands at your ankles and is getting colder. If you stay for this, nobody closes the door. The lower level is lost, and the way through the gauge gallery with it.', { choices: [
      pick('Carry the archive out. Leave the door.', { event: 'archive_saved', decide: { water: 'archive' } }, note('You take the crate on your shoulder. It weighs as much as a child. The third box stands beside it, and the drawing is still in the chest.'), say(c.squadName, mate(c, 'I will take what you hand me. Quickly. This water has been waiting for twenty years.', 'Hand me things. Anything. I will make two trips if I have to.'), { emotion: 'determined' })),
      pick('Not yet.', undefined, note('You let go of the lid.')),
    ] }),
  ] : [note(c.story?.decided('water') === 'door' ? 'The crate has floated, tipped over and sunk. Grey pulp, and here and there half a stamp. Nobody will ever be shown this.' : 'Receipts, postmarks, stamped originals. He has kept every one. The crate stands on the floor because the shelves are full. It is the lowest thing in the station.')]),
  door_names: (c) => [
    note(`CLOSED FROM THIS SIDE, 14 OCTOBER 2006. Mohan Negi. Tashi Namgyal. Iqbal Hussain. Suresh Koli. Bir Bahadur. Joginder Pal. Anthony Das.`, { effect: { intel: 'seven_names', event: 'names_read' } }),
    note('Somebody cut the letters with a chisel, not very well, and then went over them again until they were good. There is a little oil lamp, and it has been filled today.'),
    ...by(c, { vikram: [note('Seven boxes, one lorry. You carried Mohan\'s from the tailgate to his father\'s door. You remember thinking that a man should be heavier than that.', { effect: { intel: 'light_boxes', event: 'coffins_told' } })] }, beside(c, 'vikram') ? [say(nameOf(c, 'vikram')!, 'I carried these. In 2006. Seven, from the lorry down to the doors. "An avalanche," they said. They were light. I told a captain. He said that I was tired.', { emotion: 'sad', strength: 0.9, gesture: 'talkRelaxed', effect: { intel: 'light_boxes', event: 'coffins_told' }, reaction: 'sad' })] : []),
  ],
  tape_marks: (c) => [note('Chalk, every metre and a half, each one initialled M.B. At the end of the row, a small tag: "11 m more than the plan. Where do they go?"', { effect: { intel: 'eleven_metres' } }), by(c, { rohan: note('She has underlined "where" twice. That is Meher being furious.') }, note('She did not write a report. She wrote a question where the next person would walk past it.'))],
  wall_plan: () => [note('STATION DHRUVA, AS DRIVEN 1966 TO 1979. It is a copy, and the ink is much younger than the title. North of Door Four somebody has shaded everything in and written: rock.'), note('The lower gallery is given as thirty-one metres. A shaft, V1, is marked with two little lines where its height ought to be.', { effect: { intel: 'wall_plan' } })],
  float_wall: () => [note('Six floats on six wires. Five of them hardly move. The sixth has a red mark, and somebody has had to nail a longer board underneath it. Twice.')],
  // --- the wet side -------------------------------------------------------------------------------------------------
  door_sign: () => [note('SHUTS FROM THIS SIDE ONLY. REPAIRED 2007. The gearbox has been mounted on the wet side, against every rule of the trade. Whoever winds this door shut will be standing in front of the water.', { effect: { intel: 'wet_side' } })],
  door_wheel: (c) => (c.objective === 'm3_water' ? [
    note(`Fifty-two turns. The door will hold, and the gauge gallery behind it will stay open for a while: that is your way back${knows(c, 'shaft') ? ', or the shaft' : ''}. The drawing office has water on its lowest shelf already. What is on the floor there will be pulp.`, { choices: [
      pick('Wind the door shut.', { event: 'door_wound', decide: { water: 'door' } }, note('Fifty. Fifty-one. Fifty-two. The steel meets the frame with a sound like a full stop. On the other side of it, seven names are dry.'), say(c.squadName, mate(c, 'So that is how it sounds from in here. Come. Round by the gallery, before it changes its mind.', 'It is shut. We are on the wrong side of it, but it is shut. This way, along the gallery, come on!'), { emotion: 'determined' })),
      pick('Not yet.', undefined, note('You let go. The wheel does not move by itself. It never has.')),
    ] }),
  ] : [note('A wheel, greased this week. It takes a good pull to move it at all. You turn it back again until it stands where it stood.')]),
  saral_bars: () => [note('GALLERY ONE. SARAL HEADWORKS. NO ENTRY, 2011. Behind the bars the tunnel goes on, straight north, towards the lake. The padlock is new, and so are the wheel tracks.', { effect: { intel: 'saral_gate' } })],
  gallery_leaves: () => [note('Deodar needles, and a few brown leaves, quite dry. The nearest tree is above you, through forty metres of rock.', { effect: { intel: 'cold_draught' } })],
  gallery_lamp: () => [note('The flame does not stand up straight. It leans east, towards the wet chamber, and it never stops leaning.', { effect: { intel: 'lamp_lean' } })],
};

/** The third warning. Aditya Menon finds his own hand on it, or somebody finds it for him. */
function third(c: DialogueContext): DialogueLine[] {
  const s = c.story, A = nameOf(c, 'aditya'), page = note('Not a letter this time, but a page from somebody else\'s list. Weekly digest, sixty items. Number fourteen: "Civil engineer, retired. Lake. Unverified." It went to Task Force Vajradhar.'), dist = note('Below it is the distribution list. Sector, District, Task Force, Outpost. And last: Saral Headworks, Transport. The movement orders went out on the same list.', { effect: { intel: 'no_spy' } });
  if (c.player === 'aditya') return s?.has('initials') ? [note('Fourteen of sixty. You know the number by heart already.')] : [
    page, note('There are initials next to it. A.M. The A has the little hook that your father used to tease you about.', { effect: { intel: 'initials' } }), note('You remember that evening. You were pleased, because you had finished before dinner.'),
    dist,
    say(c.squadName, mate(c, 'Sahib? You have stopped breathing.', 'Sir? What is it?'), { emotion: 'concerned', gesture: 'talk', choices: [
      pick('These are my initials. I signed it, and I did not read it.', { event: 'initials_owned', decide: {} }, say(c.squadName, mate(c, 'Yes. I saw it before you did. I was waiting to see what you would do. Good.', 'There are sixty things on that page, sir. I would not have. I mean, nobody would. That is not what I mean either.'), { emotion: 'sad', strength: 0.6 })),
      pick('Nothing. A list. Let us go on.', { event: 'initials_hidden' }, say(c.squadName, mate(c, 'As you say.', 'Yes, sir. A list.'), { emotion: 'concerned', strength: 0.6 })),
    ] }),
  ];
  return [
    page, note('Next to it are two initials, quick and tidy: A.M.', { effect: { intel: 'initials' } }), dist,
    ...(A && beside(c, 'aditya') ? [
      say(A, 'Item fourteen. Those are mine. You need not look at me like that, I am already doing it.', { emotion: 'sad', strength: 0.9, gesture: 'talkRelaxed', reaction: 'concerned' }),
      ...by(c, { rohan: [say(c.playerName, 'There are sixty items on that page, sir.', { emotion: 'concerned' })] }, []),
      say(A, 'There were sixty. I remember being pleased that I had finished before dinner.', { emotion: 'sad', strength: 0.7, gesture: 'talk', choices: [
        pick('You will have to say that aloud, to somebody who can act on it.', { event: 'initials_owned' }, say(A, 'I know. I would like to be the one who says it. If you can wait that long.', { emotion: 'determined', strength: 0.6 })),
        pick('Nobody else needs to see this.', { event: 'initials_hidden' }, say(A, 'That is kind. Please do not be kind to me about this.', { emotion: 'sad', strength: 0.8 })),
      ] }),
    ] : [note(`${c.officerName} is standing by the vehicle at this moment, wondering why nobody was ever told.`, { choices: [
      pick('Put it in your pocket and ask him yourself.', { event: 'initials_owned' }, note('You fold the page once. It will be a short conversation, and he will not make it easier for himself.')),
      pick('Leave it with the others.', { event: 'initials_hidden' }, note('You put it back in its place. It stays a list, with sixty things on it.')),
    ] })]),
  ];
}
/** What becomes of him. He makes no attempt to help himself. */
function sentence(c: DialogueContext): DialogueLine[] {
  const s = c.story, drawing = knows(c, 'gallery_two'), order = c.squad === 'vikram' ? 'I carried coffins for that signature once already. I would like to know what I am carrying this time.' : 'The order says detain. It also says touch nothing. We have touched quite a lot.';
  return [
    say(PANT, 'You have read them. You have the face for it. Everybody has gone that colour, except the ones who should.', { emotion: 'sad', strength: 0.6, gesture: 'talkRelaxed', reaction: 'concerned' }),
    ...when(s?.did('initials_owned') && c.player === 'aditya', say(c.playerName, 'Item fourteen. That was me.', { emotion: 'sad', strength: 0.8 }), say(PANT, 'Ah. I had wondered about A.M. You have a very decent hand, Captain. I was sure that you would write back.', { emotion: 'sad', strength: 0.7, gesture: 'talk', reaction: 'sad' })),
    ...when(drawing, say(PANT, 'You have been in the mess accounts. No? You have onion skin on your sleeve. There is nothing in there but onions.', { emotion: 'surprised', strength: 0.4, gesture: 'talk' })),
    say(c.squadName, order, { emotion: 'concerned', strength: 0.6, gesture: 'talkFirm' }),
    say(PANT, 'I will tell you what I would do. I would not trust me. I am tired, and I have been alone with one idea for twenty years. But the needle does not know that. So what shall we do?', { emotion: 'focused', gesture: 'present', choices: [
      pick('You go on working. One of us stays beside you, always.', { event: 'pant_working', decide: { pant: 'working' } }, say(PANT, 'Beside me. Not behind me. Thank you. I had forgotten that there is a difference.', { emotion: 'confident', strength: 0.6, gesture: 'listenAccept' })),
      pick('You stay in this station until somebody has checked your drawings.', { event: 'pant_held', decide: { pant: 'held' } }, say(PANT, 'That is reasonable. I would only ask you to check quickly. The lake has not been told that we are being careful.', { emotion: 'concerned', gesture: 'listenAccept' })),
      pick('Ishwar Pant, you are under arrest.', { event: 'pant_arrested', decide: { pant: 'arrested' } }, say(PANT, 'Yes. May I put on my other shoe? And would you read the sixth gauge every hour. No, every half hour. Please write that down.', { emotion: 'sad', strength: 0.8, gesture: 'listenAccept' })),
    ] }),
  ];
}
/** Lt Col Sanyal, by telephone. She is not hiding from anybody. She is arranging things. */
function homeOrder(c: DialogueContext): DialogueLine[] {
  const s = c.story, O = c.officerName, p = s?.decided('pant'), w = s?.decided('water');
  return [
    say(O, w === 'door' ? chief(c, 'You are soaked to the hip, and you are carrying nothing. So you chose the door. Sit down for a moment before you tell me what that cost.', 'You shut it. I heard it from up here, through my boots. What did we lose?') : chief(c, 'You came out with paper. While the hill was coming in. I could kiss you, and I could hit you.', 'Boxes. You brought out boxes. I hope to God that they are the right ones.'), { emotion: 'surprised', strength: 0.6, gesture: 'talk', reaction: 'concerned' }),
    ...when(s?.did('initials_owned') && c.officer === 'aditya', say(O, 'You do not have to take that page out again. I can see which one it is. Fourteen. I will tell her myself, tomorrow, to her face.', { emotion: 'sad', strength: 0.8, gesture: 'talkRelaxed', reaction: 'sad' })),
    ...when(c.officer === 'nandita', say(O, 'I had an army behind that pass. I had its order of battle. I withdraw it. All of it. I would like somebody to write down that I said that without being asked.', { emotion: 'sad', strength: 0.5, gesture: 'talkFirm', effect: { event: 'theory_withdrawn' } })),
    say(O, chief(c, 'She is on the line. She has been holding for ten minutes, and she has been humming.', 'Sector is holding for you. She asked how your day was.'), { emotion: 'concerned', gesture: 'present' }),
    say(SANYAL, s?.decided('briefing') === 'guarded' ? 'There you are. I know that you have not told me everything, my dear, and I am not offended. Are your feet dry?' : 'There you are. You have been under that hill for two hours, and I have had two cups of very bad coffee on your account. Are your feet dry?', { emotion: 'confident', strength: 0.4 }),
    say(SANYAL, p === 'arrested' ? 'You have the old gentleman. Good. Be nice to him, he used to be somebody.' : p === 'working' ? 'And he is not in handcuffs. I see. I will not ask twice today. I will ask tomorrow, over tea.' : 'You are holding him there. That is nearly what I wrote. We shall call it that.', { emotion: 'focused', reaction: 'concerned', choices: [
      pick('There is a lake above this valley.', undefined, say(SANYAL, 'There is a rumour of a lake. There has been one for years. If I move twelve hundred people for a rumour, and it is only a wet summer, nobody will ever move for me again.', { emotion: 'neutral' })),
      pick('Three letters came to your desk.', undefined, say(SANYAL, 'They came to a desk. Tomorrow, please. Not over a wire. I would like you to be able to see my face when I answer that.', { emotion: 'concerned', strength: 0.5 })),
    ] }),
    say(SANYAL, 'Now listen. The people from Sonapani are at the school in Devgarh, and by the weekend there will be a journalist. I want them home. Tomorrow. If there is smoke over their own roofs, nobody will ask me about a lake.', { emotion: 'determined', strength: 0.6, effect: { intel: 'home_order' }, reaction: 'surprised' }),
    say(SANYAL, 'I will be in the school kitchen at noon. Bring everybody. I have sweets.', { emotion: 'confident', strength: 0.4 }),
    say(O, chief(c, 'Home. She wants to put them back underneath it, as proof.', 'She wants them back in Sonapani. Below that thing. So that it looks as if nothing is wrong.'), { emotion: 'angry', strength: 0.7, gesture: 'talkFirm', reaction: 'determined' }),
  ];
}
