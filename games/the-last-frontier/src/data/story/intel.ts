import type { LocationId } from '../world/layout';

export type IntelId =
  | 'letters' | 'kestrel_cable' | 'hearth' | 'clean_boots' | 'one_lamp' | 'relay_log' | 'pole_cut' | 'cable_cut' | 'headwall' | 'garuda_log' | 'under_forest' | 'five_left'
  | 'calendar' | 'spliced_line' | 'kestrel_message' | 'four_minutes' | 'guide' | 'one_line' | 'head_counts' | 'pass_word' | 'same_machine' | 'borrowed_radio'
  | 'staff_car' | 'half_sign' | 'filed_tag'
  // Mission 02
  | 'signal_log' | 'five_packs' | 'survey_stone' | 'three_ahead' | 'five_beds' | 'own_batteries' | 'aerial_down' | 'five_rations' | 'set_off' | 'level_drum' | 'level_clicks' | 'cut_log' | 'old_cable' | 'one_way_mast' | 'long_tape' | 'low_stream' | 'other_water'
  | 'search_sheet' | 'sheet_time' | 'cement_up' | 'survey_crate' | 'fifth_man' | 'received' | 'on_their_feet' | 'day_book' | 'captain_taken' | 'cook_house' | 'no_batteries' | 'one_report' | 'morning_shot';
export interface Intel { title: string; text: string; /** Where or from whom, for the field notes. */ source: string; place?: LocationId | 'junction' | 'halt'; /** Worked out from other finds rather than found. */ deduced?: boolean }

