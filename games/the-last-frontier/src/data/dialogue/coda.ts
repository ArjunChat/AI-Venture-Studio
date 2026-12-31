import type { CharacterId } from '../../game/characters/CharacterData';
import { outcomeOf, pantThere, stance, type Outcome } from '../campaign/rules';
import { NAMES } from '../story/people';
import { by, nameOf, note, pick, say, when } from './kit';
import type { DialogueContext, DialogueLine } from './mission01';

const { elder: DHANRAJ, sentry: SODHI, signaller: STANZIN, sarita: SARITA, pant: PANT } = NAMES;
type Story = NonNullable<DialogueContext['story']>;
const BLANK: Story = { has: () => false, did: () => false, decided: () => undefined }, of = (c: DialogueContext) => c.story ?? BLANK;
/** How the morning looks: the lake is gone, it is watched, the door is shut, or everything below is under stones. */
export type Morning = 'slow' | 'quiet' | 'door' | 'flood';
export const morning = (o: Outcome | null): Morning => (!o ? 'quiet' : o.flood ? 'flood' : o.ending === 'A' ? 'slow' : o.ending === 'B' ? 'quiet' : 'door');
const FAIR: Outcome = { ending: 'B', flood: false, people: 'safe', door: null, known: 'disputed' };
const out = (c: DialogueContext) => outcomeOf(of(c)) ?? FAIR;
/** Whoever wound the door, if it cost them something. */
const winder = (c: DialogueContext) => { const o = out(c), w = of(c).decided('door_by') as CharacterId | undefined; return o.door && w ? { id: w, how: o.door } : null; };
export const lostOne = (s: Pick<Story, 'has' | 'did' | 'decided'>) => (outcomeOf(s)?.door === 'lost' ? (s.decided('door_by') as CharacterId) : null);
const SHORT: Record<CharacterId, string> = { aditya: 'Captain Menon', nandita: 'Major Rao', rohan: 'Lieutenant Deshmukh', vikram: 'Subedar Rawat' };

