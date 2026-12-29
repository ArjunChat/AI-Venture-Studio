import type { CharacterData } from '../../game/characters/CharacterData';

export const CHARACTERS: CharacterData[] = [
  {
    id: 'aditya', name: 'Aditya Menon', rank: 'Captain', shortRank: 'Capt.', callsign: 'VAJRA ACTUAL', age: 32, role: 'Task Force Commander', gender: 'm',
    personality: ['Composed', 'Experienced', 'Analytical'],
    biography: 'A second-generation surveyor\'s son from the coast who learned to read mountains the way his father read tides. Menon built Task Force Vajradhar around one rule: nobody walks into ground they have not first understood.',
    campaign: 'Command decisions. Balances the mission against the civilians still living inside it.',
    quote: 'Slow is only slow until you count the people who came back.',
    attributes: { leadership: 9, fieldcraft: 7, intelligence: 7, endurance: 7 }, model: 'aditya', customization: { uniform: 'highland' },
  },
  {
    id: 'nandita', name: 'Nandita Rao', rank: 'Major', shortRank: 'Maj.', callsign: 'LANTERN', age: 30, role: 'Intelligence Officer', gender: 'f',
    personality: ['Analytical', 'Observant', 'Independent'],
    biography: 'A signals analyst who asked to be posted closer to the signal. Rao noticed the valley\'s outages were not random three days before anybody asked her opinion, and has not forgiven the delay.',
    campaign: 'Evidence and contradiction. Sees what reports leave out, and who benefits from the gap.',
    quote: 'Silence is data. Somebody chose it.',
    attributes: { leadership: 7, fieldcraft: 6, intelligence: 10, endurance: 6 }, model: 'nandita', customization: { uniform: 'highland' },
  },
  {
    id: 'rohan', name: 'Rohan Deshmukh', rank: 'Lieutenant', shortRank: 'Lt.', callsign: 'KITE', age: 26, role: 'Infantry Officer', gender: 'm',
    personality: ['Ambitious', 'Determined', 'Untested'],
    biography: 'Top of his course and fourteen weeks into his first field posting. Deshmukh trained with two members of the missing recon team. He has volunteered for everything since they stopped answering.',
    campaign: 'A first command under pressure. Learns what certainty costs.',
    quote: 'They would have come looking for me.',
    attributes: { leadership: 6, fieldcraft: 7, intelligence: 6, endurance: 9 }, model: 'rohan', customization: { uniform: 'highland' },
  },
  {
    id: 'vikram', name: 'Vikram Rawat', rank: 'Subedar', shortRank: 'Sub.', callsign: 'OLD STONE', age: 44, role: 'Senior Non-Commissioned Officer', gender: 'm',
    personality: ['Disciplined', 'Practical', 'Experienced'],
    biography: 'Born two valleys over. Rawat has walked these ridges as a shepherd\'s boy and as a soldier, and trusts his knees\' opinion of the weather over the forecast. The villagers of Sonapani know him by his first name.',
    campaign: 'Home ground. Duty to the uniform and to the people it was meant to protect.',
    quote: 'The mountain does not take sides. Remember that.',
    attributes: { leadership: 8, fieldcraft: 10, intelligence: 6, endurance: 8 }, model: 'vikram', customization: { uniform: 'highland' },
  },
];
