import type { LivingState } from '../../game/story/StoryDirector';

/** What follows from earlier decisions, as laid down in docs/campaign/branching-model.mjs. Plain questions about named facts; nothing here is saved. */
type Known = Pick<LivingState, 'has' | 'did' | 'decided'>;

/** Somebody has the true drawing, or the originals it lay among. */
export const knowsGallery = (s: Known) => s.has('gallery_two') || s.decided('water') === 'archive';
/** Something that cannot be filed away: a stamped original, or a witness Sanyal could meet herself after an honest briefing. */
export const onTheTable = (s: Known): 'originals' | 'witness' | null => (s.decided('water') === 'archive' ? 'originals' : s.decided('briefing') === 'open' && s.decided('dar') === 'clinic' ? 'witness' : null);
/** Where Lt Col Sanyal stands once the order has been answered. */
export const stance = (s: Known): 'ally' | 'bound' | 'against' => (s.decided('order') === 'refused' ? 'against' : s.decided('order') === 'in_writing' && onTheTable(s) ? 'ally' : 'bound');
/** Whether Dhanraj Negi would open his door, and with it whether Sarita would walk in front of the player. */
export const elderOpen = (s: Known) => !s.did('aimed_at_villager') && (s.did('word_kept') || s.did('made_peace') || (!!s.decided('elder') && s.decided('elder') !== 'pressed' && !s.did('aimed_at_elder')));
/** Ishwar Pant is on the mountain: nobody has arrested him, or Sanyal has sent him back up. */
export const pantThere = (s: Known) => s.decided('pant') !== 'arrested' || stance(s) === 'ally';
/** The ways up to the works that earlier missions have left open. The road is always there. */
export const galleryOpen = (s: Known) => s.decided('water') === 'door', stairOpen = (s: Known) => elderOpen(s) && s.decided('pant') !== 'arrested';
/** Stanzin still has his set, and the junction was looked at: the old line carries. */
export const lineOpen = (s: Known) => s.decided('stanzin') === 'vouched' && s.decided('junction') !== 'passed';
/** The drawing can only be shown to somebody who is there. */
export const canShow = (s: Known) => knowsGallery(s) && pantThere(s);

// --- the last hour -------------------------------------------------------------------------------------------------------
export type Finale = 'release' | 'hold' | 'close' | 'leave';
/** Door Four is shut, and nothing has sprung it. Otherwise somebody has to wind it shut again. */
export const holds = (s: Known) => s.decided('water') === 'door' && s.decided('warning') !== 'opened';
/** How Door Four is found: shut, jumped out of its frame, or as open as it was left. */
export const doorState = (s: Known): 'shut' | 'sprung' | 'open' => (holds(s) ? 'shut' : s.decided('water') === 'door' ? 'sprung' : 'open');
/** What can still be done, after everything that has been decided before. There are always two ways at least. */
export const finales = (s: Known): Finale[] => [...(pantThere(s) ? ['release' as const] : []), holds(s) ? 'hold' : 'close', 'leave'];
/** Whether the lake comes down all at once: because everybody left it to itself, or because it was let out over a gallery. */
export const floods = (s: Known, f: Finale) => f === 'leave' || (f === 'release' && s.decided('drawing') !== 'shown');
/** How whoever winds the door shut comes out again. */
export const wayOut = (s: Known): 'cleared' | 'known' | 'unknown' => (s.has('shaft') ? 'cleared' : s.has('shaft_late') || pantThere(s) ? 'known' : 'unknown');
/** What the water finds of the people of Sonapani. */
export const civilians = (s: Known, flood: boolean): 'safe' | 'moved' | 'late' | 'lost' => {
  if (!flood || s.decided('shelter') === 'ridge') return 'safe'; const warned = !!s.decided('warning') && s.decided('warning') !== 'silent', told = s.decided('truth') === 'told', beside = !!s.decided('guard') && s.decided('guard') !== 'nobody';
  return warned && told ? 'moved' : warned || told || beside ? 'late' : 'lost';
};
/** The account that survives needs something written, and somebody who will say it aloud. */
export const record = (s: Known): 'public' | 'disputed' | 'sealed' => { const written = s.decided('water') === 'archive' || s.decided('works') === 'certificate', voice = s.decided('dar') === 'sheltered' || s.decided('lepcha') === 'freed' || stance(s) === 'ally'; return written && voice ? 'public' : written || voice ? 'disputed' : 'sealed'; };
export interface Outcome { ending: 'A' | 'B' | 'C'; flood: boolean; people: ReturnType<typeof civilians>; /** What became of whoever wound the door. */ door: 'walked' | 'hurt' | 'lost' | null; known: ReturnType<typeof record> }
/** Everything that follows from the last decision, or null before it has been made. */
export function outcomeOf(s: Known): Outcome | null {
  const f = s.decided('finale') as Finale | undefined; if (!f) return null; const flood = floods(s, f);
  return { ending: f === 'release' && !flood ? 'A' : f === 'hold' ? 'B' : 'C', flood, people: civilians(s, flood), door: f === 'close' ? ({ cleared: 'walked', known: 'hurt', unknown: 'lost' } as const)[wayOut(s)] : null, known: record(s) };
}
