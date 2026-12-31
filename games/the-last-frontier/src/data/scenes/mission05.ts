import type { CharacterId } from '../../game/characters/CharacterData';
import type { SceneDef, SceneState } from '../../game/scenes/SceneDirector';
import { LAKE, ROOMS } from '../world/seedhiPlan';

type Words = Partial<Record<CharacterId, string>>; type Beats = ReturnType<SceneDef['beats']>;
const stayed = (s: SceneState, id: 'squad' | 'fourth') => s.cast[id] === s.decided('guard');
/** Said by whoever is there: one of the two may have stayed with the people of Sonapani. */
const either = (d: Omit<SceneDef, 'beats'>, look: [number, number, number], wait: number, emotion: 'focused' | 'concerned' | 'sad' | 'surprised', words: Words, then: Beats = []): SceneDef[] => (['squad', 'fourth'] as const).map((who) => ({
  ...d, id: who === 'squad' ? d.id : `${d.id}_b`, when: (s) => d.when(s) && (who === 'squad' ? !stayed(s, 'squad') : stayed(s, 'squad')), beats: (c) => [{ look, wait }, { look: who, say: { who, emotion, gesture: 'talk', text: words[c[who]]! }, wait: 0.4 }, ...then],
}));
/** Short passages of Mission 05, seen through the player's own eyes. Nothing in them is needed to go on. */
export const SCENES_05: SceneDef[] = [
  { id: 's5_shed', at: { x: ROOMS.shed.x, z: ROOMS.shed.z, r: 12 }, fade: true, when: (s) => s.objective === 'm5_shed', beats: () => [
    { look: [22, 1.1, 142], wait: 3 }, { look: 'officer', say: { who: 'officer', emotion: 'focused', gesture: 'talkRelaxed', text: 'Shut the door, please. That is all the warmth we have.' }, wait: 0.5 },
  ] },
  ...either({ id: 's5_road', at: { x: 52, z: 104, r: 22 }, delay: 0.3, when: (s) => s.objective === 'm5_up' && s.joined }, [40, 22, -60], 3, 'focused', {
    vikram: 'There. The light behind the ridge. That is not the moon. That is where they are working.', rohan: 'It looks like a football ground. From down here it looks almost friendly.', aditya: 'Floodlights. He is not hiding. He thinks that there is nobody left who could look.' }),
  { id: 's5_stair', at: { x: -72, z: 61, r: 7 }, delay: 0.3, sees: 'sarita', when: (s) => s.objective === 'm5_up' && s.did('shed_left'), beats: () => [
    { look: [-74, 9, 57], wait: 2.8 }, { look: 'sarita', say: { who: 'sarita', emotion: 'neutral', gesture: 'talkRelaxed', text: 'My husband showed it to me on our second day. I thought that he wanted to impress me. He only wanted to know whether I could climb.' }, wait: 0.5 },
  ] },
  ...either({ id: 's5_crest', at: { x: -66, z: -94, r: 8 }, delay: 0.2, when: (s) => s.objective === 'm5_up' && s.joined }, [LAKE.x + 6, 9, LAKE.z], 4.5, 'concerned', {
    vikram: 'No birds. Not even tracks at the edge. The animals have known it for longer than we have.', rohan: 'It has no other side. I mean, it has one. I just cannot see it.', aditya: 'I thought that it would be blue.' }),
  ...either({ id: 's5_fence', at: { x: 40, z: -20, r: 15 }, delay: 0.3, when: (s) => s.objective === 'm5_up' && s.joined }, [36, 6, -56], 2.8, 'focused', {
    vikram: 'Three masts. Three switches. A man who can see everything stops listening. Remember that.', rohan: 'There is a gap in the fence, further to the right. And somebody is standing at it. On one leg, more or less.', aditya: 'The lamps show them the snow, not us. Behind the banks it is as dark as in a sack. We go from bank to bank.' }),
  { id: 's5_tunnel', at: { x: 26, z: -120, r: 6 }, delay: 0.3, when: (s) => s.objective === 'm5_load', beats: () => [
    { look: [26, 2, -146], wait: 3.4 }, { look: [26, 0.1, -136], wait: 1.8 },
  ] },
  { id: 's5_wait', at: { x: 27, z: -128, r: 13 }, delay: 6, when: (s) => s.objective === 'm5_mouth' && !s.did('wire_traced'), beats: () => [
    { say: { who: 'meher', emotion: 'focused', gesture: 'talk', text: 'Red goes up, blue goes nowhere. Who puts in a wire that goes nowhere? Do not answer. I am talking to the wire.' }, wait: 0.3 },
  ] },
  { id: 's5_knock', at: { x: 50, z: -92, r: 16 }, delay: 0.2, when: (s) => s.objective === 'm5_works' && s.did('snow_down'), beats: () => [
    { look: [41.4, 1.2, -106], wait: 1.8 }, { say: { who: 'arvind', emotion: 'angry', gesture: 'talkNervous', text: 'The box! The night shift is in that box! Can you hear it? They are knocking!' }, wait: 0.2 }, { look: [ROOMS.office.x, 2, ROOMS.office.z], wait: 1.4 },
  ] },
  { id: 's5_town', at: { x: 50, z: -90, r: 20 }, delay: 1.5, when: (s) => s.objective === 'm5_suri' && s.decided('warning') === 'line', beats: () => [
    { say: { who: 'officer', emotion: 'surprised', gesture: 'talk', radio: true, text: 'I can see Devgarh from the shed. There is a light on. No. There are ten. There are, I cannot count them. What did you do?' }, wait: 0.4 },
  ] },
  { id: 's5_town_siren', at: { x: 50, z: -90, r: 20 }, delay: 1.5, when: (s) => s.objective === 'm5_suri' && s.decided('warning') === 'opened', beats: () => [
    { say: { who: 'officer', emotion: 'concerned', gesture: 'talk', radio: true, text: 'The siren is still going. The windows are coming on, all along the river. And something up there made my cup jump off the table. Was that you?' }, wait: 0.4 },
  ] },
  { id: 's5_town_dark', at: { x: 50, z: -90, r: 20 }, delay: 1.5, when: (s) => s.objective === 'm5_suri' && s.decided('warning') === 'silent', beats: () => [
    { say: { who: 'officer', emotion: 'sad', gesture: 'talk', radio: true, text: 'I can see Devgarh from the shed. Four street lamps, and the clinic. It is a quiet night down there. I thought that you should hear it from somebody.' }, wait: 0.4 },
  ] },
];
