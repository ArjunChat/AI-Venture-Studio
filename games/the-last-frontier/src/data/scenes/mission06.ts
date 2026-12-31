import type { CharacterId } from '../../game/characters/CharacterData';
import type { SceneDef, SceneState } from '../../game/scenes/SceneDirector';
import { floods } from '../campaign/rules';
import { BOX, CREST, HOOD, LAKE, TOWN } from '../world/headwallPlan';

type Words = Partial<Record<CharacterId, string>>;
const gone = (s: SceneState, id: 'squad' | 'fourth') => s.cast[id] === s.decided('guard') || (s.decided('door_by') === s.cast[id] && s.did('door_handed'));
/** Said by whoever is there. */
const either = (d: Omit<SceneDef, 'beats'>, look: [number, number, number], wait: number, emotion: 'focused' | 'concerned' | 'sad' | 'surprised', words: Words): SceneDef[] => (['squad', 'fourth'] as const).map((who) => ({
  ...d, id: who === 'squad' ? d.id : `${d.id}_b`, when: (s) => d.when(s) && (who === 'squad' ? !gone(s, 'squad') : gone(s, 'squad') && !gone(s, 'fourth')), beats: (c) => [{ look, wait }, { look: who, say: { who, emotion, gesture: 'talk', text: words[c[who]]! }, wait: 0.4 }],
}));
const DOOR = { x: -98, z: -25, r: 9 }, mine = (s: SceneState) => s.decided('door_by') === s.cast.player, burst = (s: SceneState) => s.did('dam_gone') && floods(s, s.decided('finale') as never);
const pipe = (id: string, e: 'door_13' | 'door_26' | 'door_39', text: string, who: 'meher' | 'officer' = 'meher'): SceneDef => ({ id, at: DOOR, delay: 0.8, when: (s) => s.did(e) && !s.did('four_shut') && mine(s), beats: () => [{ say: { who, emotion: 'sad', gesture: 'talk', radio: true, text }, wait: 0.3 }] });

/** Short passages of Mission 06, seen through the player's own eyes. Nothing in them is needed to go on. */
export const SCENES_06: SceneDef[] = [
  ...either({ id: 's6_lake', at: { x: 28, z: -15, r: 14 }, fade: true, when: (s) => s.objective === 'm6_lake' }, [LAKE.x + 20, 4, LAKE.z], 4.5, 'concerned', {
    vikram: 'She is awake. Look at the edge. That is not how she was lying yesterday.', rohan: 'I thought that it would make a noise. Something that big should make a noise.', aditya: 'So that is all that it is. A bank of stones, and we are standing on it.' }),
  { id: 's6_valley', at: { x: 6, z: CREST(6), r: 7 }, delay: 0.3, when: (s) => s.objective === 'm6_gate' || s.objective === 'm6_lake', beats: () => [{ look: [0, 6, 300], wait: 4 }] },
  { id: 's6_yard', at: { x: -58, z: 22, r: 14 }, delay: 0.3, sees: 'meher', when: (s) => s.objective === 'm6_gate', beats: () => [
    { look: 'meher', say: { who: 'meher', emotion: 'concerned', gesture: 'talkRelaxed', text: 'Four. Three. Did I say four already? Three.' }, wait: 0.4 }, { look: 'officer', say: { who: 'officer', emotion: 'focused', gesture: 'talkRelaxed', text: 'She reads it aloud. We have stopped asking her to stop.' }, wait: 0.4 },
  ] },
  { id: 's6_wet', at: { x: -100, z: -31, r: 9 }, delay: 0.4, when: (s) => s.objective === 'm6_door', beats: () => [{ look: [-107, 1.5, -27], wait: 3.2 }, { look: [-100, 1.3, -22.3], wait: 2.4 }] },
  // --- fifty-two turns
  pipe('s6_thirteen', 'door_13', 'Thirteen. I can hear you in the pipe. It is a very even turn. I thought that I would say so.'),
  pipe('s6_twentysix', 'door_26', 'Twenty-six. That is half. Everybody up here is counting, even those who do not want to.'),
  pipe('s6_thirtynine', 'door_39', 'I have taken the pipe away from her for a moment. I only wanted to say thirty-nine.', 'officer'),
  { id: 's6_knock', at: DOOR, delay: 1.2, when: (s) => s.did('door_knock') && mine(s), beats: () => [{ say: { who: 'officer', emotion: 'sad', gesture: 'talk', radio: true, text: 'We can hear you. All of us. Nobody is going to go away from this pipe.' }, wait: 2.4 }] },
  // --- what comes of it
  { id: 's6_falling', at: { x: BOX.x, z: BOX.z, r: 16 }, delay: 0.4, when: (s) => s.did('dam_gone') && s.decided('finale') === 'release' && !burst(s), beats: () => [{ look: [101, 1, -19], wait: 4 }, { look: [103, 1, 40], wait: 3.4 }, { look: 'pant', say: { who: 'pant', emotion: 'sad', gesture: 'listen', text: 'It is going the way I drew it. Look. It is going exactly the way I drew it.' }, wait: 0.6 }] },
  { id: 's6_hollow', at: { x: BOX.x, z: BOX.z, r: 16 }, delay: 0.4, when: (s) => burst(s) && s.decided('finale') === 'release', beats: () => [{ look: [101, 1, -19], wait: 3 }, { look: 'pant', say: { who: 'pant', emotion: 'surprised', gesture: 'listen', text: 'That is too much. That is far too much. There is a hollow under it.' }, wait: 0.4 }, { look: [TOWN[1].x, 4, TOWN[1].z], wait: 6 }] },
  { id: 's6_breaks', at: { x: 10, z: CREST(10), r: 60 }, delay: 0.2, when: (s) => burst(s) && s.decided('finale') === 'leave', beats: () => [{ look: [100, 1, -19], wait: 5 }, { look: [TOWN[0].x, 2, TOWN[0].z], wait: 8 }, { look: [TOWN[2].x, 2, TOWN[2].z], wait: 9 }] },
  { id: 's6_singing', at: { x: -62, z: -27, r: 11 }, delay: 0.5, when: (s) => s.did('water_held'), beats: () => [{ look: 'meher', say: { who: 'meher', emotion: 'surprised', gesture: 'listen', text: 'Wait. Be quiet, please.' }, wait: 2.6 }, { say: { who: 'meher', emotion: 'confident', gesture: 'talk', text: 'Now. One click. That was a whole breath in between. I had time to breathe in between.' }, wait: 0.4 }] },
  { id: 's6_hood', at: { x: HOOD.x, z: HOOD.z, r: 6 }, delay: 0.2, when: (s) => s.did('shaft_out') && mine(s), beats: () => [{ look: [-20, 30, 220], wait: 4.2 }] },
  { id: 's6_waiting', at: { x: HOOD.x, z: HOOD.z, r: 8 }, delay: 0.6, when: (s) => s.did('came_out'), beats: () => [{ look: [HOOD.x, 0.7, HOOD.z], wait: 2 }, { look: [HOOD.x + 1.8, 1.4, HOOD.z + 1.2], wait: 2.4 }] },
  { id: 's6_pipe', at: { x: -62, z: -27, r: 11 }, delay: 0.6, when: (s) => s.did('wait_valves') && !mine(s), beats: () => [{ look: 'meher', wait: 3 }, { say: { who: 'meher', emotion: 'sad', gesture: 'listen', text: 'Fifty-two. And then somebody knocked. Three times, quite politely. And now nobody is knocking.' }, wait: 1.6 }] },
];
