import type { CharacterId } from '../../game/characters/CharacterData';
import type { WeaponId } from './weapons';

export type OrderId = 'follow' | 'hold' | 'regroup' | 'move' | 'cover' | 'interact';
export const ORDERS: { id: OrderId; label: string; hint: string }[] = [
  { id: 'follow', label: 'Follow me', hint: 'Walk with you' }, { id: 'hold', label: 'Hold position', hint: 'Stay and watch' }, { id: 'regroup', label: 'Regroup', hint: 'Return to you now' },
  { id: 'move', label: 'Move there', hint: 'Go where you are looking' }, { id: 'cover', label: 'Take cover', hint: 'Find something solid' }, { id: 'interact', label: 'Handle that', hint: 'Deal with the marked objective' },
];
/** What a person adds to the task force. These are game roles, invented for this story. */
export type Trait = 'coordinate' | 'observe' | 'support' | 'guide';
export interface SquadRole {
  trait: Trait; summary: string; weapon: WeaponId;
  /** Place beside the leader: metres to the right and behind. */ slot: [number, number];
  /** 1 is average; lower shoots straighter. */ aim: number; /** Seconds between bursts. */ rest: number; /** Seconds to act on an order. */ answer: number;
  lines: Record<OrderId | 'cannot' | 'contact' | 'clear' | 'hurt' | 'up' | 'arrived' | 'trait' | 'help' | 'cover_own', string[]>;
  /** How this person words a sighting. {n} people, {d} metres, {w} direction. */ report: string;
}
export const SQUAD: Record<CharacterId, SquadRole> = {
  aditya: {
    trait: 'coordinate', summary: 'Command and coordination. The squad acts on orders sooner.', weapon: 'rifle', slot: [-2.8, 1.6], aim: 1, rest: 1.7, answer: 0.25,
    lines: { follow: ['With you. Keep the spacing.', 'Moving on you.'], hold: ['Holding. I have this side.', 'We stay here. Understood.'], regroup: ['Everyone in. Now.', 'Coming to you.'], move: ['I see it. Moving.', 'Taking that spot.'], cover: ['Get behind something that will stop a round.', 'In cover.'], interact: ['Leave it with me.', 'I will deal with it.'], cannot: ['No way through there. Pick another.'], contact: ['They have seen us. Work together, one side at a time.'], clear: ['Quiet again. Count heads.'], hurt: ['I am down. Keep them moving.'], up: ['I can walk. Thank you.'], arrived: ['In position.'], trait: ['Orders are clear. Say the word.'], help: ['I have him. Cover us.', 'Stay with me. Look at me.'], cover_own: ['Find something solid, everyone.'] }, report: '{n} to the {w}, {d} metres. They have not seen us. Your decision.',
  },
  nandita: {
    trait: 'observe', summary: 'Intelligence and observation. People she can see stay marked on the compass.', weapon: 'rifle', slot: [2.6, 2.6], aim: 1.15, rest: 2.1, answer: 0.6,
    lines: { follow: ['Right behind you. Listening.', 'Following.'], hold: ['I will watch from here.', 'Holding. Go ahead, I am counting them.'], regroup: ['On my way back.', 'Returning.'], move: ['Better view from there. Going.', 'Moving.'], cover: ['Down.', 'In cover. Still watching.'], interact: ['Let me read it before anyone touches it.', 'Mine.'], cannot: ['That is not a route. It only looks like one.'], contact: ['We are in their report now.'], clear: ['No more traffic. They have stopped talking.'], hurt: ['I am hit. It is not elegant.'], up: ['Up. Where were we.'], arrived: ['Here. Good angle.'], trait: ['Marking the ones I can see.'], help: ['Hold still. I have read how this is done.', 'Pressure here. Keep it there.'], cover_own: ['I would like a wall, please.'] }, report: '{n}, {w}, about {d} metres. Regular pattern. Give me a minute with them.',
  },
  rohan: {
    trait: 'support', summary: 'Infantry support. Carries spare ammunition and covers the others.', weapon: 'rifle', slot: [2.8, 1.3], aim: 1.05, rest: 1.15, answer: 0.5,
    lines: { follow: ['On your right, sir. Always.', 'With you.'], hold: ['Holding. Nobody gets past me.', 'Staying put.'], regroup: ['Coming!', 'Back to you.'], move: ['Going now.', 'I have it.'], cover: ['In cover!', 'Down, down.'], interact: ['I will do it.', 'On it.'], cannot: ['I cannot get there. Sorry.'], contact: ['Contact! I am covering you.'], clear: ['Is that all of them? I think that is all of them.'], hurt: ['I am hit. I am all right. I am not all right.'], up: ['I can fight. I can.'], arrived: ['There. What next?'], trait: ['You are running low. Take mine.'], help: ['I am here. I am here. Do not move.', 'Got you. Up we go.'], cover_own: ['Getting behind something!'] }, report: 'I see {n}. {w}, {d} metres. Do we wait?',
  },
  vikram: {
    trait: 'guide', summary: 'Experience. Warns when somebody out there grows suspicious.', weapon: 'marksman', slot: [-2.6, 2.2], aim: 0.75, rest: 2.6, answer: 0.6,
    lines: { follow: ['Walk where I can see your feet.', 'Behind you.'], hold: ['I will be a rock.', 'Holding.'], regroup: ['Back together. Good.', 'Coming.'], move: ['That ground will do.', 'Going. Slowly.'], cover: ['Behind stone, not behind bushes.', 'In cover.'], interact: ['Give me a moment with it.', 'I will see to it.'], cannot: ['Not even goats go there.'], contact: ['They have us. Get low, then think.'], clear: ['It is over. Breathe before you walk.'], hurt: ['Old bones. Give me a minute.'], up: ['Still here. Do not tell the mountain.'], arrived: ['I am there.'], trait: ['Stop. One of them has heard something.', 'Be still. Let him decide it was the wind.'], help: ['Quiet now. I have done this before.', 'Lean on me. Slowly.'], cover_own: ['Behind the stone. Like I said.'] }, report: '{n}. {w}, {d} paces, near enough. Let them walk a round first.',
  },
};
