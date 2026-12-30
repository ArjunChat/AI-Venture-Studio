import type { LivingState } from '../../game/story/StoryDirector';

/** What follows from earlier decisions, as laid down in docs/campaign/branching-model.mjs. Plain questions about named facts; nothing here is saved. */
type Known = Pick<LivingState, 'has' | 'did' | 'decided'>;

/** Somebody has the true drawing, or the originals it lay among. */
export const knowsGallery = (s: Known) => s.has('gallery_two') || s.decided('water') === 'archive';
/** Something that cannot be filed away: a stamped original, or a witness Sanyal could meet herself after an honest briefing. */
export const onTheTable = (s: Known): 'originals' | 'witness' | null => (s.decided('water') === 'archive' ? 'originals' : s.decided('briefing') === 'open' && s.decided('dar') === 'clinic' ? 'witness' : null);
/** Where Lt Col Sanyal stands once the order has been answered. */
export const stance = (s: Known): 'ally' | 'bound' | 'against' => (s.decided('order') === 'refused' ? 'against' : s.decided('order') === 'in_writing' && onTheTable(s) ? 'ally' : 'bound');