// --- the four ------------------------------------------------------------------------------------------------------------
/** One short exchange with each of them: where what they carried since the first morning has got to. */
function one(c: DialogueContext, id: CharacterId): DialogueLine[] {
  const s = of(c), o = out(c), m = morning(o), me = nameOf(c, id) ?? SHORT[id], w = winder(c), gone = w?.how === 'lost' ? w.id : null, hurt = w?.how === 'hurt' && w.id === id, event = `met_${id}` as const;
  if (s.did(event)) return [say(me, { aditya: 'Go on. I will still be here. I have been told to stay where people can find me.', nandita: 'I am on page three. Do not ask me about page two.', rohan: 'Go up to Stanzin. He has been awake since four. He has something to say, and he is practising it.', vikram: 'It is a good morning for walking. So walk.' }[id], { emotion: 'neutral', gesture: 'talkRelaxed' })];
  const end = (a: [string, string], b: [string, string]) => [pick(a[0], { event }, say(me, a[1], { emotion: gone || o.people === 'lost' ? 'sad' : 'confident', strength: 0.4, gesture: 'talkRelaxed' })), pick(b[0], { event }, say(me, b[1], { emotion: 'neutral', strength: 0.4, gesture: 'talkRelaxed' }))];
  if (id === 'aditya') return [
    ...when(hurt, say(me, 'Two fingers. I can still hold a pen, unfortunately.', { emotion: 'neutral', gesture: 'talkRelaxed' })),
    ...when(gone, say(me, `I have written to ${SHORT[gone ?? 'rohan']}'s family. Four times. The fourth letter is the shortest, and it is the only one that is about them and not about me.`, { emotion: 'sad', strength: 0.8, gesture: 'talkSad', reaction: 'sad' })),
    ...when(m === 'flood', say(me, 'I stood up here and counted the roofs. Then I noticed that I was counting them for the report, and I stopped.', { emotion: 'sad', strength: 0.6, gesture: 'talkRelaxed' })),
    ...(s.did('initials_owned')
      ? [say(me, 'I have handed in a page about myself. "Two years ago I initialled a warning that I had not read." There were other names on that routing slip. I left them out. They know who they are.', { emotion: 'determined', strength: 0.5, gesture: 'talk', reaction: 'concerned', choices: end(['They will take your company away.', 'Probably. Then somebody will have it who reads slowly. I can recommend that.'], ['Was it difficult?', 'The writing took ten minutes. The two years before it were difficult.']) })]
      : [say(me, 'They have looked for the digest with my initials. It cannot be found. A clerk apologised to me for that. I said that these things happen.', { emotion: 'sad', strength: 0.6, gesture: 'talkNervous', reaction: 'concerned', choices: end(['You know where it is.', 'Yes. I have known it for eleven days. It is astonishing how loud a piece of paper is.'], ['And that is all?', 'That is what I ask myself. In the evening, mostly. It is a very polite question, and it comes back every day.']) })]),
  ];
  if (id === 'nandita') return [
    ...when(hurt, say(me, 'The doctor says that I am to rest the arm. I have explained to her that it is the other one that writes.', { emotion: 'neutral', gesture: 'talkRelaxed' })),
    ...when(gone, say(me, `I wrote "${SHORT[gone ?? 'rohan']} is". Somebody corrected it to "was". It is correct. I have corrected it back, and I am going to do that every time.`, { emotion: 'sad', strength: 0.8, gesture: 'talkSad', reaction: 'sad' })),
    ...when(m === 'flood', say(me, 'Everybody down here asks me why. I have the whole file in my head, and I still cannot say it in one sentence. That is not good enough, for a sentence like that.', { emotion: 'sad', strength: 0.6, gesture: 'talk' })),
    ...(s.did('theory_withdrawn') || s.decided('briefing') === 'open'
      ? [say(me, 'I have signed the report. On page one it says: "I do not know who decided this. I have looked for one person, and I have found eleven who were in a hurry." Sector asked whether I could be more definite. I said no.', { emotion: 'confident', strength: 0.4, gesture: 'talkFirm', reaction: 'focused', choices: end(['It is the best thing you have written.', 'It is the only one in which nobody invades us. It will not get me promoted.'], ['Will they accept it?', 'They will file it. But it has a page one, and people do read page one.']) })]
      : [say(me, stance(s) === 'ally' ? 'I won the argument. Every point. Sanyal signed underneath, and afterwards she used my rank instead of my name. She has never done that before.' : 'I won the argument. Every point, and there was nobody left in the room to hear the last one. Sanyal has asked for another posting.', { emotion: 'sad', strength: 0.5, gesture: 'talk', reaction: 'concerned', choices: end(['Were you right?', 'Entirely. It is a very quiet place, I find.'], ['You could write to her.', 'I have begun a letter. So far it says "Dear". I am still thinking about what comes next.']) })]),
  ];
  if (id === 'rohan') return [
    say(me, m === 'flood' ? 'Eighteen, nineteen. Sorry. One moment. Twenty.' : 'Wait. Thirty-nine, forty, forty-one. Good. Now.', { emotion: 'focused', strength: 0.5, gesture: 'present', reaction: 'neutral' }),
    ...when(hurt, say(me, 'I am fine! I can hop. Meher says that hopping is not a rank, but I am quite quick at it.', { emotion: 'confident', gesture: 'talkRelaxed' })),
    ...when(gone, say(me, `I count everybody, every morning. And I always get one too many, because I count ${SHORT[gone ?? 'vikram']} as well. I know that it is wrong. I leave it in.`, { emotion: 'sad', strength: 0.9, gesture: 'talkSad', reaction: 'sad' })),
    m === 'flood'
      ? say(me, o.people === 'lost' ? 'I went from tent to tent and asked for the names. Not the number. The number I had been given. Nobody had asked for the names yet.' : 'They all have a tent, and every tent has a stove, and there is one stove too many. I have been carrying it about since six o\'clock.', { emotion: o.people === 'lost' ? 'sad' : 'concerned', strength: 0.7, gesture: 'talk', reaction: 'concerned', choices: end(['You counted first, and then you spoke.', 'Yes. I noticed that too. It is slower. It is also right more often, which is annoying.'], ['Have you slept?', 'Four hours. In a row! I had forgotten that they can come in a row.']) })
      : say(me, 'They wanted me at Sector for an interview. I asked whether it could wait until everybody had a stove that draws. There was a long pause, and then a colonel said yes. To me!', { emotion: 'confident', strength: 0.5, gesture: 'talk', reaction: 'confident', choices: end(['You counted first, and then you spoke.', `I did, did I not? ${gone === 'vikram' || c.player === 'vikram' ? 'I know who taught me that.' : 'Do not tell Vikram. He will say that it was him. It was him.'}`], ['What do Meher and Arvind say?', 'Arvind sleeps. Meher has written down how long. They are quite all right.']) }),
  ];
  return [
    ...when(hurt, say(me, 'My knee tells the weather now. Before, I had to look up.', { emotion: 'neutral', gesture: 'talkRelaxed' })),
    ...when(gone, say(me, `${SHORT[gone ?? 'rohan']}'s cup hangs on the hook in the mess. Somebody wanted to put it away. I said, it is in nobody's way.`, { emotion: 'sad', strength: 0.8, gesture: 'talkSad', reaction: 'sad' })),
    ...when(m === 'flood', say(me, 'Under your left foot is my school. It had a green door. I would have liked to see it once more, and I had eleven years to do that.', { emotion: 'sad', strength: 0.7, gesture: 'talkRelaxed', reaction: 'sad' })),
    ...(s.did('coffins_dhanraj')
      ? [say(me, 'On Sunday I told it to everybody. All seven families. I stood by the well and said what I had carried, and when, and what I had thought about it. It took as long as one eats an apple.', { emotion: 'sad', strength: 0.5, gesture: 'talkRelaxed', reaction: 'concerned', choices: end(['And what did they say?', 'Nothing. Then Tashi\'s mother gave me a bucket, because the well has to be cleaned. So I belong to it again.'], ['Your mother would have been in time for that.', 'She would have come early, and complained about the others.']) })]
      : [say(me, 'I still have not told him. He is sitting there, thirty steps away. He looks at me as one looks at a goat that will not go through the gate.', { emotion: 'sad', strength: 0.6, gesture: 'talkNervous', reaction: 'concerned', choices: end(['Go. I will wait here.', 'Tomorrow. No. You are right. That is what I said yesterday as well. I will drink one more cup of tea.'], ['Perhaps he knows it already.', 'Of course he knows it. That is not what it is about. It is about who has to begin.']) })]),
  ];
}

