import type { LocationId } from '../world/layout';

export type IntelId =
  | 'letters' | 'kestrel_cable' | 'hearth' | 'clean_boots' | 'one_lamp' | 'relay_log' | 'pole_cut' | 'cable_cut' | 'headwall' | 'garuda_log' | 'under_forest' | 'five_left'
  | 'calendar' | 'spliced_line' | 'kestrel_message' | 'four_minutes' | 'guide' | 'one_line' | 'head_counts' | 'pass_word' | 'same_machine' | 'borrowed_radio'
  | 'staff_car' | 'half_sign' | 'filed_tag';
export interface Intel { title: string; text: string; /** Where or from whom, for the field notes. */ source: string; place?: LocationId | 'junction'; /** Worked out from other finds rather than found. */ deduced?: boolean }

/** Everything that can be known in Mission 01. Stage 5 can ask for any of these by name. */
export const INTEL: Record<IntelId, Intel> = {
  letters: { title: 'Two letters, one typeface', text: 'The army blames the district for the evacuation order, the district blames the army. Both letters were typed alike.', source: 'Duty officer', place: 'fob' },
  kestrel_cable: { title: 'A cable on no plan', text: 'Kestrel was looking for a repeater the engineers say does not exist. They reported a cable. It was their last message.', source: 'Duty officer', place: 'fob' },
  hearth: { title: 'Somebody stayed', text: 'A hearth is lit in Sonapani every morning, nine days after the last lorry left.', source: 'Settlement', place: 'village' },
  clean_boots: { title: 'Clean boots', text: 'The men who emptied Sonapani wore our uniform and clean boots, and did not know what the pass is called here.', source: 'Dhanraj Negi', place: 'village' },
  one_lamp: { title: 'One lamp, walking', text: 'At night a single lamp moves through the deodars above the settlement.', source: 'Dhanraj Negi', place: 'forest' },
  relay_log: { title: 'Himshikhar, 02:14', text: 'The relay left the net at 02:14 without storm, power dip or alarm. A clean shutdown.', source: 'Signals log', place: 'fob' },
  pole_cut: { title: 'A pole left for the wind', text: 'The pole was cut two-thirds through. The line beyond it still carries power.', source: 'Relay road' },
  cable_cut: { title: 'Cut after the silence', text: 'The trunk cable was cut in one stroke, after the station had already gone quiet.', source: 'Relay station', place: 'comms' },
  headwall: { title: 'Three short flashes', text: 'Light on the northern headwall, far beyond the relay. Three short, once.', source: 'Garuda binoculars', place: 'observation' },
  garuda_log: { title: 'Garuda, 02:10', text: 'The sentry at Garuda reported lights at the relay at 02:10 and called it in. Nobody answered.', source: 'Sentry log', place: 'observation' },
  under_forest: { title: 'Under, not through', text: 'Kestrel followed the cable and wrote that it runs under the forest.', source: 'Abandoned pack', place: 'forest' },
  five_left: { title: 'Four arrived, five left', text: 'Four sets of prints reach the cold fire. Five sets leave it.', source: 'Cold fire ring', place: 'forest' },
  calendar: { title: 'Our calendar', text: 'The men at the junction hold a list of our convoys, head counts and the times the relay should be quiet. Two of those times are tomorrow.', source: 'Clipboard', place: 'junction' },
  spliced_line: { title: 'A second line', text: 'The relay trunk has been opened at the junction and a new line joined to it. It is looked after.', source: 'Cable junction', place: 'junction' },
  kestrel_message: { title: 'They will send someone kind', text: 'A message to Kestrel, sent eleven hours after they were overdue, told them not to come back to base.', source: 'Relay buffer', place: 'comms' },
  four_minutes: { title: 'Four minutes', text: 'Lights at 02:10, silence at 02:14. Whoever shut the relay down needed four minutes and no instructions.', source: 'Compared logs', deduced: true },
  guide: { title: 'The fifth walked in front', text: 'Kestrel\'s prints fall on top of the fifth set, never under it. Whoever it was walked in front, and nobody was dragged.', source: 'Compared prints', deduced: true },
  one_line: { title: 'One line, two ends', text: 'The cable Kestrel followed and the line at the junction are the same one. It joins the relay to something under the deodars.', source: 'Compared cables', deduced: true },
  head_counts: { title: 'Forty-one people', text: 'The list counts forty-one people out of Sonapani in two lorries, signed in at the old school at Devgarh. All forty-one.', source: 'Clipboard', place: 'junction' },
  pass_word: { title: 'The Cold Stair', text: 'People here call the northern pass Thandi Seedhi, the Cold Stair. Anybody who has served in the valley knows it.', source: 'Dhanraj Negi', place: 'village' },
  same_machine: { title: 'One typist', text: 'The evacuation letters and the list at the junction drop the same letter below the line. One machine wrote all three.', source: 'Compared papers', deduced: true },
  borrowed_radio: { title: 'Somebody answers', text: 'On the night of the shutdown a second carrier came up on our own frequency for nine seconds. It was closer than the relay.', source: 'Stanzin Wangdus', place: 'fob' },
  staff_car: { title: 'One hand, twice', text: 'Five days ago a staff car from Sector came and went. The same hand signed it in and out, and it was not the sentry. Every ration run carries a lorry company\'s stamp instead of a name.', source: 'Gate register', place: 'fob' },
  half_sign: { title: 'KEY OUT BEFORE SH', text: 'An old enamel sign in the relay bunker, half painted over. The end of the last word is under the paint.', source: 'Relay bunker', place: 'comms' },
  filed_tag: { title: 'HW 07', text: 'The generator at the junction had its name filed off. Whoever did it left the stores number.', source: 'Steel tag', place: 'junction' },
};
/** What looking at a thing tells the player. */
export const FOUND_AT: Record<string, IntelId[]> = {
  command_laptop: ['relay_log'], severed_cable: ['cable_cut'], binoculars: ['headwall'], op_log: ['garuda_log'], recon_pack: ['under_forest'], recon_fire: ['five_left'], village_hearth: ['hearth'], fallen_pole: ['pole_cut'], junction_ledger: ['calendar'], junction_box: ['spliced_line'], gate_register: ['staff_car'], relay_sign: ['half_sign'], generator_tag: ['filed_tag'],
};
