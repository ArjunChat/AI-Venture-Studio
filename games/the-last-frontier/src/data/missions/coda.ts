import type { MissionPackage, Whereabouts } from '../../game/missions/MissionPackage';
import type { MissionDef } from '../../game/missions/types';
import type { CharacterId } from '../../game/characters/CharacterData';
import type { LivingState, StoryDirector } from '../../game/story/StoryDirector';
import { outcomeOf } from '../campaign/rules';
import { DIALOGUE_CODA, lostOne, morning, reckoning } from '../dialogue/coda';
import { VALLEY_AFTER, VALLEY_BURIED } from '../levels/afterwards';
import { CAST_CODA, dressCoda, HERE, objectsOf } from '../world/codaScene';

const at = (x: number, z: number, yaw: number, habits: Whereabouts['habits']): Whereabouts => ({ x, z, yaw, habits });
const how = (s: LivingState) => morning(outcomeOf(s));
/** Where each of the four spends the morning. */
const POST: Record<'after' | 'buried', Record<CharacterId, Whereabouts>> = {
  after: { aditya: at(-7.2, 52.4, 2.2, ['look', 'thoughtful']), nandita: at(-10.5, 64.5, -1.9, ['look2', 'thoughtful']), rohan: at(6.6, 90.4, 2.6, ['stretch', 'dust']), vikram: at(-47.6, -34.2, 1.1, ['dust', 'look']) },
  buried: { aditya: at(114, 24.6, 1.5, ['look', 'thoughtful']), nandita: at(119.6, 20.6, -1.2, ['look2', 'thoughtful']), rohan: at(88, 16.2, -1.2, ['stretch', 'dust']), vikram: at(-46.4, -34.6, 1.1, ['dust', 'look']) },
};
/** Whoever fills a place today stands at their own post, and whoever did not come back stands nowhere. */
const place = (id: 'officer' | 'squad' | 'fourth', of: 'after' | 'buried') => [{ when: (s: LivingState) => lostOne(s) === (s as StoryDirector).cast[id], at: null }, ...(['aditya', 'nandita', 'rohan', 'vikram'] as const).map((w) => ({ when: (s: LivingState) => (s as StoryDirector).cast[id] === w, at: POST[of][w] }))];

function coda(of: 'after' | 'buried'): MissionPackage {
  const h = HERE[of], buried = of === 'buried', objects = objectsOf(h), spot = (id: string) => { const o = objects.find((x) => x.id === id)!; return { x: o.x, z: o.z }; };
  const def: MissionDef = {
    id: buried ? 'coda_buried' : 'coda_valley', code: 'EPILOGUE', title: 'ELEVEN DAYS LATER',
    opening: buried ? ['Silent Valley, eleven days later. Eight in the morning.', 'It has stopped raining. There is a path over the stones already, because there is always somebody who goes first.', 'Nobody has sent you.'] : ['Silent Valley, eleven days later. Eight in the morning.', 'Smoke is coming from the chimneys of Sonapani. It is the first thing one sees now, when one comes round the bend.', 'Nobody has sent you.'],
    objectives: [
      { id: 'coda_gate', title: buried ? 'Say good morning on the ridge' : 'Go through the gate', hint: buried ? 'Naik Sodhi has moved the gate up to Observation Post Garuda.' : 'Naik Sodhi is standing at the barrier, as he did on the first evening.', goal: { type: 'talk', npc: 'sentry' }, marker: buried ? { x: 122.6, z: 23.6 } : { x: 3.6, z: 98.4 } },
      { id: 'coda_paper', title: 'Read what they say about it', hint: buried ? 'Something from Sector has been pinned to the board beside the path.' : 'Something new is lying on the table in the command block.', goal: { type: 'inspect', object: 'coda_paper' }, marker: spot('coda_paper') },
      { id: 'coda_village', title: buried ? 'Go down to where Sonapani was' : 'Go to Sonapani', hint: buried ? 'The path runs down from the ridge and out over the silt. Dhanraj Negi is sitting on his roof.' : 'Out by the north side and up the valley. There is smoke. Dhanraj Negi is outside.', goal: { type: 'talk', npc: 'elder' }, marker: { x: -51.5, z: -38.5 } },
      { id: 'coda_names', title: 'Read the names', hint: 'They have put up a board of apple wood.', goal: { type: 'inspect', object: 'coda_names' }, marker: spot('coda_names') },
      { id: 'coda_relay', title: 'Go up to Himshikhar', hint: 'Stanzin Wangdus calls the valley at eight. He is late today. He may be waiting for somebody.', goal: { type: 'talk', npc: 'signaller' }, marker: { x: 102.4, z: -99.8 } },
    ],
    optional: [{ id: 'coda_words', title: 'A word with each of them', hint: 'They are all somewhere in the valley this morning, each at their own place.', opensAt: 'coda_gate', goal: { type: 'story' } }],
    defeat: ['has slipped and fallen badly.', 'There is no hurry any more.'], debrief: [], nextHook: 'There were other ways down from that mountain.',
  };
  return {
    coda: true, def, level: buried ? VALLEY_BURIED : VALLEY_AFTER, cast: CAST_CODA(buried), objects, dress: dressCoda(h, buried), script: DIALOGUE_CODA, squad: { after: null, bark: '', never: true }, encounters: [], safe: { x: 0, z: 0, hx: 400, hz: 400 },
    routines: Object.fromEntries(CAST_CODA(buried).map((n) => [n.id, { pace: 1, stations: [{ place: 'their place', x: n.x, z: n.z, yaw: n.yaw, wait: 60 }], danger: { x: n.x, z: n.z, yaw: n.yaw, low: false, react: 1, speed: 1 } }])),
    hands: { coda_register: 'page', coda_paper: 'page', coda_names: 'touch', coda_chair: 'touch' }, views: {},
    whereabouts: {
      officer: place('officer', of), squad: place('squad', of), fourth: place('fourth', of),
      pant: [{ when: (s) => how(s) !== 'slow', at: null }, { when: () => true, at: at(-11.6, 57.2, -1.2, ['thoughtful', 'touchFace']) }],
      sarita: [{ when: () => true, at: at(-63.8, -40.2, -0.6, ['thoughtful', 'look2']) }],
    },
    shown: {
      ...Object.fromEntries((['aditya', 'nandita', 'rohan', 'vikram'] as const).map((w) => [`eighth_${w}`, (s: LivingState) => lostOne(s) === w])), nine_more: (s) => how(s) === 'flood' && outcomeOf(s)?.people === 'lost',
      lamp_home: (s) => s.decided('lamp') === 'taken', lamps_up: (s) => s.decided('lamp') !== 'taken' && how(s) === 'slow', jars: (s) => s.decided('lamp') !== 'taken' && how(s) !== 'slow',
    },
    story: {
      topics: [], remarks: [], overheard: [], hints: {}, carried: [], found: {}, flags: {}, unarmed: {}, scripted: () => true, expects: (_, __, distance) => distance < 9,
      tick(s) { const { player } = s.cast, gone = lostOne(s); if (s.mission.optionalState('coda_words') === 'open' && (['aditya', 'nandita', 'rohan', 'vikram'] as const).every((w) => w === player || w === gone || s.did(`met_${w}`))) s.mission.finishOptional('coda_words'); },
    },
    /** If the one who was played did not come back, somebody else walks through the valley. */
    enter: (c) => { const gone = c.people[c.player] === 'lost'; return gone ? { as: c.player === 'nandita' ? 'aditya' : 'nandita' } : {}; },
    epilogue: (f) => reckoning(f),
  };
}
export const CODA: readonly MissionPackage[] = [coda('after'), coda('buried')];
