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
