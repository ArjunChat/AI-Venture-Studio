import { holds } from '../campaign/rules';
import type { Exchange } from '../story/overheard';
import type { PersonId } from '../story/people';
import type { Remark } from '../story/remarks';
import { pick, say } from './kit';
import type { Talk, Tone, Topic } from './living';

const field = (t: Talk) => t.field && t.who !== t.officer, squad: PersonId[] = ['vikram', 'rohan', 'aditya'], as = <T,>(id: string, m: Partial<Record<string, T>>, or: T) => m[id] ?? or;
const early = (t: Talk) => !t.did('gate_opened'), before = (t: Talk) => t.did('facts_heard') && !t.decided('finale');

/** What people bring up themselves in Mission 06, and what they can be asked. */
export const TOPICS_06: Topic[] = [
  { id: 't6_quiet', who: squad, weight: 70, when: (t) => field(t) && early(t), lines: (t) => [ say(t.me, as(t.who, {
    vikram: 'I dreamt about this place when I was a boy. In the dream it was a cow. A big black cow that lay across the valley, and nobody was to wake her.', rohan: 'There is nobody here to fight. I keep looking for somebody. It would be so much easier if there were somebody.', aditya: 'I have caught myself writing the report in my head. In the report we already know what to do.' }, ''), { emotion: 'concerned', strength: 0.4, gesture: 'talkRelaxed', effect: { topic: 't6_quiet' } }) ] },
  { id: 't6_low', who: squad, weight: 84, when: (t) => field(t) && t.has('lake_low') && early(t), lines: (t) => [ say(t.me, as(t.who, {
    vikram: 'When a spring dries up, my grandmother went and looked for the wet place. There always is one. Water does not stop. It only stops telling you.', rohan: 'It is going down! That is good. Is that not good? Why does nobody look as if it were good?', aditya: 'We have been afraid of the wrong direction. I should like to have that engraved somewhere.' }, ''), { emotion: 'focused', strength: 0.5, gesture: 'talk', effect: { topic: 't6_low' } }) ] },
  { id: 't6_wet', who: squad, weight: 86, when: (t) => field(t) && t.did('door_seen') && !t.did('facts_heard'), lines: (t) => [ say(t.me, as(t.who, {
    vikram: 'They hung their lamps up tidily. That is what I noticed. The water was coming, and they hung up their lamps.', rohan: 'I put my hand on the scratches. My hand fits. I wish that I had not done that.', aditya: 'One man on the dry side. He had the handle, and he could hear them. I have thought about him more than about the seven. That is probably wrong.' }, ''), { emotion: 'sad', strength: 0.7, gesture: 'talkSad', reaction: 'sad', effect: { topic: 't6_wet' } }) ] },
  // --- before it is decided: what each of them has been carrying since the first morning
  { id: 't6_bye_vikram', who: ['vikram'], weight: 98, when: (t) => field(t) && before(t), lines: (t) => [
    say(t.me, t.did('coffins_dhanraj') ? 'I have told Dhanraj about the boxes. He said: I know. Then he gave me tea. Twenty years I was afraid of that cup of tea.' : 'I have not told Dhanraj about the boxes. I had him in front of me for a whole day. If I do not come down, you tell him. If I do come down, ask me every hour whether I have done it.', { emotion: 'sad', strength: 0.7, gesture: 'talkRelaxed', reaction: 'sad' }),
    say(t.me, 'My mother asked me in 1988 whether I was going to belong to the army or to the valley. I said, to both. She said, then you will always be late for one of them.', { emotion: 'neutral', strength: 0.4, gesture: 'talkRelaxed', choices: [
      pick('You were in time this morning.', { topic: 't6_bye_vikram' }, say(t.me, 'For which one? No. Do not answer. I like it better as a question.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' })),
      pick('I would not have found one stone up here without you.', { topic: 't6_bye_vikram' }, say(t.me, 'You would have found the stones. You would have stepped on them.', { emotion: 'confident', strength: 0.5, gesture: 'talkRelaxed' })),
    ] }) ] },
  { id: 't6_bye_rohan', who: ['rohan'], weight: 98, when: (t) => field(t) && before(t), lines: (t) => [
    say(t.me, 'Can I ask you something? How do you know whether you are frightened, or whether you are right? From the inside, I mean. It feels exactly the same.', { emotion: 'concerned', strength: 0.6, gesture: 'talkNervous', choices: [
      pick('Count to ten. If you still think it at ten, you are right.', { topic: 't6_bye_rohan' }, say(t.me, 'I got to seven. No, wait. I am still counting. Ten. Oh. That is annoying.', { emotion: 'surprised', strength: 0.5, gesture: 'talk', reaction: 'confident' })),
      pick('You do not. You look at who else is in the room, and then you decide.', { topic: 't6_bye_rohan' }, say(t.me, 'That is what I have been doing all night. I thought that it was a bad habit.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' })),
    ] }) ] },
  { id: 't6_bye_aditya', who: ['aditya'], weight: 98, when: (t) => field(t) && before(t), lines: (t) => [
    say(t.me, t.did('initials_owned') ? 'I have said it to Rao, and I have said it to Pant. It gets shorter every time. "I initialled it, and I had not read it." In the beginning it took me a quarter of an hour.' : 'There is a page with my initials on it. You have seen it, I think. You have been very polite about it. I would rather that somebody were not polite.', { emotion: 'sad', strength: 0.7, gesture: 'talk', reaction: 'concerned', choices: [
      pick('You are here now. You have read it now.', { topic: 't6_bye_aditya' }, say(t.me, 'Two years late, and on the spot. I suppose that one could have that printed on a card.', { emotion: 'neutral', strength: 0.4, gesture: 'talkRelaxed' })),
      pick('It was not a small thing. You know that.', { topic: 't6_bye_aditya' }, say(t.me, 'Thank you. You have no idea how many people have told me that it was a small thing.', { emotion: 'confident', strength: 0.5, gesture: 'listenAccept' })),
    ] }) ] },
  { id: 't6_done', who: squad, weight: 96, when: (t) => t.did('water_done') && t.who !== t.officer && t.decided('door_by') !== t.who, lines: (t) => { const lost = t.did('four_lost') || t.did('lake_lost'); return [ say(t.me, lost ? as(t.who, {
    vikram: 'When somebody dies in my village, one goes and sits there. One does not say anything. We could do that.', rohan: 'I keep wanting to count us. I am not going to do it now.', aditya: 'Later there will be somebody who tells us that we did everything right. I should like to be out of the room by then.' }, '') : as(t.who, {
    vikram: 'I am going to take my boots off now. I have not taken them off for four days. You may want to stand over there.', rohan: 'Everybody is here. I counted. I counted twice, and then I let Pant count, and he got the same number.', aditya: 'I have just asked somebody whether he would like some tea. It was not an order. He was quite confused.' }, ''), { emotion: lost ? 'sad' : 'confident', strength: 0.7, gesture: 'talkRelaxed', effect: { topic: 't6_done' } }) ]; } },
];

