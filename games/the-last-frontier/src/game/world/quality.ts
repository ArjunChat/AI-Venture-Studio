import type { SettingsQuality } from '../../store/settingsStore';

/** Everything that differs between quality presets lives here, so a tier can be tuned without touching the renderers. */
export interface QualityProfile {
  /** Upper bound on device pixel ratio, multiplied by the player's render-scale setting. */
  pixelRatio: number; renderScale: number;
  /** MSAA samples of the HDR target. 0 = draw straight to the screen without post-processing. */
  msaa: number; ao: 0 | 1 | 2; shaderPrecisionClouds: number; anisotropy: number;
  shadowMap: number; shadowExtent: number;
  terrainTexture: number; terrainSimple: boolean;
  /** Trees switch to baked impostors beyond `treeNear` metres. */
  treeNear: number; outerTrees: number; bushes: number; bushRange: number; grass: number; grassRange: number;
  /** Static objects disappear beyond this many times their own radius. */
  objectRange: number;
  particles: number; characterDetail: 'low' | 'full'; characterLod: number;
}
export const QUALITY: Record<SettingsQuality, QualityProfile> = {
  low: { pixelRatio: 1, renderScale: 0.8, msaa: 0, ao: 0, shaderPrecisionClouds: 3, anisotropy: 1, shadowMap: 1024, shadowExtent: 30, terrainTexture: 512, terrainSimple: true, treeNear: 26, outerTrees: 2400, bushes: 350, bushRange: 60, grass: 9000, grassRange: 32, objectRange: 75, particles: 0.25, characterDetail: 'low', characterLod: 1.6 },
  medium: { pixelRatio: 1.25, renderScale: 1, msaa: 2, ao: 0, shaderPrecisionClouds: 4, anisotropy: 4, shadowMap: 2048, shadowExtent: 42, terrainTexture: 1024, terrainSimple: false, treeNear: 45, outerTrees: 4600, bushes: 900, bushRange: 90, grass: 34000, grassRange: 45, objectRange: 120, particles: 0.7, characterDetail: 'full', characterLod: 1.15 },
  high: { pixelRatio: 1.75, renderScale: 1, msaa: 4, ao: 1, shaderPrecisionClouds: 5, anisotropy: 8, shadowMap: 3072, shadowExtent: 50, terrainTexture: 1024, terrainSimple: false, treeNear: 65, outerTrees: 6500, bushes: 1500, bushRange: 120, grass: 70000, grassRange: 58, objectRange: 170, particles: 1, characterDetail: 'full', characterLod: 1 },
  ultra: { pixelRatio: 2, renderScale: 1, msaa: 4, ao: 2, shaderPrecisionClouds: 6, anisotropy: 16, shadowMap: 4096, shadowExtent: 60, terrainTexture: 1024, terrainSimple: false, treeNear: 95, outerTrees: 9000, bushes: 2200, bushRange: 160, grass: 120000, grassRange: 78, objectRange: 260, particles: 1.4, characterDetail: 'full', characterLod: 0.7 },
};
