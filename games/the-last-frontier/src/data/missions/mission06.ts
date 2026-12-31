import type { MissionDef, OptionalDef } from '../../game/missions/types';
import { BOX, CREST, HOOD, SHAFT } from '../world/headwallPlan';

export const OPTIONAL_06: OptionalDef[] = [
  { id: 'm6_call', title: 'Ring the valley', hint: 'There is a telephone in the valve chamber that is older than Sector. Somebody is still on the other end.', opensAt: 'm6_door', goal: { type: 'story' }, marker: { x: -51.2, z: -30.6 } },
  { id: 'm6_names', title: 'Seven hooks', hint: 'The shift of October 2006 ate in the room behind the valves.', opensAt: 'm6_door', goal: { type: 'inspect', object: 'crew_hooks' }, marker: { x: -77.4, z: -29.6 } },
  { id: 'm6_lamp', title: 'The third lamp', hint: 'Seven lamps stand on a rail in Gallery Two. One of them belonged to Mohan Negi.', opensAt: 'm6_door', goal: { type: 'story' }, marker: { x: -108, z: -26 } },
  { id: 'm6_goodbye', title: 'Say it now', hint: 'Whoever has come this far with you may have something to say. Later there will be no time for it.', opensAt: 'm6_facts', goal: { type: 'story' } },
];
/** Where the last work is done, by what has been decided. */
export const WORK = { release: { x: BOX.x, z: BOX.z }, hold: { x: -64.4, z: -27.6 }, close: { x: -100, z: -25 }, leave: { x: -51.8, z: -30.6 }, phone: { x: -51.8, z: -30.6 }, shaft: SHAFT, hood: HOOD } as const;

export const MISSION_06: MissionDef = {
  id: 'm06_the_last_frontier', code: 'MISSION 06', title: 'THE LAST FRONTIER',
  opening: [
    'Chhaya Tal, half past four in the morning. The snow has stopped.',
    'There is nobody left up here to be afraid of. There is a bank of loose stone, and a lake that leans against it.',
    'Under the bank lies an old gallery. In the gallery stands a door that can only be shut from the wet side.',
    'Everybody who still knows anything about it is on this mountain, and all of them are tired.',
  ],
  objectives: [
    { id: 'm6_lake', title: 'Look at the lake', hint: 'A path leads down from the crest to the measuring staff. Lt Sethi has his lamp there.', goal: { type: 'inspect', object: 'lake_mark' }, marker: { x: 22, z: -36 }, hour: 0 },
    { id: 'm6_gate', title: 'Open the gate to the old headworks', hint: 'West along the crest and down to the yard. Nikhil Suri\'s key is the small one. One has to lift the lock a little.', goal: { type: 'event', event: 'gate_opened' }, marker: { x: -61.8, z: -2.4 }, hour: 0.08 },
    { id: 'm6_door', title: 'Go down to Door Four', hint: 'Gallery One leaves the valve chamber in the east. It is more than a kilometre, and one has to bend down.', goal: { type: 'inspect', object: 'door_look' }, marker: { x: -45, z: -27 }, hour: 0.2 },
    { id: 'm6_facts', title: 'Hear what is still possible', hint: 'Lt Bhandari sits at the lake gauge in the valve chamber. She has been doing sums.', goal: { type: 'talk', npc: 'meher' }, marker: { x: -55.4, z: -31 }, hour: 0.36 },
    { id: 'm6_say', title: 'Say what is to be done', hint: 'Everybody is standing around the valves. Nobody is going to say it for you.', goal: { type: 'decide', decision: 'finale' }, marker: { x: -61, z: -24.6 }, hour: 0.46 },
    { id: 'm6_act', title: 'Do it', hint: 'You know where.', goal: { type: 'event', event: 'water_done' }, hour: 0.62 },
    { id: 'm6_dawn', title: 'Go up to the crest', hint: 'It is getting light. They are standing around the school bench, and nobody sits down on it.', goal: { type: 'event', event: 'dawn_seen' }, marker: { x: 6, z: CREST(6) + 2 }, hour: 1 },
  ],
  optional: OPTIONAL_06,
  defeat: ['has been carried up to the yard.', 'Nobody up here wants to hurt you. The mountain does not want anything either.'],
  debrief: [],
  nextHook: 'Eleven days later somebody walks through the Silent Valley.',
};