export const REMARKS_06: Remark[] = [
  { id: 't6_ice', on: { place: 'staff' }, say: { vikram: 'Do not step under the ice. It has forgotten what it was lying on.', rohan: 'It looks like a table that somebody has pulled the cloth out from under. The wrong way round.', aditya: 'That was the surface. On Thursday that was the surface.' } },
  { id: 't6_cut', on: { place: 'the_cut' }, say: { vikram: 'If it goes, it goes down there. The Kharak gorge. There is nothing in it, not even a bad reputation.', rohan: 'It is so narrow. That is all there is between the lake and, well. Everything.', aditya: 'Stakes, a wire, a flask of tea. I have seen brigades with a worse plan.' } },
  { id: 't6_yard', on: { place: 'headworks' }, say: { vikram: 'Somebody has swept in front of that hut. For fifteen years nobody lives here, and somebody sweeps.', rohan: 'There is a handrail. In the middle of nowhere, somebody thought of a handrail!', aditya: 'Forgotten in 2011. One can see the day. The calendar still hangs there.' } },
  { id: 't6_key', on: { event: 'gate_opened' }, say: { vikram: 'It opens. All these years, and it was a padlock from the bazaar.', rohan: 'He really did give us the right key. I was not sure. I did not say so.', aditya: 'Mind your heads. And nobody says that it is quiet.' } },
  { id: 't6_hooks', on: { intel: 'last_shift' }, say: { vikram: 'Do not touch the cups. I know that you would not. I say it to myself.', rohan: 'They had drawn a ring around the ration lorry. There would have been oranges.', aditya: 'Six coats. The army told seven families that it had been snow. Somebody has walked past these coats, and then gone and typed that.' } },
  { id: 't6_spring', on: { intel: 'gallery_runs' }, say: { vikram: 'There is your wet place. Drink some of it, if you like. It was a glacier yesterday.', rohan: 'So this is where it goes. Three metres of a whole lake, and it comes out here, between two stones.', aditya: 'Everybody has been looking at the top of that bank. It is being taken away from underneath.' } },
  { id: 't6_shaft', on: { event: 'door_seen' }, say: { vikram: 'It shuts from here. Look at the wheel. Whoever built that was thinking about the door.', rohan: 'From this side. It only shuts from this side. Who builds a door like that?', aditya: '"Repaired 2007." They repaired the door. I find that harder to look at than anything else in here.' } },
];
export const OVERHEARD_06: Exchange[] = [
  { id: 't6_cups', between: ['meher', 'lepcha'], when: (s) => !s.did('gate_opened'), lines: [[1, 'You have not slept, Lieutenant.'], [0, 'I have, sir. Between two clicks.'], [1, 'There is no between any more.'], [0, 'It was a short sleep, sir.']] },
  { id: 't6_line', between: ['sarita', 'arvind'], when: (s) => !s.did('gate_opened'), lines: [[1, 'Do you want my gloves?'], [0, 'I have some.'], [1, 'You are not wearing them.'], [0, 'I cannot hold the nail with them on.']] },
  { id: 't6_labels', between: ['meher', 'arvind'], when: (s) => s.did('gate_opened') && !s.did('facts_heard') || (s.did('water_done') && holds(s)), lines: [[1, 'Is that my cup?'], [0, 'It says "gauge".'], [1, 'It used to say "Arvind".'], [0, 'It has been promoted.']] },
];
const tone = (openers: Record<Tone, string>, warm: string[] = [], plain: string[] = [], cool: string[] = []) => ({ openers, small: { warm, plain, cool } });
export const SPEECH_06: Partial<Record<PersonId, ReturnType<typeof tone>>> = {
  vikram: tone({ warm: 'I am listening. So is she.', plain: 'Say it.', cool: 'Now?' }, ['In my language the name of this lake is the same word as for a nap. I have always found that worrying.', 'Walk in the middle. The edge looks like the middle, but it is not.', 'I have had a stone in my boot since midnight. I am keeping it. One should have a small problem.'], ['It will be a clear day. That does not mean anything. It is only weather.', 'Mind the ice.'], ['Yes.', 'Later. If there is one.']),
  rohan: tone({ warm: 'Yes! I mean, yes.', plain: 'Yes?', cool: 'What is it?' }, ['I have written down everybody\'s blood group. I do not know why. It gave me something to do.', 'It is a stupid thing to say, but it is beautiful up here.', 'If you hear teeth, those are mine.'], ['I am all right. Are you all right?', 'It is getting a little lighter. Or I am getting used to it.'], ['Here. Cold, but here.', 'We should go on.']),
  aditya: tone({ warm: 'Go on. I have no other appointments.', plain: 'Yes.', cool: 'If it helps.' }, ['I used to think that courage was a kind of speed. I have met too many slow people this month.', 'When this is over, I shall read something from the first page to the last. Anything. A railway timetable.', 'I have stopped looking at my watch. I recommend it.'], ['One thing after another. It is a good rule, and nobody ever keeps it.', 'Stay on the path.'], ['Not much to say.', 'We have work to do.']),
  nandita: tone({ warm: 'Yes. Sit down, if you can find something dry.', plain: 'Yes?', cool: 'Go on.' }, ['I have underlined the word "probably" so often that I have gone through the paper.', 'Lt Bhandari has corrected one of my numbers. I thanked her. It hardly hurt.'], ['I am trying not to have a theory.', 'Say what you saw. Then say what you think. In that order.'], ['I am thinking.', 'In a moment.']),
};
