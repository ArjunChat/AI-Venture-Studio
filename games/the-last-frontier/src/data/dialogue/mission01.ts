import type { CharacterId } from '../../game/characters/CharacterData';
import type { Direction } from '../../game/narrative/DialoguePerformance';
import type { LivingState } from '../../game/story/StoryDirector';
import type { DecisionId } from '../../game/story/WorldState';
import type { IntelId } from '../story/intel';
import type { PersonId, StoryEventId } from '../story/people';

/** What hearing a line or making a choice changes in the world. */
export interface StoryEffect {
  /** Marks a conversation as had. */ topic?: string; intel?: IntelId | IntelId[]; event?: StoryEventId; decide?: { [K in DecisionId]?: string };
  /** Direct changes in trust and between two people, for taking sides. */ trust?: Partial<Record<PersonId, number>>; bond?: [PersonId, PersonId, number]; /** Everything found so far is handed to the duty officer. */ report?: boolean;
  /** Speaks to the people of an encounter: they stop and listen, are persuaded to go, or are not. */ parley?: [encounter: string, how: 'listen' | 'agree' | 'refuse'];
}
/** `emotion`, `gesture` and the reactions direct the performance; lines without them play neutral. */
export interface DialogueLine extends Direction { speaker: string; text: string; choices?: DialogueChoice[]; effect?: StoryEffect }
export interface DialogueChoice { label: string; flag?: string; reply: DialogueLine[]; effect?: StoryEffect }
export interface DialogueContext { player: CharacterId; playerName: string; officerName: string; squadName: string; fourthName?: string; fourth?: CharacterId; objective: string | null; flags: ReadonlySet<string>; /** What is known, done and decided. */ story?: LivingState; /** Somebody by the part they play, for who is within earshot. */ squad?: CharacterId; officer?: CharacterId }

const by = <T,>(ctx: DialogueContext, map: Partial<Record<CharacterId, T>>, fallback: T) => map[ctx.player] ?? fallback;
const note = (text: string): DialogueLine => ({ speaker: 'Observation', text });

/** The elder asks for an answer, and remembers it. */
const farewell = (text: string): DialogueLine => ({ speaker: 'Dhanraj Negi', text, emotion: 'neutral', gesture: 'talkRelaxed', choices: [
  { label: 'I will find out where your neighbours were taken.', effect: { event: 'promised_elder', decide: { elder: 'promised' } }, reply: [{ speaker: 'Dhanraj Negi', text: 'That is a promise. I am old enough to collect them.', emotion: 'concerned', gesture: 'listenAccept' }] },
  { label: 'Stay out of sight, and keep the lamp low.', effect: { event: 'warned_elder', decide: { elder: 'warned' } }, reply: [{ speaker: 'Dhanraj Negi', text: 'Now you sound like somebody who has lived here.', emotion: 'confident', gesture: 'listenAccept' }] },
  { label: 'You should come down to the outpost with us.', effect: { event: 'pressed_elder', decide: { elder: 'pressed' } }, reply: [{ speaker: 'Dhanraj Negi', text: 'And who asked me that last? A polite man with a letter. No.', emotion: 'angry', strength: 0.5, gesture: 'listenDeny' }] },
] });

