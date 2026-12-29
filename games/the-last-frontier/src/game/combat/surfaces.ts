import type { ColliderDef, MatName } from '../world/StructureBuilder';
import type { SurfaceKind } from './events';

const BY_MATERIAL: Partial<Record<MatName, SurfaceKind>> = {
  concrete: 'concrete', plaster: 'concrete', floor: 'concrete', limewash: 'concrete', whitewash: 'concrete', stone: 'stone', slate: 'stone', clay: 'stone',
  olive: 'metal', steel: 'metal', corrugated: 'metal', fieldgreen: 'metal', dark: 'metal', solar: 'metal', white: 'metal', planks: 'wood', bark: 'wood', painted_wood: 'wood', weatherboard: 'wood',
  sandbag: 'cloth', hesco: 'cloth', canvas: 'cloth', net: 'cloth', hay: 'cloth',
};
/** What a round hits when it strikes a piece of scenery. */
export const surfaceOf = (c: ColliderDef): SurfaceKind => (c.mat && BY_MATERIAL[c.mat]) || (c.tag === 'tree' ? 'wood' : c.tag === 'prop' ? 'metal' : c.tag === 'rock' ? 'stone' : 'concrete');