// --- paper ---------------------------------------------------------------------------------------------------------------
const PRINT: Record<Morning, Record<Outcome['known'], [string, string]>> = {
  slow: { public: ['An order of the day, two pages. "A court of inquiry will open on Monday at Devgarh. It will sit in public. Ishwar Pant is called as the accused, and as the first witness."', 'Below it are seven names. This morning they were read out in front of the flagpole, by somebody who had practised how to say them.'],
    disputed: ['Two reports lie side by side. Both are signed, both are from yesterday. In one of them an engineer has saved a valley. In the other he has blown up a mountain without permission.', 'Somebody has drawn a pencil line from one to the other, and has then rubbed it out.'],
    sealed: ['Four lines for the newspapers. "Owing to seasonal melt, water levels in the upper valley have changed. There is no cause for concern."', 'Naik Sodhi had to read it out at six. He read it twice, because he thought that a page was missing. It has been snowing for three days.'] },
  quiet: { public: ['"The inquiry will sit before anything has happened." Somebody has underlined the word "before", and somebody else has put a question mark next to it.', 'The lake is to be drained next summer, by order, slowly, and over rock. Until then somebody has to sit beside it. The first name on the list is Lt Bhandari\'s. She has put it there herself.'],
    disputed: ['"Further study is recommended." Under it hangs the duty list for the lake gauge. Bhandari. Bhandari. Sethi. Bhandari.', 'In the margin, in small and very exact writing: "Studied. It is a lake. It is heavy."'],
    sealed: ['A certificate with a round stamp. The plug at Saral is declared stable for another ten years. The signature is nine days old.', 'It is the second certificate of this kind. Nobody has gone inside for this one either.'] },
  door: { public: ['The army names seven men who died behind Door Four on 14 October 2006. It uses the words "we" and "knew". That must have taken somebody a whole night.', ''],
    disputed: ['A commendation, for shutting a door "in the course of a routine inspection". The date is right. The place is right. The reason is not quite true.', 'In the drawer under it lies a second sheet, in which the reason is true. It has not been signed by anybody.'],
    sealed: ['"An accident during maintenance." Six words of explanation follow, and they do not explain what was being maintained.', 'The file number is a new one. Whoever looks for the old one will not find this one, and the other way round.'] },
  flood: { public: ['"The flood was foreseen, in writing, three times. It was preventable." That is the first sentence. The report has two hundred pages, and somebody has made sure that it is the first sentence.', ''],
    disputed: ['The Republic against Saral Headworks. Saral Headworks against the Republic. The first hearing is in spring. A lawyer has written a number in the margin: ten years.', 'Each side has attached a map. On neither of them can one see a gallery under the moraine.'],
    sealed: ['"A natural disaster of exceptional extent." It has been laminated, so that it lasts.', 'Everybody who has stood in front of it has read it to the end. Nobody has said anything. There is a pencil on a string beside it, and there are teeth marks in the pencil.'] },
};
function paper(c: DialogueContext): DialogueLine[] {
  const o = out(c), m = morning(o), w = winder(c), [a, b] = PRINT[m][o.known];
  const extra = m === 'door' && o.known === 'public' ? (w?.how === 'lost' ? `Then comes an eighth name, with the date of eleven days ago. ${SHORT[w.id]}.` : 'There is no eighth name. Somebody has written under it: "None. Checked."') : m === 'flood' && o.known === 'public' ? 'Page two gives the dates of the letters, and who initialled them. There is a line for Capt Menon. He has asked for it to be there, it says.' : b;
  const own = by(c, {
    aditya: of(c).did('initials_owned') ? 'Next to it lies your own page. It begins with your initials. You have not named anybody else. It is the shortest report that you have ever handed in.' : 'Your own page is not among them. It is in your breast pocket, folded small. You could take it out. You have been able to take it out for eleven days.',
    nandita: of(c).did('theory_withdrawn') || of(c).decided('briefing') === 'open' ? 'Next to it lies your own report. On page one it says "I do not know". You had to write it four times before it stopped looking like a mistake.' : 'Next to it lies your own report. It is right on every page. Nobody has asked you a single question about it.',
    rohan: 'Next to it lies a list in your own writing. It is only names, and behind each of them a tick. You made it before anybody asked you for a report.',
    vikram: of(c).did('coffins_dhanraj') ? 'Nobody has asked you for a report. You have told it by the well, to seven families, without a sheet of paper in your hand.' : 'Nobody has asked you for a report. Nobody knows that there would be one. You carried seven boxes, and you know what they weighed.',
  }, '');
  return [note(a), ...when(extra, note(extra)), note(own, { effect: { topic: 'coda_paper' } })];
}