/** Every conversation the mission needs, keyed by interaction target. What people say of their own accord is in living.ts. */
export const DIALOGUE: Record<string, (c: DialogueContext) => DialogueLine[]> = {
  signaller: () => [{ speaker: 'Stanzin Wangdus', text: 'If you hear a click on your set, that is me. If you hear two clicks, that is not me. Please tell me about the two clicks.', emotion: 'concerned', gesture: 'talkNervous' }],

  sentry: (c) => c.objective === 'enter_fob'
    ? [{ speaker: 'Naik Harpreet Sodhi', text: `Task force? Good. We have you on the list, ${c.playerName}. Gate is open.`, emotion: 'confident', gesture: 'present' }, { speaker: 'Naik Harpreet Sodhi', text: 'Radios cut out past the north gate. If you need us out there, use a flare. Or shout.', emotion: 'concerned', reaction: 'focused' }]
    : [{ speaker: 'Naik Harpreet Sodhi', text: 'Nothing on the road since the last convoy. Not even goats. You notice when there are no goats.', emotion: 'concerned', gesture: 'talkNervous' }],

  officer: (c) => {
    if (c.objective === 'enter_fob' || c.objective === 'speak_officer') return [
      { speaker: c.officerName, text: by(c, { vikram: 'Subedar. I hoped they would send someone who knows these slopes.', nandita: 'Major Rao. Your outage analysis is why any of us are here.', rohan: 'Lieutenant. I know two of the missing were your course-mates. I need you clear-headed.' }, 'You made it in before the light went. That already puts you ahead of the supply trucks.'), emotion: 'confident', gesture: 'talkRelaxed' },
      { speaker: c.officerName, text: 'Here is what we know. Sonapani was evacuated nine days ago on an order nobody in my chain remembers signing. Then the relay at Himshikhar went quiet. Then Kestrel.', emotion: 'concerned', gesture: 'talkFirm', reaction: 'focused' },
      { speaker: c.officerName, text: 'Here is what we do not know: whether those are three problems or one.', choices: [
        { label: 'Who ordered the evacuation?', flag: 'asked_evacuation', reply: [{ speaker: c.officerName, text: 'The paperwork says district administration. District administration says it was us. I have both letters. They use the same typeface.', emotion: 'angry', strength: 0.6, effect: { intel: 'letters' }, reaction: 'surprised', reactionGesture: 'listenNervous' }] },
        { label: 'What was Kestrel looking for?', flag: 'asked_kestrel', reply: [{ speaker: c.officerName, text: 'A repeater the engineers swore did not exist. Kestrel found a cable that disagreed with them. That was their last message.', emotion: 'sad', reaction: 'concerned', effect: { intel: 'kestrel_cable' } }] },
        { label: 'Are there civilians left out there?', flag: 'asked_civilians', reply: [{ speaker: c.officerName, text: 'Officially, none. But someone lights a hearth in Sonapani every morning. If you meet them, you are a guest in their valley. Act like it.', emotion: 'determined', gesture: 'talkFirm', effect: { intel: 'hearth' }, reactionGesture: 'listenAccept' }] },
      ] },
      { speaker: c.officerName, text: 'The terrain board is inside, in the briefing room. Learn the ground before you walk on it.', emotion: 'focused', gesture: 'present', reactionGesture: 'listenAccept' },
    ];
    if (c.objective === 'visit_briefing') return [{ speaker: c.officerName, text: 'Briefing room is through the door behind me. Take your time with the board.', emotion: 'neutral', gesture: 'present' }];
    if (c.objective === 'speak_squad') return [{ speaker: c.officerName, text: `${c.squadName} is down at the motor pool. Talk before you move. Nobody goes out of the north gate alone in their head.`, emotion: 'determined' }];
    return [{ speaker: c.officerName, text: c.flags.has('asked_civilians') ? 'If someone in Sonapani trusts you enough to talk, listen longer than is comfortable.' : 'Every hour that relay is dark, this valley belongs to whoever turned it off.', emotion: 'determined', gesture: 'talkFirm' }];
  },

  briefing_table: (c) => c.objective === 'visit_briefing' ? [
    note('A hand-painted terrain board of the Silent Valley. Someone has kept it dusted.'),
    note('Sonapani Settlement sits to the north-west. The Deodar Forest climbs the western slope behind it. Observation Post Garuda holds the eastern ridge.'),
    note('Himshikhar Relay is marked in red, at the far north-eastern end of the road. The power line runs straight to it.'),
    note('Three pins. Evacuation, silence, disappearance. Joined by thread, they make a line, and the line points at the relay.'),
  ] : [note('The Silent Valley in miniature. The red pins have not moved.')],

  squad: (c) => {
    if (c.objective !== 'speak_squad') return [{ speaker: c.squadName, text: c.objective && ['enter_fob', 'speak_officer', 'visit_briefing'].includes(c.objective) ? 'See the officer and the board first. I will still be here, arguing with this truck.' : 'North gate, then trust the power line. It is the only thing out there that goes in a straight line.' }];
    return c.player === 'vikram' ? [
      { speaker: c.squadName, text: 'Subedar sahib. I have packed for three days. Tell me that is too much.', emotion: 'confident', gesture: 'talkRelaxed' },
      { speaker: c.playerName, text: 'It is too much for the walk and too little for the mountain. Take the extra water. Leave the extra confidence.', emotion: 'confident', reaction: 'confident' },
      { speaker: c.squadName, text: 'Two of Kestrel were in my section at the academy. I would like to be the one who finds them.', emotion: 'sad', gesture: 'talkSad' },
      { speaker: c.playerName, text: 'Then look at the ground, not the horizon. Forest, settlement, ridge. We learn two of them before we go near that relay.', emotion: 'determined', gesture: 'talkFirm', reactionGesture: 'listenAccept' },
    ] : [
      { speaker: c.squadName, text: by(c, { rohan: 'Sit a moment, sahib. You are breathing like you have already started running.', nandita: 'Major. They tell me you can hear a lie in a radio log. Can you hear one in a tree line?' }, 'Trucks will not make the ridge. We walk. Good. Trucks do not notice things.'), emotion: 'confident', gesture: 'talkRelaxed' },
      { speaker: c.squadName, text: 'I grew up two valleys from here. Sonapani does not empty for bad weather, and it does not empty for a letter. Something frightened them.', emotion: 'concerned', reaction: 'concerned' },
      { speaker: c.squadName, text: 'Do not go straight to the relay. If someone is watching it, that is what they expect. Look at the settlement, the forest, the ridge post. Any two will tell you what the third is hiding.', emotion: 'focused', gesture: 'talkFirm', reaction: 'focused', choices: [
        { label: 'We do this quietly.', flag: 'approach_quiet', reply: [{ speaker: c.squadName, text: 'Quiet is good. Quiet lets the valley do the talking.', emotion: 'confident', gesture: 'listenAccept' }] },
        { label: 'We do this quickly.', flag: 'approach_quick', reply: [{ speaker: c.squadName, text: 'Quick, then. But the mountain sets the pace. We only pretend to.', emotion: 'concerned', gesture: 'shrug' }] },
      ] },
      { speaker: c.squadName, text: 'North gate is open. We come with you, and somebody carries the radio, for whatever a radio is worth here.', emotion: 'neutral', gesture: 'shrug' },
    ];
  },

  fourth: (c) => {
    const open = !c.objective || !['enter_fob', 'speak_officer', 'visit_briefing', 'speak_squad'].includes(c.objective), line = (text: string, emotion: DialogueLine['emotion'], gesture: DialogueLine['gesture']): DialogueLine => ({ speaker: c.fourthName ?? '', text, emotion, gesture });
    if (open) return [c.fourth === 'aditya' ? line('You have the lead today. I will tell you if I think you are wrong, once.', 'confident', 'talkRelaxed') : line('Four of us walk quieter than two trucks. That is the whole plan, and I like it.', 'confident', 'talkRelaxed')];
    return c.fourth === 'aditya' ? [line(`${c.playerName}. I asked for you, so do not thank me. I walk with your section on this one.`, 'confident', 'talkRelaxed'), line('There is a rack by the practice range. Pick what you can carry uphill. Nobody loads it inside the wire except on the range.', 'focused', 'present')]
      : [line('I checked the weapons twice. Then a third time, because you were not here yet.', 'confident', 'talkRelaxed'), line('The rack is by the practice range. Three plates. The far one leaves the lane if you are lazy with your breathing.', 'focused', 'present')];
  },

  elder: (c) => c.player === 'vikram' ? [
    { speaker: 'Dhanraj Negi', text: 'Vikram. You have gone grey. Your mother would blame the army.', emotion: 'confident', gesture: 'talkRelaxed' },
    { speaker: c.playerName, text: 'She would be right, chacha. Why are you still here?', emotion: 'concerned' },
    { speaker: 'Dhanraj Negi', text: 'Somebody has to feed the hearth. The men who came with the evacuation letter wore uniforms like yours. But they did not know the word for the pass. Everyone who has served here knows the word for the pass.', emotion: 'angry', strength: 0.55, gesture: 'talkFirm', reaction: 'surprised', effect: { intel: ['clean_boots', 'hearth'], event: 'heard_elder' } },
    farewell('And what will you do about it, Vikram? You always did something about it.'),
  ] : [
    { speaker: 'Dhanraj Negi', text: 'If you have come to evacuate me, sit down first. I am a slow listener.', emotion: 'neutral', gesture: 'talkRelaxed' },
    { speaker: c.playerName, text: 'I am not here to move you. I am here to understand what happened.', emotion: 'focused' },
    { speaker: 'Dhanraj Negi', text: 'Then you are the first. The others arrived with a letter and left with my neighbours. Polite men. Clean boots. Nobody has clean boots in this valley.', emotion: 'angry', strength: 0.55, gesture: 'talk2', reaction: 'focused', effect: { intel: ['clean_boots', 'hearth'] } },
    { speaker: 'Dhanraj Negi', text: 'Your four young ones passed through after. They shared tea. They went up into the deodars. At night I still see one lamp up there, walking.', emotion: 'sad', gesture: 'talkSad', reaction: 'concerned', reactionGesture: 'thoughtful', effect: { intel: 'one_lamp', event: 'heard_elder' } },
    farewell('So. You have listened to an old man. Now tell me what you will do about it.'),
  ],

  command_laptop: () => [note('SIGNALS LOG. Relay Himshikhar drops off the net at 02:14. No storm, no power dip, no alarm.'), note('Below it, in a different hand: "Clean shutdown. Machines do not say goodnight. People do."')],
  relay_console: (c) => c.objective === 'complete' ? [
    note('The transceiver is cold, but its battery light is green. The shutdown was orderly: amplifiers first, carrier last. Someone knew the sequence.'),
    { speaker: c.playerName, text: 'Vajra, this is Himshikhar. I am at the console. The station is intact. I say again, intact.', emotion: 'focused' },
    { speaker: c.officerName, text: 'Intact? Then why in God\'s name is it...' },
    note('The set clicks. A transmission is waiting in the buffer. Destination: KESTREL. Time stamp: eleven hours after they were declared overdue.'),
    { speaker: 'Unknown Transmission', text: '...Kestrel, hold your position. Do not return to base. Repeat, do not return to base. They will send someone kind...', effect: { intel: 'kestrel_message' } },
    { speaker: c.officerName, text: by(c, { rohan: 'Rohan. Breathe. If someone was talking to them, someone thought they were alive.', nandita: 'Major. You heard a voice that was meant to be friendly. Who writes a line like that?' }, 'Bring me that recording. And tell nobody at this base what you just heard. Not yet.') },
  ] : [note('A field transceiver wired into the relay racks. You should survey the area before powering anything up.')],
  severed_cable: () => [note('The trunk cable is cut clean through. One stroke, sharp tool, no sawing.'), note('The dust on the cut is thinner than the dust on the cable. This happened after the station went silent, not before.')],
  binoculars: () => [note('The whole valley opens below: the base, the road, the empty roofs of Sonapani.'), note('Beyond the relay mast, for a moment, light flashes on the northern headwall. Three short. It does not repeat.')],
  op_log: () => [note('Last entry, six days old: "02:10. Lights at the relay. Our people? Called it in. No answer. Calling again."'), note('There is no entry after that. The pencil is still in the spine.')],
  recon_pack: () => [note('A Kestrel pack, set down rather than dropped. Rations for four, untouched. The radio batteries are gone.'), note('Inside the lid, a pencilled note: "Following the cable. It goes under the forest, not through it."')],
  recon_fire: () => [note('Cold for days. Four sets of boot prints arrive.'), note('Five sets leave.')],
  village_well: () => [note('Clear water, rope still damp. For an evacuated village, somebody draws from it often.')],
  village_hearth: () => [note('Embers under the ash. Two cups beside it, both recently used.')],
  fallen_pole: () => [note('The pole was cut two-thirds through, then left for the wind to finish. Patient work.'), note('Three poles further on, the line hums. The relay has power. Someone wanted it to look as if it did not.')],
  weapon_rack: () => [note('Two long weapons on the pegs and a tin of loaded magazines. Somebody has written the round count on tape.')],
  junction_generator: () => [note('The engine is off and ticking as it cools. One of them will come and look at it, sooner or later.')],
  junction_crate: () => [note('Loaded magazines in greased paper. You already carry as many as you can use.')],
  junction_ledger: (c) => [
    note('A typed list on a clipboard. Vehicle plates, times, head counts. The last entry is your own convoy, down to the minute.'),
    note('Beside each entry somebody has written the time the relay should go quiet. Two of those times are tomorrow.'),
    { speaker: c.playerName, text: 'They are not hiding from us. They are keeping our calendar.', emotion: 'concerned' },
  ],
  junction_box: (c) => [
    note('New concrete, old cable. The trunk line from the relay has been opened here and a second line spliced in. It runs north-west, towards the forest.'),
    { speaker: c.playerName, text: c.player === 'nandita' ? 'This is not sabotage. It is maintenance. Somebody looks after it.' : 'Good work, this. Whoever did it was not in a hurry.', emotion: 'focused' },
  ],
  gate_register: () => [note('The gate register. Vehicle, time in, time out, signature.'), note('Five days ago, a staff car from Sector. Signed in and signed out by the same hand, and it is not the sentry\'s.'), note('The ration lorries do not sign. They have a company stamp. It is on every run, back to the first page.')],
  relay_sign: () => [note('An enamel sign, older than the racks. Somebody has painted over half of it and stopped.'), note('What is left reads: KEY OUT BEFORE SH. The rest of the word is under the paint.')],
  generator_tag: () => [note('A steel tag, wired to the frame. The name on it has been filed away, and the edges smoothed afterwards.'), note('They left the stores number. HW 07.')],
};
