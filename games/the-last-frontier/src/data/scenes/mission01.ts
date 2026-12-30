import type { SceneDef } from '../../game/scenes/SceneDirector';
import type { CharacterId } from '../../game/characters/CharacterData';

const EARLY = ['enter_fob', 'speak_officer'];
/** Said by whoever is there, so nobody ever speaks with another person's voice. */
const by = (who: CharacterId, m: Partial<Record<CharacterId, string>>) => m[who]!;

/** Three short passages added to Mission 01. They tell nothing the mission needs, and every line of the mission itself stays as it was. */
export const SCENES_01: SceneDef[] = [
  { // the lower road, last light
    id: 'arrival', at: { x: 5.5, z: 156, r: 9 }, fade: true, when: (s) => s.objective === 'enter_fob' && s.seconds < 5,
    beats: () => [
      { look: [40, 62, -190], wait: 3 },
      { look: [3, 3.4, 97], wait: 1 },
      { say: { who: 'sentry', radio: true, text: 'Whoever is on the lower road, this is the gate. Walk up the middle, where I can see you.' }, wait: 0.5 },
    ],
  },
  { // the barrier
    id: 'gate', at: { x: 1.5, z: 102, r: 15 }, sees: 'sentry', when: (s) => EARLY.includes(s.objective ?? '') && !s.spokenWith('sentry'),
    beats: () => [
      { go: { sentry: { x: 3, z: 100.6, yaw: Math.PI } }, wait: 0.7 },
      { look: 'sentry', say: { who: 'sentry', text: 'There you are. I had started counting fence posts.', emotion: 'confident', gesture: 'talkRelaxed' } },
      { say: { who: 'sentry', text: 'Straight on. They have kept a lamp lit outside the command block.', emotion: 'neutral', gesture: 'present' }, wait: 0.8 },
    ],
  },
  { // the motor pool, once the companions have fallen in
    id: 'falling_in', at: { x: -9.8, z: 41, r: 13 }, delay: 4.6, when: (s) => s.objective === 'explore' && s.joined,
    beats: ({ squad, fourth }) => [
      { look: [0, 6, 6], wait: 1.4 },
      { look: 'squad', say: { who: 'squad', emotion: 'concerned', gesture: 'talkNervous', text: by(squad, { vikram: 'Listen. No dogs, no bells. At this hour there should be both.', rohan: 'It is very quiet out there, sahib. I keep waiting for it to stop being quiet.' }) } },
      { look: 'fourth', say: { who: 'fourth', emotion: fourth === 'rohan' ? 'concerned' : 'focused', gesture: fourth === 'rohan' ? 'talkNervous' : 'talk', text: by(fourth, { rohan: 'I had hoped it was only me.', aditya: squad === 'rohan' ? 'Good. Keep waiting. The day you stop is the day I worry.' : 'Then we listen as we go. All of us, not only him.' }) }, wait: 0.4 },
    ],
  },
  { // inside the relay station, before anybody touches the console
    id: 'relay_room', at: { x: 111, z: -106, r: 4.4 }, delay: 0.8, when: (s) => s.objective === 'complete' && s.joined,
    beats: ({ squad, fourth }) => [
      { look: [112.2, 1.75, -109.4], wait: 1.2 },
      { say: { who: 'squad', emotion: 'focused', gesture: 'talk', text: by(squad, { vikram: 'No broken lock. No glass on the floor. Whoever stood here had a key.', rohan: 'The lock is not broken, sahib. I looked. Whoever stood here had a key.' }) } },
      { say: { who: 'fourth', emotion: 'concerned', gesture: 'talkFirm', text: by(fourth, { rohan: 'Keys get signed for. So there is a name on a page somewhere.', aditya: 'Keys get signed for. Somewhere there is a page with a name on it.' }) }, wait: 0.4 },
    ],
  },
];
