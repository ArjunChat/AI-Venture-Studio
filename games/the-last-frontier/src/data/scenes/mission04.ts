import type { CharacterId } from '../../game/characters/CharacterData';
import type { SceneDef } from '../../game/scenes/SceneDirector';

const by = (who: CharacterId, m: Partial<Record<CharacterId, string>>) => m[who]!;
/** Short passages of Mission 04, seen through the player's own eyes. Nothing in them is needed to go on. */
export const SCENES_04: SceneDef[] = [
  { id: 's4_arrival', at: { x: 13, z: 78, r: 10 }, fade: true, when: (s) => s.objective === 'm4_tea', beats: () => [
    { look: [2, 4, 20], wait: 3.2 }, { look: 'sentry', say: { who: 'sentry', emotion: 'confident', gesture: 'present', text: 'Welcome to Devgarh, sir. There is a street, and there is a river. The school is up the street and to the left. Follow the smell of lentils.' }, wait: 0.4 },
  ] },
  { id: 's4_yard', at: { x: -30, z: 12, r: 8 }, delay: 0.4, when: (s) => s.objective === 'm4_tea', beats: ({ fourth }) => [
    { look: [-44, 1, 15], wait: 2.6 }, { look: 'fourth', say: { who: 'fourth', emotion: 'surprised', gesture: 'talk', text: by(fourth, { rohan: 'That is them. That is actually them. I have been looking at their empty beds for a week, and they are arguing about salt.', aditya: 'Forty-one people. I have only ever known them as a number that was missing. They are louder than I had imagined.' }) }, wait: 0.4 },
  ] },
  { id: 's4_steps', at: { x: -38, z: 12, r: 11 }, delay: 2, when: (s) => s.did('coffins_dhanraj') && s.joined && !s.decided('truth'), beats: ({ squad }) => (squad === 'vikram' ? [
    { look: 'squad', say: { who: 'squad', emotion: 'sad', gesture: 'talkRelaxed', text: 'Chacha. In 2006 I carried Mohan\'s box. From the lorry to your door.' }, wait: 1.2 },
    { look: 'elder', say: { who: 'elder', emotion: 'sad', gesture: 'talkRelaxed', text: 'I know. I watched your back. You did not bend.' }, wait: 0.8 }, { look: 'squad', say: { who: 'squad', emotion: 'surprised', gesture: 'listen', text: 'You knew.' }, wait: 0.6 },
    { look: 'elder', say: { who: 'elder', emotion: 'sad', gesture: 'talk', text: 'I was waiting for one of you to mention it. I thought that it would be sooner. Sit down, boy. The lentils are getting cold.' }, wait: 0.8 },
  ] : [{ look: 'squad', say: { who: 'squad', emotion: 'sad', gesture: 'talkRelaxed', text: 'I did not hear any of that, Subedar. I was looking at the goat. It is a very interesting goat.' }, wait: 0.5 }]) },
  { id: 's4_river', at: { x: 32, z: -24, r: 8 }, delay: 0.3, when: (s) => s.joined && !s.decided('truth'), beats: ({ squad }) => [
    { look: [62, -3, -24], wait: 2.8 }, { look: 'squad', say: { who: 'squad', emotion: 'focused', gesture: 'talk', text: by(squad, { vikram: 'Hear the stones going along the bottom? That is a healthy river. Bad-tempered, but healthy.', rohan: 'It is so loud that I cannot hear myself being nervous. I quite like it.' }) }, wait: 0.3 },
  ] },
  { id: 's4_yardwall', at: { x: 27, z: 96, r: 9 }, delay: 0.2, when: (s) => s.objective === 'm4_depot' && !s.decided('depot'), beats: ({ squad }) => [
    { look: [36, 3, 118], wait: 2.6 }, { look: 'squad', say: { who: 'squad', emotion: 'focused', gesture: 'talk', text: by(squad, { vikram: 'Look at the smoke. It goes to the left. So everybody down there keeps to the right. We go in where it stings.', rohan: 'They are feeding the stove with folders. I can see the labels. Somebody typed those labels.' }) }, wait: 0.3 },
  ] },
  { id: 's4_bend', at: { x: 9, z: -130, r: 8 }, delay: 0.4, when: (s) => s.objective === 'm4_road', beats: ({ fourth }) => [
    { look: [20, 1.4, -112], wait: 2.4 }, { look: 'fourth', say: { who: 'fourth', emotion: 'concerned', gesture: 'talkNervous', text: by(fourth, { rohan: 'They are sitting down behind the stones, all in a row. The small one is holding my torch. She has asked me whether we are winning.', aditya: 'They are down behind the stones. Every one of them can hear us. Whatever you do next, you do it in front of them.' }) }, wait: 0.3 },
  ] },
  { id: 's4_quiet', at: { x: 20, z: -80, r: 22 }, delay: 0.4, when: (s) => s.objective === 'm4_river', beats: () => [
    { look: [52, -3, -84], wait: 3.2 }, { say: { who: 'officer', emotion: 'concerned', gesture: 'talk', radio: true, text: 'I am at the footbridge. Come and look at this. No. Come and listen to it.' }, wait: 0.4 },
  ] },
  { id: 's4_gone', at: { x: 38, z: -83, r: 16 }, delay: 0.6, when: (s) => s.did('road_gone') && s.objective === 'm4_call', beats: () => [
    { look: [10, 2, 90], wait: 2.6 }, { say: { who: 'sentry', emotion: 'surprised', gesture: 'talk', radio: true, text: 'Sir? Sodhi, at the bus stand. You know the road, sir? You will not believe this. It is not here.' }, wait: 0.6 },
  ] },
];
