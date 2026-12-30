import type { StoryRules } from '../../game/missions/MissionPackage';
import type { StoryDirector } from '../../game/story/StoryDirector';
import type { StoryEventId } from '../story/people';
import { OVERHEARD_04, REMARKS_04, SPEECH_04, TOPICS_04 } from '../dialogue/living04';
import { note } from '../dialogue/kit';
import { FOUND_AT } from '../story/intel';
import { since } from './mission03Story';

const TOWN = ['elder', 'tara', 'padma', 'karim', 'balbir'] as const, aimed = (s: StoryDirector) => { if (!s.did('aimed_at_villager')) s.happen('aimed_at_villager', [...TOWN]); };
/** Where the night ends for the people of Sonapani. */
export const REST = { home: { x: 13.4, z: 63.6 }, school: { x: -37, z: 3 }, ridge: { x: -112.4, z: -65 } } as const;

/** Everything about the story that is only true in Mission 04. */
export const STORY_04: StoryRules = {
  topics: TOPICS_04, remarks: REMARKS_04, overheard: OVERHEARD_04, speech: SPEECH_04, flags: {},
  hints: {
    m4_order: [{ when: (s) => s.decided('water') === 'archive', text: 'She is still in the kitchen. If you ask for it in writing, you have three stamped letters to put on the table.' }, { when: (s) => s.decided('briefing') === 'open' && s.decided('dar') === 'clinic', text: 'She is still in the kitchen. If you ask for it in writing, there is a witness whom she has met herself.' }],
    m4_depot: [{ when: (s) => s.decided('order') === 'in_writing', text: 'By midnight there will be nothing left to read. The man at the gate wants to see a paper, and you have one with a colonel\'s name on it. Or round behind the coal.' }, { when: (s) => s.has('their_carbon'), text: 'By midnight there will be nothing left to read. Copy four of your orders came to this yard. The man at the gate may not like to hear that. Or round behind the coal.' }],
    m4_mill: [{ when: (s) => s.decided('lepcha') === 'left', text: 'North of the town, beyond the cut. But there is still a man behind a bolt in the works yard, and the last lorry will not wait.' }, { when: (s) => s.has('apples') && !s.decided('lepcha'), text: 'North of the town, beyond the cut. Nobody has opened that cold store yet.' }],
    m4_road: [{ when: (s) => s.did('balbir_heard'), text: 'The lorry in the cut belongs to Balbir Singh\'s cousin. His mother has cooked. A voice carries from the bend. Or take the terrace path behind the sawmill.' }],
    m4_place: [{ when: (s) => s.decided('shelter') === 'home', text: 'They are at the bus stand, and the lorries are running. Somebody has to decide who goes with them.' }, { when: (s) => s.decided('shelter') === 'ridge', text: 'They are up on the threshing floors, above the town. Somebody has to decide who stays with them.' }, { when: (s) => s.decided('shelter') === 'school', text: 'They are in the school hall, by the stoves. Somebody has to decide who stays with them.' }],
  },
  carried: [
    { when: (s) => s.decided('order') === 'obeyed', text: 'You carried the order out. The people of Sonapani are at home tonight.' },
    { when: (s) => s.decided('order') === 'refused', text: 'You refused the order to a colonel\'s face, at fourteen fifty. She wrote down the time.' },
    { when: (s) => s.decided('order') === 'in_writing', text: 'You have the order in writing, with Lt Col Sanyal\'s name under it.' },
    { when: (s) => s.decided('shelter') === 'school', text: 'Forty-one people sleep in the old school, a hundred metres from the river.' }, { when: (s) => s.decided('shelter') === 'ridge', text: 'Forty-one people sleep on the threshing floors, high above the river, and they are cold.' },
    { when: (s) => s.decided('truth') === 'told', text: 'They know about the lake. They sleep in their shoes.' }, { when: (s) => s.decided('truth') === 'calmed', text: 'They think that it is a precaution, for a few days.' },
    { when: (s) => s.decided('guard') === 'nobody', text: 'Nobody has stayed with them.' }, { when: (s) => !!s.decided('guard') && s.decided('guard') !== 'nobody', text: 'One of you has stayed with them, and rings in every hour.' },
    { when: (s) => s.decided('lepcha') === 'freed', text: 'Captain Lepcha is out of the cold store, and you have his report.' }, { when: (s) => s.did('people_fetched') && s.decided('lepcha') === 'left', text: 'Captain Lepcha went up to the works on the last lorry, behind a bolt.' },
    { when: (s) => s.has('added_load'), text: 'There are two loads in the hill. Ishwar Pant knows about one.' }, { when: (s) => s.has('three_flashes'), text: 'Three flashes, and the chain on the works road goes down.' }, { when: (s) => s.has('road_cut'), text: 'The road to Devgarh is gone. No relief can come from below.' },
  ],
  found: FOUND_AT,
  marker: (s, id) => (id === 'm4_place' ? REST[(s.decided('shelter') as keyof typeof REST) ?? 'school'] : undefined),
  open: (s, id) => (id === 'm4_message' ? !s.did('aimed_at_elder') || s.did('made_peace') : undefined),
  notice(s, object, lines) {
    if (object === 'shop_ledger' && s.did('pant_heard')) return [...lines, note('"They have a cold store there, for apples," Pant said. "Please ask about the apples."')];
    if (object === 'sector_note' && s.has('dry_river')) return [...lines, note('Nobody has asked the old woman by the river wall. She could have told them what to look for.')];
    if (object === 'clinic_register' && s.has('cement_up')) return [...lines, note('Cement and pipe, going up past Kuhasa at night. This is what it does to the people who unload it.')];
    if (object === 'office_list' && s.has('no_spy')) return [...lines, note('You had worked that out at Pant\'s desk. It is something else to see it hanging there, with a drawing pin in each corner.')];
    return lines;
  },
  scripted: (s, npc) => { const at = s.mission.current?.id; return (npc === 'officer') || ((npc === 'squad' || npc === 'fourth') && s.gathering) || (npc === 'sanyal' && (!s.did('sanyal_tea') || at === 'm4_order')) || (npc === 'elder' && (!s.did('elder_met') || at === 'm4_tell' || at === 'm4_mill' || at === 'm4_place')) || npc === 'suri' || npc === 'lepcha'; },
  expects: (s, npc, distance) => { const at = s.mission.current?.id; return npc === 'sanyal' ? !s.decided('order') : npc === 'elder' ? at === 'm4_tell' || at === 'm4_people' || !!s.decided('truth') : npc === 'officer' ? s.gathering || at === 'm4_call' : ['tara', 'karim', 'balbir', 'granny', 'suri', 'padma', 'sentry'].includes(npc) && distance < 7; },
  happened(s, e) {
    const o = s.officer, known: Partial<Record<StoryEventId, Parameters<StoryDirector['happen']>[1]>> = {
      order_obeyed: ['sanyal', 'elder', 'padma', 'suri', 'sentry', o], order_refused: ['sanyal', 'elder', 'padma', o], order_written: ['sanyal', 'elder', o], sanyal_faced: ['sanyal', 'nandita'], sanyal_spared: ['sanyal', 'nandita'], people_told: ['elder', 'padma', 'tara', o], people_calmed: ['elder', 'padma', 'tara', o],
      coffins_dhanraj: ['elder', 'vikram'], coat_told: ['tara', 'elder'], balbir_heard: ['balbir'], suri_met: ['suri'], list_found: [o], book_read: [o], lepcha_freed: ['lepcha', 'sanyal', 'karim', 'suri', 'sentry', o], lepcha_left: ['lepcha'], people_fetched: ['elder'], guard_named: ['elder', 'sentry'], left_alone: ['elder'], pier_read: [o],
    };
    const who = known[e]; if (who) s.happen(e, who);
    if (e === 'coat_told') s.mission.finishOptional('m4_message'); if (e === 'balbir_heard') s.mission.finishOptional('m4_drivers'); if (e === 'lepcha_freed') { s.mission.finishOptional('m4_lepcha'); s.world.status.set('lepcha', 'sheltering'); }
    if (e === 'book_read' && s.mission.optionalState('depot') === 'open') s.sendAway('depot'); // the book was the last thing they had been waiting for: ten o'clock, engines on
    if (e === 'people_fetched' && s.decided('lepcha') !== 'freed') { if (!s.decided('lepcha')) s.world.decisions.set('lepcha', 'left'); if (!s.did('lepcha_left')) s.happen('lepcha_left', ['lepcha', 'rohan', 'nandita', 'aditya', 'vikram']); }
  },
  gunfire(s) { s.happen('gunfire', [...TOWN, 'sentry', 'sanyal', s.officer]); },
  unarmed: { elder: aimed, tara: aimed, padma: aimed, karim: aimed, balbir: aimed, granny: aimed, blankets: aimed, cart: aimed, teaman: aimed, mender: aimed, peeler: aimed, lad: aimed },
  tick(s) {
    const m = s.mission, at = m.current?.id, o = s.decided('river_road');
    if (s.did('lepcha_freed')) m.finishOptional('m4_lepcha'); if (s.did('balbir_heard')) m.finishOptional('m4_drivers'); if (s.did('coat_told')) m.finishOptional('m4_message');
    if (at === 'm4_road' && !s.contact) {
      if (!o && s.here === 'terraces') m.finishOptional('river_road'); // once round the spur, whether anybody saw it or not
      if (o && !s.speaking && since(s, 'settled') > 4 && !s.did('road_settled')) { s.happen('road_settled', ['elder', s.officer]); s.dismiss('river_road'); }
    }
    if (at === 'm4_river' && s.did('pier_read') && since(s, 'river') > 5 && !s.did('road_gone')) s.happen('road_gone', ['sentry', 'sanyal', s.officer]);
  },
};