/** Everything that can be known. Later missions can ask for any of these by name. */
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

  signal_log: { title: 'Two clicks, every nine minutes', text: 'Since last night something in Kuhasa Meadow has sent two clicks on Kestrel\'s frequency, nine minutes apart. The gap between the two is never quite the same.', source: 'Duty officer', place: 'roadhead' },
  five_packs: { title: 'Five went up', text: 'A label on the cairn in Lt Meher Bhandari\'s hand counts five packs. The briefing names four people.', source: 'Trail cairn', place: 'cairn' },
  survey_stone: { title: 'HW 3, 1979', text: 'A concrete stone beside the trail carries the letters HW, a number and a year. Somebody surveyed this meadow long ago, and it was not for grazing.', source: 'Survey stone', place: 'cairn' },
  three_ahead: { title: 'Three ahead of you', text: 'Three men in new boots passed the cairn during the night. All three are still up here.', source: 'Boot prints', place: 'cairn' },
  five_beds: { title: 'Five beds', text: 'Five bedrolls in the camp that was reported struck with four accounted for. One was rolled and tied. Four were left as people get out of them.', source: 'Relay camp', place: 'camp' },
  own_batteries: { title: 'Taken out by hand', text: 'Every radio battery was removed, dried and lined up on a board. Nobody does that with a weapon at their back.', source: 'Relay camp', place: 'camp' },
  aerial_down: { title: 'The aerial was laid down', text: 'The mast was lowered and the wire coiled left over right, the way signallers are taught. It was not torn down.', source: 'Relay camp', place: 'camp' },
  five_rations: { title: 'Rations for five', text: 'The crate was packed for five people and fourteen days. The fifth share has a name written on it: Thapa.', source: 'Ration crate', place: 'camp' },
  set_off: { title: 'Switched off at 21:40', text: 'The dial of the camp radio is turned to off and a time is pencilled on the case: 21:40, two hours after the last message Sector has.', source: 'Field radio', place: 'camp' },
  level_drum: { title: 'A line that climbs', text: 'A paper drum in the relay hut records a level, hour by hour. It has risen for seven months without once going down.', source: 'Gauge rack', place: 'gauge' },
  level_clicks: { title: 'The ghost is a gauge', text: 'The two clicks are the gauge itself. The mast sends its reading, and the time between the clicks is the height of the water.', source: 'Compared rack and signal', deduced: true },
  cut_log: { title: 'The page with the reason', text: 'The maintenance log says no radio may be switched on at certain hours. The page that says why was cut out with a blade.', source: 'Maintenance log', place: 'gauge' },
  old_cable: { title: 'Old cable, new clamps', text: 'The cable from the hut is as old as the survey stone. The clamps are from this summer. It runs down the ravine and north, under the hill.', source: 'Armoured cable', place: 'gauge' },
  one_way_mast: { title: 'It does not face us', text: 'The two aerials on the mast point north-east and south-west. Neither points at Himshikhar or at any station of ours.', source: 'Mast', place: 'gauge' },
  long_tape: { title: 'Twelve seconds more', text: 'The recording Sector sent you runs forty-one seconds. The one in the relay hut runs fifty-three. Somebody took the beginning off.', source: 'Tape recorder', place: 'gauge' },
  low_stream: { title: 'Knee-deep', text: 'The stream in the ravine stands at the first mark of its board. The old waterline is at the ninth.', source: 'Water gauge' },
  other_water: { title: 'Some other water', text: 'The drum shows a level that never stops rising, and the stream below the hut is nearly dry. Whatever is being measured is not here.', source: 'Compared gauge and stream', deduced: true },
  search_sheet: { title: 'Two men on a list', text: 'The men in the ravine are looking for a signaller with a head wound and a havildar with a bad arm. Both are to be brought in unhurt, and neither is to be let near a radio.', source: 'Search sheet', place: 'halt' },
  sheet_time: { title: 'Thirty minutes', text: 'Naik Thapa called Sector at 05:40. The order to search for him was typed at 06:10 the same morning.', source: 'Compared times', deduced: true },
  cement_up: { title: 'Full up, empty down', text: 'A lorry company has carried cement, pipe and lamp oil past Kuhasa every second night since spring. Nothing is ever signed for on the way back.', source: 'Waybills', place: 'cache' },
  survey_crate: { title: 'An army survey', text: 'A box of drill cores from 1979, numbered by the army\'s own engineers. The labels say HW, and a depth.', source: 'Old works shed', place: 'cache' },
  fifth_man: { title: 'The fifth man', text: 'Naik Karan Thapa, signaller, was lent to Kestrel on a separate chit. His name never reached the operation order.', source: 'Naik Karan Thapa', place: 'clinic' },
  received: { title: 'Received', text: 'Two days ago at 05:40 Naik Thapa told Sector that Kestrel was alive. He was answered with one word: received. You were told nobody had heard from them.', source: 'Naik Karan Thapa', place: 'clinic' },
  on_their_feet: { title: 'They came back through', text: 'Kestrel walked through their own camp again a night after the last message Sector has. The captain ordered the radios off himself.', source: 'Naik Karan Thapa', place: 'clinic' },
  day_book: { title: 'Another entry', text: 'Two nights ago a second man came to the health post for a dressing. He gave no name, and asked Pema Lhamo to take the battery out of her radio first.', source: 'Day book', place: 'clinic' },
  captain_taken: { title: 'Taken alive', text: 'Havildar Dar saw Captain Lepcha put into a lorry, unhurt, by men in our uniform. They called him sir.', source: 'Havildar Yusuf Dar', place: 'hide' },
  cook_house: { title: 'A face from the cook house', text: 'One of the drivers who took the captain has eaten at our own cook house. Havildar Dar would know him again.', source: 'Havildar Yusuf Dar', place: 'hide' },
  no_batteries: { title: 'Why the radios are off', text: 'Somebody is blasting inside the hill, by electric cap. A radio switched on too near could set one off. Kestrel did not go silent to hide from us.', source: 'Havildar Yusuf Dar', place: 'hide' },
  one_report: { title: 'One report, not passed on', text: 'Lt Col Sanyal admits that Sector took one message from Kuhasa two days ago. It was filed as unconfirmed. She does not know by whom, and does not like it.', source: 'Lt Col Sanyal, by radio' },
  morning_shot: { title: '06:40', text: 'A light on the northern headwall, a thud eleven seconds later, and the ground moved. The quiet times on every list are the times of the shots.', source: 'Lookout', place: 'hide' },
};
/** What looking at a thing tells the player. */
export const FOUND_AT: Record<string, IntelId[]> = {
  command_laptop: ['relay_log'], severed_cable: ['cable_cut'], binoculars: ['headwall'], op_log: ['garuda_log'], recon_pack: ['under_forest'], recon_fire: ['five_left'], village_hearth: ['hearth'], fallen_pole: ['pole_cut'], junction_ledger: ['calendar'], junction_box: ['spliced_line'], gate_register: ['staff_car'], relay_sign: ['half_sign'], generator_tag: ['filed_tag'],
};
