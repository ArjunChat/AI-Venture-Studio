import type { CharacterId } from '../../game/characters/CharacterData';
import type { SceneDef } from '../../game/scenes/SceneDirector';

const by = (who: CharacterId, m: Partial<Record<CharacterId, string>>) => m[who]!;

/** Short passages of Mission 02, seen through the player's own eyes. Nothing in them is needed to go on. */
export const SCENES_02: SceneDef[] = [
  { // the road head, an hour and a half before sunrise
    id: 'k_arrival', at: { x: -58.5, z: 172, r: 9 }, fade: true, when: (s) => s.objective === 'm2_brief' && s.seconds < 5,
    beats: ({ officer }) => [
      { look: [-30, 46, -190], wait: 3.2 },
      { look: 'officer', wait: 0.8 },
      { say: { who: 'officer', emotion: 'neutral', gesture: 'present', text: by(officer, { nandita: 'Over here. Leave the torch off, your eyes will thank you.', aditya: 'Here. Watch your feet, the ruts are frozen.' }) }, wait: 0.4 },
    ],
  },
  { // the first sight of the camp
    id: 'k_camp_seen', at: { x: -44, z: 52, r: 17 }, delay: 0.6, when: (s) => s.objective === 'm2_search' && s.joined,
    beats: ({ squad, fourth }) => [
      { look: [-42.6, 0.8, 54], wait: 1.4 },
      { look: 'squad', say: { who: 'squad', emotion: 'concerned', gesture: 'talk', text: by(squad, { vikram: 'No dog, no smoke, nobody to ask what we want. I do not like walking into somebody\'s kitchen.', rohan: 'Hello? Kestrel? Meher? Sorry. I had to try it once.' }) } },
      { look: 'fourth', say: { who: 'fourth', emotion: 'focused', gesture: 'talkFirm', text: by(fourth, { rohan: 'I wanted to call out. I got as far as the breath.', aditya: 'Two and two. Nothing gets moved until it has been looked at.' }) }, wait: 0.4 },
    ],
  },
  { // the hut answers
    id: 'k_hut_click', at: { x: 105, z: 6, r: 4 }, delay: 0.7, when: (s) => s.objective === 'm2_source' && s.joined,
    beats: ({ squad, officer }) => [
      { look: [107.05, 1.7, 4.4], wait: 1.4 },
      { say: { who: 'squad', emotion: 'surprised', gesture: 'talk', text: by(squad, { vikram: 'There. It clicked. And nobody touched it.', rohan: 'It clicked. Did it click? It clicked.' }) } },
      { say: { who: 'officer', radio: true, text: by(officer, { nandita: 'I have just heard your two clicks. Tell me that was you.', aditya: 'Two clicks, just now. Are you standing next to it?' }) }, wait: 0.4 },
    ],
  },
  { // Pema Lhamo on her own doorstep
    id: 'k_step', at: { x: -22, z: -104, r: 5 }, delay: 0.3, when: (s) => s.decided('yard') === 'unseen' || s.decided('yard') === 'seen',
    beats: () => [
      { look: 'pema', go: { pema: { x: -23.4, z: -101.9, yaw: Math.PI } }, wait: 1.6 },
      { say: { who: 'pema', emotion: 'determined', gesture: 'listenDeny', text: 'You can go home. He died in the night. I would like to wash him now, without rifles at my door.' }, wait: 2.6 },
      { say: { who: 'pema', emotion: 'concerned', gesture: 'talk', text: 'Now you. Quietly, and wipe your feet. He is asleep, not deaf.' }, wait: 0.3 },
    ],
  },
  { // the way up, first colour in the sky
    id: 'k_first_light', at: { x: -96, z: -82, r: 11 }, delay: 0.5, when: (s) => s.objective === 'm2_hide' && s.joined,
    beats: ({ squad, fourth }) => [
      { look: [-60, 60, -260], wait: 2.4 },
      { say: { who: 'squad', emotion: 'neutral', gesture: 'talkRelaxed', text: by(squad, { vikram: 'Look at that. All of this, and somebody comes up here and looks at a gauge.', rohan: 'It is getting light. Yesterday I was not sure it would.' }) } },
      { say: { who: 'fourth', emotion: 'focused', gesture: 'talk', text: by(fourth, { rohan: 'If I were hiding I would have seen us ten minutes ago.', aditya: 'He can see us now. Good. Walk so that he can count us.' }) }, wait: 0.4 },
    ],
  },
  { // after the headwall
    id: 'k_after', at: { x: -119, z: -58, r: 12 }, delay: 1.6, when: (s) => s.did('first_shot') && s.objective === null,
    beats: ({ squad, officer }) => [
      { look: [40, 60, -260], wait: 1.6 },
      { say: { who: 'squad', emotion: 'concerned', gesture: 'talk', text: by(squad, { vikram: 'My grandfather called that wall the Sleeper. He said, do not shout under it.', rohan: 'I felt that in my teeth.' }) } },
      { say: { who: 'officer', radio: true, text: by(officer, { nandita: 'The cups on the bonnet just moved. What have you done?', aditya: 'The ground moved down here. Tell me that all of you are standing.' }) }, wait: 0.4 },
    ],
  },
];
