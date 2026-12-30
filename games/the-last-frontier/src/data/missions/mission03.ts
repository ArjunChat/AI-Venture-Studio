import type { MissionDef, OptionalDef } from '../../game/missions/types';

export const OPTIONAL_03: OptionalDef[] = [
  { id: 'm3_shaft', title: 'Find out where the air comes from', hint: 'A flame that leans, leaves where no tree grows, a plan with a line and no length. Air has to come in somewhere.', opensAt: 'm3_quarters', goal: { type: 'story' } },
  { id: 'm3_names', title: 'Read what is written beside Door Four', hint: 'At the end of the lower gallery, on the dry side, somebody keeps a flame burning.', opensAt: 'm3_warnings', goal: { type: 'inspect', object: 'door_names' }, marker: { x: -1.5, z: -84.5 } },
  { id: 'm3_measure', title: 'Compare the plan with the gallery', hint: 'Lt Bhandari chalked her measurements on the wall of the lower gallery. The official plan hangs in the gauge room.', opensAt: 'm3_pant', goal: { type: 'story' } },
  { id: 'm3_drawing', title: 'Find the drawing that was withdrawn', hint: 'Every sheet that was ever drawn here is in the register on the plan chest.', opensAt: 'm3_warnings', goal: { type: 'story' }, marker: { x: 8.4, z: -72.4 } },
];

export const MISSION_03: MissionDef = {
  id: 'm03_forgotten_station', code: 'MISSION 03', title: 'THE FORGOTTEN STATION',
  opening: [
    'The deodars above Sonapani. The next afternoon, under low cloud.',
    'Every line you have followed goes under this hill: the cable from the relay, the armoured one from Kuhasa, and the clicks.',
    'Sector has answered in writing. Find the persons responsible. Detain them. Seal the entrance. Touch nothing.',
    'The next quiet time on the list is 16:10.',
  ],
  objectives: [
    { id: 'm3_brief', title: 'Speak with the officer at the cold fire', hint: 'Where Kestrel stopped, and somebody came to meet them.', goal: { type: 'talk', npc: 'officer' }, marker: { x: -1, z: 103 }, hour: 0 },
    { id: 'm3_trail', title: 'Follow the one who walks here at night', hint: 'Look at any two: the ground beyond the fire, the splice in the trees, the old pole by the cutting.', goal: { type: 'examine', anyOf: ['sign_prints', 'sign_splice', 'sign_pole'], count: 2 }, marker: { x: 6, z: 62 } },
    { id: 'm3_enter', title: 'Get into the station', hint: 'There is a steel door in the cliff, a tube to speak into, and a goat path that goes up to the right for no reason a goat would have.', goal: { type: 'event', event: 'station_entered' }, marker: { x: 0, z: 2 }, hour: 0.1 },
    { id: 'm3_quarters', title: 'Find out who lives here', hint: 'Look at any four things: the listening room, the bunk room, the orderly room. All of them are in use.', goal: { type: 'examine', anyOf: ['listen_chart', 'listen_keys', 'bunk_calendars', 'bunk_beds', 'type_machine', 'type_manual', 'plant_board'], count: 4 }, marker: { x: 0, z: -30 } },
    { id: 'm3_sentry', title: 'Speak with the man in the sick room', hint: 'Third door on the left. Somebody in there is trying not to cough.', goal: { type: 'talk', npc: 'joshi' }, marker: { x: -8.4, z: -48 } },
    { id: 'm3_pant', title: 'Speak with the engineer', hint: 'He is in the gauge room, at the end of the passage. He has heard you since the front door.', goal: { type: 'talk', npc: 'pant' }, marker: { x: -21.5, z: -52 }, hour: 0.3 },
    { id: 'm3_warnings', title: 'Read the three warnings', hint: 'They lie on the desk in the drawing office, down the ramp. He has kept the receipts.', goal: { type: 'examine', anyOf: ['file_one', 'file_two', 'file_three'], count: 3 }, marker: { x: 7.2, z: -74.4 } },
    { id: 'm3_decide', title: 'Decide what happens to Ishwar Pant', hint: 'The order says detain him. He is back at his gauges.', goal: { type: 'decide', decision: 'pant' }, marker: { x: -21.5, z: -52 }, hour: 0.5 },
    { id: 'm3_water', title: 'There is time for one thing', hint: 'The wheel of Door Four is on the wet side. The stamped originals are in the drawing office. The water is on its way to both.', goal: { type: 'decide', decision: 'water' }, marker: { x: 0, z: -84 }, hour: 0.65 },
    { id: 'm3_carry', title: 'Get out of the lower level', hint: 'Do not run in it. Walk, and keep a hand on the wall.', goal: { type: 'event', event: 'water_settled' } },
    { id: 'm3_out', title: 'Go up into the open', hint: 'Along the main passage and out through the steel door.', goal: { type: 'event', event: 'above_ground' }, marker: { x: 0, z: 6 }, hour: 0.85 },
    { id: 'm3_call', title: 'Hear what Sector wants', hint: 'The officer has a call holding on the vehicle set.', goal: { type: 'talk', npc: 'officer' }, marker: { x: 4.4, z: 12 }, hour: 1 },
  ],
  optional: OPTIONAL_03,
  defeat: ['is hurt and has been carried up to the cutting.', 'Nobody in this hill wants to harm you.'],
  debrief: [
    'There is no army behind the pass. There is a lake.',
    'A retired engineer wrote three letters about it. The first came back, the second was noted, and the third was initialled by your own task force, unread.',
    'Nobody stole the movement orders. The lorry company was on the distribution list.',
  ],
  nextHook: 'Tomorrow the people of Sonapani are to be taken home, as proof that nothing is wrong.',
};
