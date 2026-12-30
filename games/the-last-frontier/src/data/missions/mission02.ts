import type { MissionDef, OptionalDef } from '../../game/missions/types';

export const OPTIONAL_02: OptionalDef[] = [
  { id: 'searchers', title: 'Find out who is searching the ravine', hint: 'Three men are resting above the eastern ford, with a sheet of paper on a crate. Watch first.', opensAt: 'm2_relay', goal: { type: 'inspect', object: 'halt_sheet' }, marker: { x: 36, z: -35 } },
  { id: 'yard', title: 'Get past the men at the health post', hint: 'They are waiting outside the only door with a lamp. There is another door, a generator, and a low wall within calling distance.', opensAt: 'm2_settlement', goal: { type: 'story' }, marker: { x: -22, z: -98 } },
  { id: 'm2_water', title: 'Find out what is being measured', hint: 'A drum in the relay hut draws a line that climbs. Three boards stand in the stream below. Read one of them.', opensAt: 'm2_tape', goal: { type: 'story' }, marker: { x: 59.8, z: -16 } },
  { id: 'm2_stores', title: 'Look into the old works shed', hint: 'North-east of the houses. One half has fallen in. The other half has been swept.', opensAt: 'm2_settlement', goal: { type: 'inspect', object: 'shed_waybill' }, marker: { x: 62, z: -118 } },
];

export const MISSION_02: MissionDef = {
  id: 'm02_ghost_signal', code: 'MISSION 02', title: 'GHOST SIGNAL',
  opening: [
    'Kuhasa Meadow, two valleys above Himshikhar. An hour and a half before sunrise.',
    'Four nights ago Kestrel spoke for the last time from a relay camp up here. Sector holds the recording. It is forty-one seconds long.',
    'The camp was reported struck, and all four accounted for on the move. Nobody has gone up to look.',
    'Since last night something in the meadow has been sending two clicks, every nine minutes, on Kestrel\'s frequency.',
  ],
  objectives: [
    { id: 'm2_brief', title: 'Speak with the officer at the road head', hint: 'The motor road ends here. The officer is standing by the supply crates.', goal: { type: 'talk', npc: 'officer' }, marker: { x: -56, z: 163 }, hour: 0 },
    { id: 'm2_trail', title: 'Follow Kestrel\'s trail to the cairn', hint: 'North, past the notice board, through the last of the trees.', goal: { type: 'enter', location: 'cairn' }, marker: { x: -90, z: 104 } },
    { id: 'm2_signs', title: 'Find out who has come this way', hint: 'Look at any two: the cairn, the stone beside it, the ground between them.', goal: { type: 'examine', anyOf: ['trail_cairn', 'trail_stone', 'trail_prints'], count: 2 }, marker: { x: -90, z: 103 } },
    { id: 'm2_camp', title: 'Reach the relay camp', hint: 'The trail runs down to the south bank of the ravine. The cairns mark it.', goal: { type: 'enter', location: 'camp' }, marker: { x: -40, z: 46 }, hour: 0.12 },
    { id: 'm2_search', title: 'Search the camp', hint: 'Look at any four things. How somebody leaves a place says why.', goal: { type: 'examine', anyOf: ['camp_beds', 'camp_fire', 'camp_tent', 'camp_batteries', 'camp_aerial', 'camp_rations'], count: 4 }, marker: { x: -40, z: 46 } },
    { id: 'm2_set', title: 'Recover the field radio', hint: 'It stands under the small awning at the western edge of the camp.', goal: { type: 'inspect', object: 'camp_radio' }, marker: { x: -46.4, z: 41.2 } },
    { id: 'm2_judge', title: 'Decide how Kestrel left', hint: 'Talk it through with the two who searched with you.', goal: { type: 'decide', decision: 'camp_view' } },
    { id: 'm2_relay', title: 'Find where the clicks come from', hint: 'East along the bank. There is a mast that is not on the signals plan.', goal: { type: 'enter', location: 'gauge' }, marker: { x: 106, z: 8 }, hour: 0.28 },
    { id: 'm2_source', title: 'Examine the relay hut', hint: 'Look at any three: the rack, the log book, the cable outside, the mast.', goal: { type: 'examine', anyOf: ['relay_rack', 'relay_log', 'relay_cable', 'relay_mast'], count: 3 }, marker: { x: 105, z: 6 } },
    { id: 'm2_tape', title: 'Play what the recorder holds', hint: 'A tape machine has been wired to the receiver. It stands on the table in the hut.', goal: { type: 'inspect', object: 'relay_recorder' }, marker: { x: 105.4, z: 4.4 } },
    { id: 'm2_settlement', title: 'Find Kestrel\'s signaller', hint: 'Cross the ravine at the eastern ford and go up to the stone houses. The voice on the tape said there is a lamp.', goal: { type: 'enter', location: 'settlement' }, marker: { x: -30, z: -100 }, hour: 0.45 },
    { id: 'm2_survivor', title: 'Reach the wounded man', hint: 'He is in the health post, in the back room.', goal: { type: 'talk', npc: 'karan' }, marker: { x: -19, z: -105 } },
    { id: 'm2_report', title: 'Report to Sector', hint: 'There is a radio on the desk in the front room. Decide what you say before you press the key.', goal: { type: 'decide', decision: 'briefing' }, marker: { x: -25.3, z: -106.2 }, hour: 0.6 },
    { id: 'm2_hide', title: 'Go up to the shepherds\' lookout', hint: 'West of the houses and above them. Somebody has been watching the health post from there.', goal: { type: 'enter', location: 'hide' }, marker: { x: -120, z: -58 }, hour: 0.75 },
    { id: 'm2_dar', title: 'Speak with the man in the lookout', hint: 'Slowly, and with empty hands.', goal: { type: 'talk', npc: 'dar' }, marker: { x: -121, z: -58 } },
    { id: 'm2_dawn', title: 'Watch the headwall at 06:40', hint: 'The binoculars stand on the wall of the lookout. They are already pointing the right way.', goal: { type: 'inspect', object: 'hide_glasses' }, marker: { x: -117.1, z: -57.4 }, hour: 0.92 },
  ],
  optional: OPTIONAL_02,
  defeat: ['is hurt and being carried back to the road head. The clicks have not stopped.', 'Nobody up here has to be fought. They can be gone round, sent away, or talked out of it.'],
  debrief: [
    'Kestrel was never lost. They walked back through their own camp on their own feet, switched their radios off and went on. Somebody at Sector knew it the same night.',
    'The clicks are a gauge, and it is measuring water. There is hardly any water in Kuhasa.',
    'At 06:40 a light stood on the northern headwall, and the ground moved.',
  ],
  nextHook: 'Captain Lepcha was taken alive, by men in your uniform, in a lorry that has a company stamp.',
};
