import { describe, expect, it } from 'vitest';
import { CAMPAIGN } from '../../src/data/campaign/missions';
import { Level } from '../../src/game/world/Level';
import { pack, pixels } from '../../src/game/world/signboards';

describe('signs on shared sheets', () => {
  it.each(CAMPAIGN.map((m) => [m.def.title, m] as const))('%s: every sign has a place of its own, and is as sharp as it can be seen', (_, m) => {
    const signs = new Level(m.level).layout.builder.signs, sizes = signs.map((s) => pixels(s)), { cells, heights } = pack(sizes);
    expect(cells.filter(Boolean)).toHaveLength(signs.length);
    cells.forEach((a, i) => {
      expect(a.x).toBeGreaterThanOrEqual(8); expect(a.x + a.w + 8).toBeLessThanOrEqual(2048); expect(a.y + a.h + 8).toBeLessThanOrEqual(heights[a.sheet]); expect(heights[a.sheet]).toBeLessThanOrEqual(2048);
      for (const b of cells.slice(i + 1)) expect(a.sheet !== b.sheet || a.x + a.w + 16 <= b.x || b.x + b.w + 16 <= a.x || a.y + a.h + 16 <= b.y || b.y + b.h + 16 <= a.y, `sign ${i} overlaps another`).toBe(true);
      const { w, h } = signs[i]; expect(a.h / a.w, signs[i].text[0]).toBeCloseTo(h / w, 1); expect(a.w >= 1008 || a.w / w > 1400 || a.h > 1900, `${signs[i].text[0]}: ${a.w} px for ${w} m`).toBe(true);
    });
  });
});
