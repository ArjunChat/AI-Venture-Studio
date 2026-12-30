import type { CharacterId } from '../../game/characters/CharacterData';
import type { SceneDef } from '../../game/scenes/SceneDirector';

const by = (who: CharacterId, m: Partial<Record<CharacterId, string>>) => m[who]!;
/** Short passages of Mission 03, seen through the player's own eyes. Nothing in them is needed to go on. */
export const SCENES_03: SceneDef[] = [
  { id: 's_arrival', at: { x: -7, z: 116, r: 9 }, fade: true, when: (s) => s.objective === 'm3_brief', beats: ({ officer }) => [
    { look: [0, 26, -10], wait: 3 }, { look: [-2, 0.5, 100], wait: 1.6 },
    { say: { who: 'officer', emotion: 'neutral', gesture: 'present', text: by(officer, { nandita: 'There you are. I have been talking to a cold fire. It is a good listener.', aditya: 'Over here. Mind the ring of stones, it is the last thing they built.' }) }, wait: 0.4 },
  ] },
  { id: 's_face', at: { x: 0, z: 12, r: 12 }, delay: 0.6, when: (s) => s.objective === 'm3_enter' && s.joined && !s.decided('station_entry'), beats: ({ squad, fourth }) => [
    { look: [0, 3.6, 0], wait: 2.4 },
    { look: 'squad', say: { who: 'squad', emotion: 'surprised', gesture: 'talk', text: by(squad, { vikram: 'DHRUVA. That is the star that does not move. Somebody had a sense of humour, or none at all.', rohan: 'It has a name. It has a name over the door, like a cinema.' }) } },
    { look: [1.36, 1.5, 0.3], wait: 1.2 }, { look: 'fourth', say: { who: 'fourth', emotion: 'focused', gesture: 'talk', text: by(fourth, { rohan: 'There is a tube. Like on a ship. Do we... talk to it?', aditya: 'No footprints on the ledge. No guard. Either they are very sure, or there is nobody left to put here.' }) }, wait: 0.3 },
  ] },
  { id: 's_doormat', at: { x: 0, z: -5, r: 5 }, delay: 0.4, when: (s) => s.decided('station_entry') === 'invited' && s.objective === 'm3_quarters', beats: () => [
    { look: [0, 1.5, -22], wait: 2.2 }, { say: { who: 'sarita', emotion: 'neutral', gesture: 'talk', text: 'Boots! There is a mat. I am in the sick room, I have my hands full. Look at whatever you like. You will anyway.' }, wait: 0.4 },
  ] },
  { id: 's_burnt', at: { x: 0, z: -5, r: 5 }, delay: 0.4, when: (s) => s.decided('station_entry') === 'forced' && s.objective === 'm3_quarters', beats: () => [
    { look: [0, 1.5, -22], wait: 1.8 }, { say: { who: 'sarita', emotion: 'angry', gesture: 'talkFirm', text: 'Put that bar down! There is a sick man in here! If you want to break something else, start with the kettle.' }, wait: 0.4 },
  ] },
  { id: 's_below', at: { x: 0, z: -84, r: 3.4 }, delay: 0.3, when: (s) => s.objective === 'm3_warnings' || s.objective === 'm3_decide', beats: ({ squad }) => [
    { look: [-1.55, 1.4, -86], wait: 2.6 }, { say: { who: 'squad', emotion: 'sad', gesture: 'talk', text: by(squad, { vikram: 'Do not put your hand on the door, please. Not until you have read the wall.', rohan: 'It is a grave. Somebody has put a lamp there. We are standing in front of a grave, and it is a door.' }) }, wait: 0.4 },
  ] },
  { id: 's_1610', at: { x: -20.5, z: -53, r: 30 }, when: (s) => s.did('second_shot') && s.objective === 'm3_water', beats: ({ fourth }) => [
    { look: [-20.4, 1.7, -48.4], wait: 1.6 },
    { say: { who: 'pant', emotion: 'surprised', gesture: 'talkNervous', text: 'That is not possible. The fourth float. There is only rock there. There is only rock!' }, wait: 0.2 },
    { say: { who: 'pant', emotion: 'determined', gesture: 'talkFirm', text: 'Listen. The wheel, or the papers. There is time for one. The gallery behind me goes straight down to the door. The ramp goes to both.' }, wait: 0.2 },
    { look: 'fourth', say: { who: 'fourth', emotion: 'determined', gesture: 'talkFirm', text: by(fourth, { rohan: 'I have got Joshi! I will carry him. Go! Go!', aditya: 'I will take Joshi up. I am counting six of us out of here. Do not make me do it twice.' }) }, wait: 0.2 },
  ] },
  { id: 's_air', at: { x: 0, z: 5, r: 7 }, delay: 0.8, when: (s) => s.objective === 'm3_call', beats: () => [
    { look: [0, 24, 110], wait: 2.4 }, { look: 'sarita', wait: 1 }, { say: { who: 'sarita', emotion: 'sad', gesture: 'talkRelaxed', text: 'Twenty years I have only come out at night. It is very big, isn\'t it. I had forgotten that it goes all the way round.' }, wait: 0.5 },
  ] },
];
