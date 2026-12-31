import type { MissionDef, OptionalDef } from '../../game/missions/types';
import { on } from '../world/seedhiPlan';

const CORE = on('core', 0, 0), RELAY = on('relay', 0, 0);
export const OPTIONAL_05: OptionalDef[] = [
  { id: 'm5_drawing', title: 'Ishwar Pant and the true drawing', hint: 'He believes the plan on his wall. You have seen the one that was taken off it.', opensAt: 'm5_shed', goal: { type: 'story' }, marker: on('shed', 0.4, -0.9) },
  { id: 'chain', title: 'The chain on the works road', hint: 'Three men, a hut on runners and a drum with a fire in it. The road can be left by the pipes in the east.', opensAt: 'm5_up', goal: { type: 'story' }, marker: { x: 60, z: 59 } },
  { id: 'lookout', title: 'Two men at the old lookout', hint: 'They sit where the stair comes out, and they look down at the road. It is behind them that somebody should have thought of.', opensAt: 'm5_up', goal: { type: 'story' }, marker: { x: -80, z: 13 } },
  { id: 'camp', title: 'The works, under the lamps', hint: 'Three masts with lamps, each with its own switch, and snow between them.', opensAt: 'm5_up', goal: { type: 'story' }, marker: { x: 27, z: -76 } },
  { id: 'm5_boy', title: 'The young guard from the junction', hint: 'He stands at the gap in the fence, east of the gate, and he is limping.', opensAt: 'm5_up', goal: { type: 'story' }, marker: { x: 55.6, z: -43.6 } },
  { id: 'm5_shaft', title: 'Where the snow does not stay', hint: 'Lt Bhandari has written down the warmth of the air for two weeks. Somewhere north of the core shed there is a place that does not freeze.', opensAt: 'm5_find', goal: { type: 'story' }, marker: { x: -10.4, z: -106.4 } },
  { id: 'mouth', title: 'Hold the tunnel mouth', hint: 'They want the tunnel shut and everybody gone. Lt Bhandari needs a few minutes, and nobody in the doorway.', opensAt: 'm5_mouth', goal: { type: 'story' }, marker: { x: 26, z: -113 } },
];

export const MISSION_05: MissionDef = {
  id: 'm05_point_of_no_return', code: 'MISSION 05', title: 'POINT OF NO RETURN',
  opening: [
    'Thandi Seedhi, the Cold Stair. Past midnight, eleven degrees below zero.',
    'The road to the south has gone into the river. The only road that is left ends here, at a lorry shed, and above it lies the works.',
    'Ishwar Pant asked for one load, to let the lake out slowly. The works has brought up two.',
    'Two lieutenants of Kestrel have been up there for two weeks. Nobody has asked for them.',
  ],
  objectives: [
    { id: 'm5_shed', title: 'Decide the way up', hint: 'Everybody is around the table in the lorry shed. So is everything you have brought.', goal: { type: 'talk', npc: 'officer' }, marker: on('shed', -1.2, -1.7), hour: 0 },
    { id: 'm5_up', title: 'Get up to the works', hint: 'The works road goes up to the chain. The pipes in the east lead round it.', goal: { type: 'event', event: 'works_reached' }, marker: { x: 36, z: -30 }, hour: 0.1 },
    { id: 'm5_find', title: 'Find the two lieutenants', hint: 'They work in the core shed, at the western edge of the camp. There is a guard in front of it, and he looks cold. Nobody guards the back wall.', goal: { type: 'talk', npc: 'meher' }, marker: CORE, hour: 0.3 },
    { id: 'm5_load', title: 'See what Saral has put in Gallery One', hint: 'The tunnel mouth is in the rock wall, north of the masts. It is on the right, behind the timbers.', goal: { type: 'inspect', object: 'added_charge' }, marker: { x: 32, z: -132 }, hour: 0.45 },
    { id: 'm5_mouth', title: 'Give Lt Bhandari time at the load', hint: 'Keep everybody out of the tunnel until she has followed the wire. A voice carries well in there. So does a lamp.', goal: { type: 'event', event: 'wire_traced' }, marker: { x: 26, z: -118 }, hour: 0.6 },
    { id: 'm5_relay', title: 'Decide what Devgarh hears', hint: 'The wire ends at the set in the relay hut, east of the spoil heaps. One switch, and two things hang on it.', goal: { type: 'decide', decision: 'warning' }, marker: RELAY, hour: 0.7 },
    { id: 'm5_works', title: 'The night shift, or the office', hint: 'The snow has buried the refuge box with the night shift in it. Suri\'s office is on fire, with the certificate on the wall. There is time for one.', goal: { type: 'decide', decision: 'works' }, marker: { x: 48, z: -86 }, hour: 0.8 },
    { id: 'm5_suri', title: 'Speak with Nikhil Suri', hint: 'He is sitting on a crate in front of what used to be his site.', goal: { type: 'talk', npc: 'suri' }, marker: { x: 46.6, z: -76 }, hour: 0.9 },
    { id: 'm5_gauge', title: 'Go back to the core shed', hint: 'The others have come up. Lt Bhandari wants everybody to be quiet for a moment.', goal: { type: 'talk', npc: 'officer' }, marker: CORE, hour: 1 },
  ],
  optional: OPTIONAL_05,
  defeat: ['is hurt and has been carried down to the lorry shed.', 'Nobody has to walk through the lamps. Each mast has a switch where its light ends, and the snow banks are higher than a man who kneels.'],
  debrief: [
    'Saral\'s load was never meant to let the lake out. It was meant to bring the gallery down, so that nobody could ever go in and look.',
    'The guards have gone down the road, or sit in the mess with their hands around a cup. Nikhil Suri has stopped giving orders.',
    'The gauge clicks without a gap.',
  ],
  nextHook: 'There is one door left in this mountain, and it can only be shut from the wet side.',
};
