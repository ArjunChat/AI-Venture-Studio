import type { MissionDef, OptionalDef } from '../../game/missions/types';

export const OPTIONAL_04: OptionalDef[] = [
  { id: 'm4_message', title: 'A message for Tara Negi', hint: 'Dhanraj has something to say to his granddaughter, and cannot. She works at the clinic, on the west side of the bazaar.', opensAt: 'm4_town', goal: { type: 'story' }, marker: { x: -10, z: -34 } },
  { id: 'm4_drivers', title: 'Ask a driver about the barrier', hint: 'Every lorry slows down on the works road where there is nothing to see. The drivers wait at the bus stand.', opensAt: 'm4_town', goal: { type: 'story' }, marker: { x: 16.6, z: 60.6 } },
  { id: 'm4_list', title: 'Find out who gets a copy', hint: 'Somebody always knew when the convoys would move. The block office keeps the army\'s paper for the whole valley.', opensAt: 'm4_town', goal: { type: 'inspect', object: 'office_list' }, marker: { x: -10, z: 33 } },
  { id: 'depot', title: 'The works yard', hint: 'Half a dozen men, two lorries and a lamp on a post. The wall ends behind the coal, on the river side.', opensAt: 'm4_depot', goal: { type: 'story' }, marker: { x: 34, z: 122 } },
  { id: 'm4_lepcha', title: 'One loaf a day', hint: 'A cold store with no apples in it, and a bolt on the outside.', opensAt: 'm4_depot', goal: { type: 'story' }, marker: { x: 47, z: 134.5 } },
  { id: 'river_road', title: 'The lorry in the cut', hint: 'Four men and one lorry across the only road. The terrace path goes round the spur. A voice carries down there.', opensAt: 'm4_road', goal: { type: 'story' }, marker: { x: 24, z: -106 } },
];

export const MISSION_04: MissionDef = {
  id: 'm04_lines_of_trust', code: 'MISSION 04', title: 'LINES OF TRUST',
  opening: [
    'Devgarh, on the river. The next day, noon. It has rained for four days.',
    'Forty-one people from Sonapani sleep in an old sawmill here. They were taken out of their houses with a forged letter, and it may have saved their lives.',
    'Sector has written a new letter. This one is genuine. It says that they go home tonight.',
    'Lt Col Devika Sanyal expects you at the school kitchen. She has brought sweets.',
  ],
  objectives: [
    { id: 'm4_tea', title: 'Have tea with Lt Col Sanyal', hint: 'The kitchen is at the left end of the old school. She has put out more cups than there are people.', goal: { type: 'talk', npc: 'sanyal' }, marker: { x: -43.6, z: 2 }, hour: 0 },
    { id: 'm4_people', title: 'Meet the people of Sonapani', hint: 'They cook in the school yard, because the stove is here. Ask for Dhanraj Negi.', goal: { type: 'talk', npc: 'elder' }, marker: { x: -41, z: 15.6 }, hour: 0.06 },
    { id: 'm4_town', title: 'Find out what the town knows', hint: 'Look at any three: the notice at the school, the shop\'s book, the clinic\'s book, the departures at the bus stand, the painted marks at the footbridge.', goal: { type: 'examine', anyOf: ['sector_note', 'shop_ledger', 'clinic_register', 'bus_times', 'pier_mark'], count: 3 }, marker: { x: 0, z: -10 }, hour: 0.16 },
    { id: 'm4_order', title: 'Give Sanyal your answer', hint: 'She is still in the kitchen. You can carry the order out, refuse it, or ask her to write down what it is for.', goal: { type: 'decide', decision: 'order' }, marker: { x: -43.6, z: 2 }, hour: 0.34 },
    { id: 'm4_tell', title: 'Tell them what happens tonight', hint: 'They are all at the fire in the yard, and they have seen you come out of that door.', goal: { type: 'decide', decision: 'truth' }, marker: { x: -41, z: 15.6 }, hour: 0.5 },
    { id: 'm4_depot', title: 'Read the works company\'s delivery book', hint: 'They are clearing the office at the river tonight. By morning there will be nothing left to read.', goal: { type: 'inspect', object: 'depot_book' }, marker: { x: 44, z: 113 }, hour: 0.86 },
    { id: 'm4_mill', title: 'Fetch the forty-one from the sawmill', hint: 'North of the town, beyond the cut. They are packed and they are waiting.', goal: { type: 'talk', npc: 'elder' }, marker: { x: -7, z: -146.4 }, hour: 0.94 },
    { id: 'm4_road', title: 'Bring them past the river road', hint: 'A lorry stands across the cut. The people wait behind the bend until you say that it is clear. The terrace path begins behind the sawmill.', goal: { type: 'event', event: 'road_settled' }, marker: { x: 13, z: -127 }, hour: 1 },
    { id: 'm4_place', title: 'See them settled for the night', hint: 'Somebody has to decide who stays with them.', goal: { type: 'decide', decision: 'guard' }, marker: { x: -38, z: 8 }, hour: 1 },
    { id: 'm4_river', title: 'Look at the river', hint: 'It sounds different. The marks on the footbridge pier will say why.', goal: { type: 'event', event: 'road_gone' }, marker: { x: 38, z: -83 }, hour: 1 },
    { id: 'm4_call', title: 'Speak with the officer', hint: 'At the footbridge, with a torch, looking at the same thing as you.', goal: { type: 'talk', npc: 'officer' }, marker: { x: 35, z: -86 }, hour: 1 },
  ],
  optional: OPTIONAL_04,
  defeat: ['is hurt and has been carried to the clinic.', 'Neither the yard nor the cut has to be fought for. There is a way round both, and in both there is somebody who would rather be at home.'],
  debrief: [
    'There was no leak. Copy four of every movement order went to the lorry company, because somebody once asked for the road to be kept free.',
    'The works above Kuhasa have twice the load that Ishwar Pant asked for. The second half is behind the barred gate, in Gallery One.',
    'It rained all night, and the river fell.',
  ],
  nextHook: 'The road down is gone. The only way left goes up.',
};