// --- everybody else ------------------------------------------------------------------------------------------------------
const at = (c: DialogueContext, objective: string) => c.objective === objective;
export const DIALOGUE_CODA: Record<string, (c: DialogueContext) => DialogueLine[]> = {
  officer: (c) => one(c, c.officer ?? 'nandita'), squad: (c) => one(c, c.squad ?? 'vikram'), fourth: (c) => one(c, c.fourth ?? 'rohan'),
  sentry(c) {
    const o = out(c), m = morning(o), w = winder(c); if (!at(c, 'coda_gate')) return [say(SODHI, m === 'flood' ? 'The path is marked with stones. Where there is no stone, there is no path.' : 'Take your time. The valley has waited this long.', { emotion: 'neutral', gesture: 'present' })];
    if (m === 'flood') return [
      say(SODHI, `Good morning, ${c.playerName}. This is the gate now. I have brought the register up here. It was the first thing I carried, and I do not know why.`, { emotion: 'sad', strength: 0.5, gesture: 'talkRelaxed', reaction: 'concerned' }),
      say(SODHI, { safe: 'Forty-one from Sonapani, all of them. They stood on the threshing floors and watched it. An old woman said: there goes my kitchen. Then she laughed. Then she did not.', moved: 'Forty-one from Sonapani, all of them. They came up the hill in their shoes, with the children in front. Somebody had told them, and somebody had rung. It was enough.', late: 'Forty-one from Sonapani. Eleven are still in the clinic. They were on the road when it came. They would have needed half an hour more.', lost: 'Thirty-two from Sonapani. I have written forty-one in the other column, because that is how many there were. I am not going to change that column.' }[o.people], { emotion: o.people === 'lost' ? 'sad' : 'concerned', strength: 0.8, gesture: 'talkSad', reaction: 'sad' }),
      say(SODHI, 'The path goes down there. It carries. Go slowly over the roofs, people still live there. In a manner of speaking.', { emotion: 'neutral', gesture: 'present' }),
    ];
    return [
      say(SODHI, `Good morning, ${c.playerName}. You do not have to sign. But I have kept a line free for you.`, { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' }),
      w?.how === 'lost' ? say(SODHI, `There is one line with a time under OUT and nothing under IN. ${SHORT[w.id]}. They have told me to rule it off. I have told them that my ruler is broken.`, { emotion: 'sad', strength: 0.9, gesture: 'talkSad', reaction: 'sad' })
        : say(SODHI, 'Forty-one went back to Sonapani on Tuesday. I wrote all of them down. The goats came by themselves, and did not want to give their names.', { emotion: 'confident', strength: 0.5, gesture: 'talk', reaction: 'confident' }),
      say(SODHI, 'There is something new on the table in the command block. After that I would go for a walk, if I were you. It is a good morning for it.', { emotion: 'neutral', gesture: 'present' }),
    ];
  },
  coda_register(c) {
    const w = winder(c), o = out(c);
    return [note(o.flood ? 'The gate register, swollen with damp. On the last page stand names in many hands. Some have only made a cross, and Naik Sodhi has written the name beside it.' : 'The gate register. IN, OUT, SIGNED. Eleven days ago there were four lines under each other, at half past three in the afternoon, and the second is yours.'),
      ...when(w?.how === 'lost', note('One of the four has no time under IN. Somebody has laid a clean sheet of blotting paper over the line, so that nothing gets onto it.')), ...when(w?.how !== 'lost' && !o.flood, note('All four have a time under IN as well. You had not thought that a column of figures could look like that.'))];
  },
  coda_paper: paper,
  elder(c) {
    const s = of(c), o = out(c), m = morning(o), w = winder(c), D = (t: string, x: Parameters<typeof say>[2] = {}) => say(DHANRAJ, t, { emotion: 'neutral', gesture: 'talkRelaxed', ...x });
    if (!at(c, 'coda_village')) return [D(m === 'flood' ? 'I am not doing anything. I am sitting on my roof. One may do that, at my age.' : 'Sit down or go on. But do not stand about. That is what goats do.')];
    const body: Record<Morning, DialogueLine[]> = {
      slow: [D('You have come through my lower field, have you not? No. You have come through some stones. My father carried the earth for it up from the river in a basket.'), D('He had earth, and no field. I had a field. Now I have the river back where it was when he was a boy. I have gone and looked at it. It is a small river. I was afraid of that all my life.', { emotion: 'sad', strength: 0.5, reaction: 'concerned' })],
      quiet: [D('My bed. My roof. My stove. And I lie in my bed with my shoes on, and listen.'), D('That girl up there rings every evening and tells me a number. I say, is that good? She says, it is the same. So I take one shoe off.', { emotion: 'confident', strength: 0.4, reaction: 'confident' })],
      door: w?.how === 'lost' ? [D('We have laid a place at the table. Do not say that one does not have to do that. I know what one has to do.', { emotion: 'sad', strength: 0.9, gesture: 'talkSad', reaction: 'sad' }), D(`Seven of ours went in there for the army. And then one of yours went in for us. ${SHORT[w.id]}. I shall not be done with that. I am seventy-four, I have not got the time.`, { emotion: 'sad', strength: 0.8, reaction: 'sad' })]
        : [D('I am told that one of you went down there and shut it. By hand. On the wet side.'), D(w?.how === 'hurt' ? 'And came out again with blood on the coat. I have sent apples. It is not enough. I know exactly how much it is not enough.' : 'And came out again, and asked for tea. My son would have liked that. Now I owe somebody something, and I am old, and I do not like it.', { emotion: 'sad', strength: 0.5, reaction: 'concerned' })],
      flood: [D('This is my roof. Under it there is my table, and on the table there is a cup. I had not finished it.', { emotion: 'sad', strength: 0.7, reaction: 'sad' }),
        D({ safe: 'You put us up on the cold stones, and we grumbled the whole night. I grumbled the most. Then we heard it. Since then nobody has grumbled. It is quite uncomfortable.', moved: 'You told us the truth, and then somebody rang. Between the ringing and the water I had time to put on my hat. That is a great deal of time. You would not believe how much.', late: 'We were on the road. I heard it behind me, and I did not turn round. Padma\'s brother turned round. He will walk again, says the doctor. But not on these hills.', lost: 'Nine. We were asleep. Nobody had said anything to us. I am not saying that so that you say something now. I am saying it so that somebody has said it.' }[o.people], { emotion: o.people === 'lost' ? 'angry' : 'sad', strength: 0.8, gesture: 'talkSad', reaction: 'sad' }),
        D(o.people === 'lost' ? 'Go and read the board. Read all of it. And then go on, please.' : 'In Devgarh they have given us the upper terraces. It is good earth. It is facing the wrong way. We shall get used to it, or it will get used to us.')],
    };
    return [...body[m], ...when(m !== 'flood', D(s.did('coat_answered') ? 'And Sarita is here. She has hung the good coat on the hook behind the door. Twenty years the hook was empty.' : 'And Sarita is here. She came in on Tuesday, and she put the kettle on, and we have not said a word about it. That is how we do it.', { emotion: 'confident', strength: 0.4 })), ...when(m !== 'flood' || o.people !== 'lost', D('They have put up a board over there. I cannot read it without my glasses. I have not lost my glasses. Do you understand?', { gesture: 'present', emotion: 'sad', strength: 0.4 }))];
  },
  coda_names(c) {
    const s = of(c), o = out(c), w = winder(c);
    return [
      note('A plank of apple wood, planed smooth. Somebody has burnt the letters into it with a hot nail. Mohan Negi. Tashi Namgyal. Iqbal Hussain. Suresh Koli. Bir Bahadur. Joginder Pal. Anthony Das.'),
      w?.how === 'lost' ? note(`Under them is an eighth. ${SHORT[w.id]}. The letters are still quite black.`) : note(o.people === 'lost' ? 'Beside it hangs a second plank with nine names. That one is not planed. There was no time for it.' : 'Below the seventh there is a hand\'s width of empty wood. Whoever made it had a longer plank ready, and has sawn it off.'),
      note(s.decided('lamp') === 'taken' ? 'On a nail beside the first name hangs a miner\'s lamp. It has been cleaned, and filled, and it is burning. It is broad daylight.' : morning(o) === 'slow' ? 'Seven lamps stand under it in a row. They were brought up yesterday, when the gallery was dry. Six of them have been taken in hand. The third one is burning.' : 'Under it stands a row of seven jam jars with candles in them. The lamps are still down there, on their rail.', { effect: { topic: 'coda_names' } }),
      ...when(s.did('door_seen'), say(c.playerName, by(c, { aditya: 'Seven. I am going to say the number less often, and the names more often.', nandita: 'It is the only document in this whole matter to which I have nothing to add.', rohan: 'Mohan. Tashi. Iqbal. Suresh. Bir. Joginder. Anthony. I can do it without looking.', vikram: 'Mohan was going to teach me how to graft an apple tree. I have looked it up now. It is not the same.' }, 'Seven names.'), { emotion: 'sad', strength: 0.5 })),
    ];
  },
  coda_chair: (c) => [note(of(c).did('word_kept') || out(c).people !== 'lost' ? 'Dhanraj Negi\'s chair. On the first evening it stood behind a shut door. Now it stands outside, and it faces the road.' : 'Dhanraj Negi\'s chair. It was found a hundred metres from here, the right way up. He says that it came after him.'), note('One leg has been mended with wire. That is not new. It is only that you did not look at it then.')],
  sarita(c) {
    const s = of(c), o = out(c); return [
      say(SARITA, s.decided('lamp') === 'taken' ? 'You brought me his lamp. I lit it to see whether it still works. Now I cannot bring myself to blow it out. It uses a whole cup of oil a day. It is quite ridiculous.' : morning(o) === 'slow' ? 'Yesterday I went in. I walked past seven lamps, and I knew which one it was before I could read it. It was hanging crooked. He always did that.' : 'The lamps are still down there. I thought that I would mind that more. They are together. There are worse things than that.', { emotion: 'sad', strength: 0.6, gesture: 'talkRelaxed', reaction: 'sad' }),
      say(SARITA, s.decided('pant') === 'arrested' ? 'I go and see Ishwar on Thursdays. They let me bring food. He has corrected the plan of the prison\'s drains.' : 'I have been a cook, and a widow, and a guide. On Monday I asked at the school whether they need somebody. They said, for what? I said, I will tell you when I am there.', { emotion: 'confident', strength: 0.4, gesture: 'talkRelaxed' })];
  },
  pant: (c) => [
    say(PANT, 'Good morning. I have given myself up. It was quite difficult. There was nobody there who wanted to be given anything before nine o\'clock.', { emotion: 'neutral', gesture: 'talkRelaxed' }),
    say(PANT, of(c).did('drawing_shown') ? 'I was right about the lake, and I was wrong about the place. Eleven metres. You could have shown me that drawing, or you could have been polite. I am going to say so on Monday, under oath.' : 'I was right about the lake. That is a sentence I had been looking forward to for a long time. It tastes of nothing.', { emotion: 'sad', strength: 0.5, gesture: 'talk', reaction: 'concerned' }),
    say(PANT, 'They ask me whether I am sorry about the door in the hill, and the signals, and the men I frightened. Yes. I have written a list. It is longer than theirs.', { emotion: 'sad', strength: 0.4, gesture: 'talkSad' }),
  ],
  signaller(c) {
    const o = out(c), s = of(c), S = (t: string, x: Parameters<typeof say>[2] = {}) => say(STANZIN, t, { emotion: 'neutral', gesture: 'talkRelaxed', ...x }), last = { effect: { event: 'last_word' as const } };
    return [
      S(s.decided('stanzin') === 'vouched' ? 'You signed for me once. I have kept the form. Nobody has asked for it back, so I have hung it up beside the fuses.' : 'They have given me back the key. Nobody has signed for it. I said, somebody should sign for it. Then I signed for it.', { emotion: 'confident', strength: 0.4 }),
      S('Every morning I call the whole valley once, at eight. It is not in any regulation. Mostly nobody has anything to say. That is what it is for.', { emotion: 'neutral' }),
      ...(o.ending === 'A' ? [S('So. If you would be quiet for a moment. It is only short.'), note('He puts his hand on the key. Far down the valley, one after the other, sets are switched on.'), S('One click. That is me. Good morning.', { emotion: 'confident', strength: 0.6, ...last })]
        : o.ending === 'B' ? [S('So. If you would be quiet for a moment. I have to listen, too.'), note('He puts his hand on the key and presses it once. It crackles. Then, from very high up, something answers.'), S('Two clicks. I have written it down. In two places.', { emotion: 'concerned', strength: 0.5, ...last })]
          : [S(o.people === 'lost' || o.door === 'lost' ? 'There are some who do not answer. I call them all the same. I say the name, and then I wait exactly as long as for the others.' : o.flood ? 'Most of the sets are under the stones. I call them all the same. One of them still answered on the second day. It was only the battery.' : 'Down there, behind the door, there is still a wire. It is under water. Sometimes it hums. I have not reported that.', { emotion: 'sad', strength: 0.6, gesture: 'talkSad', reaction: 'sad' }), note('He calls. He waits. He does not take off his headphones.'), S('I will leave the set on. In case somebody would like to be heard.', { emotion: 'sad', strength: 0.5, ...last })]),
    ];
  },
};

// --- the page at the end --------------------------------------------------------------------------------------------------
/** What became of everything, one fact to a line. */
export function reckoning(s: Pick<Story, 'has' | 'did' | 'decided'>): string[] {
  const o = outcomeOf(s); if (!o) return []; const m = morning(o), w = s.decided('door_by') as CharacterId | undefined, name = w ? SHORT[w] : '';
  return [
    `The people of Sonapani. ${m === 'slow' ? 'All of them are safe. They have come home, to less land than before.' : m === 'quiet' ? 'All of them are safe, and at home. They sleep badly.' : m === 'door' ? 'All of them are safe, and at home. They know what they owe, and to whom.' : { safe: 'All of them are safe. Everything that they owned is under the silt.', moved: 'All of them got out in time. Everything that they owned is under the silt.', late: 'All of them are alive, and eleven are injured. Everything that they owned is under the silt.', lost: 'Nine of them have died. Nobody had told them, and nobody had called them.' }[o.people]}`,
    `The task force. ${o.door === 'lost' ? `${name} shut Door Four from the wet side, and did not come out again.` : o.door === 'hurt' ? `${name} shut Door Four, and climbed out over the ice, and will need some time. The others are well.` : o.door === 'walked' ? `${name} shut Door Four, and walked out by the shaft. All four are well.` : m === 'flood' ? 'All four are alive. They have taken with them what they could not prevent.' : 'All four are alive.'}`,
    `Ishwar Pant. ${m === 'slow' ? 'He has given himself up, and will speak on Monday.' : s.decided('pant') === 'arrested' && !pantThere(s) ? 'He is in custody at Sector. He heard about the lake from a guard.' : m === 'flood' && s.decided('finale') === 'release' ? 'He pressed the switch, and he has not said a word since that morning.' : 'He is waiting for his hearing at Devgarh, and is teaching the guard to read plans.'}`,
    `What can still be proven. ${m === 'slow' ? 'The galleries are dry. Everything that was carried out can be confirmed on the spot.' : m === 'quiet' ? 'Everything else lies behind a shut door. Only what was carried out counts.' : m === 'door' ? 'The galleries are under water, for good. Only what was carried out counts.' : 'The galleries have been washed out. What was carried out is all that is left.'}`,
    `What is known. ${{ public: 'The whole of it. There is a document, and there is somebody who says it aloud.', disputed: 'Half of it. There is either a document or a witness, and the other side has a lawyer.', sealed: 'None of it. There is no document, and nobody who could say it aloud.' }[o.known]}`,
    `The army. ${{ slow: { public: 'It has opened a court of inquiry, and has read out seven names.', disputed: 'It has accepted two reports that contradict each other.', sealed: 'It speaks of seasonal melt.' }, quiet: { public: 'It has ordered the lake to be drained next summer, before anything has happened.', disputed: 'It recommends further study.', sealed: 'It has certified the plug a second time.' }, door: { public: `It has named the seven${o.door === 'lost' ? ', and an eighth' : ''}.`, disputed: 'It has awarded a decoration, for a reason that is not quite true.', sealed: 'It speaks of an accident during maintenance.' }, flood: { public: 'It has called the flood what it was: preventable.', disputed: 'It has gone to court, and will be there for ten years.', sealed: 'It speaks of a natural disaster.' } }[m][o.known]}`,
    `The valley. ${{ slow: 'There is no lake above it any more. The lower fields are gone, and the river is where it was sixty years ago.', quiet: 'It is whole. There is a lake above it, and somebody will have to watch it every year.', door: 'It is whole. The way through the hill is shut for ever, and the lake is finding its old way over the pass.', flood: 'The outpost, the junction and Sonapani are gone. People are beginning again on the terraces above Devgarh.' }[m]}`,
  ];
}
