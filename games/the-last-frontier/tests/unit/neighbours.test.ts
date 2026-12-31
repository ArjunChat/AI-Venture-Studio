import { expect, it } from 'vitest';
import { CAMPAIGN } from '../../src/data/campaign/missions';
import { Level } from '../../src/game/world/Level';
import { neighbours } from '../../src/game/world/neighbours';

const corners = (l: { geometry: { index: { count: number } | null } }[]) => l.reduce((n, p) => n + p.geometry.index!.count, 0);

it.each(CAMPAIGN.map((m) => [m.def.title, m] as const))('%s: joining small neighbours loses nothing, and leaves alone what the story takes away', (_, m) => {
  const parts = new Level(m.level).layout.builder.geometries(), clear = (mat: string) => mat === 'glass', out = neighbours(parts, clear);
  expect(corners(out)).toBe(corners(parts)); expect(out.length).toBeLessThan(parts.length);
  for (const p of parts) if (p.cluster.includes('@') || clear(p.mat)) expect(out, p.cluster).toContain(p);
});
