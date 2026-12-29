import type { LivingState } from '../../game/story/StoryDirector';

/** Talk between two people who happen to stand together. Heard when the player is close enough; each once. */
export interface Exchange { id: string; between: [string, string]; when?(s: LivingState & { finished: boolean }): boolean; lines: [who: 0 | 1, text: string][] }
export const OVERHEARD: Exchange[] = [
  { id: 'football', between: ['sentry', 'signaller'], lines: [[0, 'Any scores?'], [1, 'There is no relay. There are no scores. There is no football, as far as anybody knows.'], [0, 'So we may be winning.'], [1, 'Technically.']] },
  { id: 'click', between: ['sentry', 'signaller'], when: (s) => s.has('borrowed_radio'), lines: [[1, 'I told somebody about the nine seconds.'], [0, 'And did the sky fall?'], [1, 'Not yet. I keep looking at the door.']] },
  { id: 'shots', between: ['sentry', 'signaller'], when: (s) => s.did('gunfire'), lines: [[0, 'You can come out from under that desk now.'], [1, 'I like it there. It has good reception.']] },
  { id: 'back', between: ['sentry', 'signaller'], when: (s) => s.finished, lines: [[1, 'It answered. I said good evening and the relay answered.'], [0, 'What did it say?'], [1, 'Static. Beautiful static.']] },
  { id: 'log', between: ['officer', 'signaller'], lines: [[0, 'Read me 02:10 again.'], [1, 'There is no 02:10. That is what I keep saying. There is 02:09, and then there is 02:11.']] },
  { id: 'calendar', between: ['officer', 'signaller'], when: (s) => s.decided('report') === 'shared' && s.has('calendar'), lines: [[0, 'From now on the convoy times are written on paper, by me, and I eat the paper.'], [1, 'Is that a joke?'], [0, 'I have not decided.']] },
  { id: 'rack', between: ['squad', 'fourth'], lines: [[0, 'You have checked that magazine four times.'], [1, 'Five.'], [0, 'Then it is full.']] },
];
