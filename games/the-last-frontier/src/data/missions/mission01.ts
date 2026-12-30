import type { MissionDef } from '../../game/missions/types';
import { OPTIONAL_01 } from './mission01Encounter';

export const MISSION_01: MissionDef = {
  id: 'm01_silent_valley', code: 'MISSION 01', title: 'THE SILENT VALLEY',
  opening: [
    'October 2026. The Silent Valley, northern frontier.',
    'Nine days ago the settlement of Sonapani was evacuated. Six days ago the relay station at Himshikhar stopped transmitting.',
    'Three days ago a four-person reconnaissance team, callsign KESTREL, walked into the deodar forest and did not check in.',
    'Task Force Vajradhar has been sent to find out why.',
  ],
  objectives: [
    { id: 'enter_fob', title: 'Enter the forward operating base', hint: 'Follow the mountain road north through the main gate.', goal: { type: 'enter', location: 'fob' }, marker: { x: 0, z: 92 } },
    { id: 'speak_officer', title: 'Speak with the assigned officer', hint: 'The officer on duty is waiting outside the command block.', goal: { type: 'talk', npc: 'officer' }, marker: { x: -10.5, z: 64.5 } },
    { id: 'visit_briefing', title: 'Visit the briefing area', hint: 'Study the terrain board inside the command block.', goal: { type: 'inspect', object: 'briefing_table' }, marker: { x: -20, z: 62 } },
    { id: 'speak_squad', title: 'Speak with a squad member', hint: 'Your squad is preparing at the motor pool.', goal: { type: 'talk', npc: 'squad' }, marker: { x: -11, z: 42 } },
    { id: 'explore', title: 'Explore the surrounding area', hint: 'Survey any two: Sonapani Settlement, Deodar Forest, Observation Post Garuda.', goal: { type: 'discover', anyOf: ['village', 'forest', 'observation'], count: 2 } },
    { id: 'locate_comms', title: 'Locate the communications building', hint: 'Follow the power line and mountain road north-east to the relay station.', goal: { type: 'enter', location: 'comms' }, marker: { x: 98, z: -103 } },
    { id: 'complete', title: 'Access the relay console', hint: 'Find out why Himshikhar went silent.', goal: { type: 'inspect', object: 'relay_console' }, marker: { x: 113.4, z: -108 } },
  ],
  optional: OPTIONAL_01,
  defeat: ['is hurt and being carried back to the outpost. The relay is still silent.', 'You did not have to win that. The junction can be left alone, gone round, or taken without a shot.'],
  debrief: [
    'Himshikhar was not destroyed. It was switched off, from the inside, by someone holding valid credentials.',
    'The last outgoing packet was addressed to KESTREL. It was sent eleven hours after the team was declared overdue.',
  ],
  nextHook: 'Somebody in this valley is still transmitting.',
};
