import type { Rect } from './Level';
import type { MatName, Opening, StructureBuilder } from './StructureBuilder';
import type { TerrainData } from './terrainData';

const PI = Math.PI, loose = { solid: false } as const;
type Side = 'n' | 's' | 'e' | 'w';
/** An opening in one side of a chamber, placed by its world coordinate along that side. */
export interface Gap { side: Side; at: number; w: number; h?: number; y?: number; leaf?: Opening['leaf'] }
export interface Chamber extends Rect {
  id: string; /** Clear height, measured from the lowest floor. */ h: number; gaps?: Gap[]; wall?: MatName; dado?: MatName | null; floor?: MatName; roof?: MatName;
  /** The floor follows the ground instead of lying flat. */ ramp?: boolean; /** Sides that have no wall of their own. */ open?: Side[];
  /** Bare rock instead of dressed walls. */ rough?: boolean; /** A bare wall something hangs on: no loose lumps come through it there. */ hung?: 'n' | 's';
}

const THICK = 0.15;
/** One room or passage inside the hill: floor, walls with openings, and a roof, all of it solid. */
export function chamber(b: StructureBuilder, t: TerrainData, c: Chamber) {
  const cx = (c.x0 + c.x1) / 2, cz = (c.z0 + c.z1) / 2, W = c.x1 - c.x0, D = c.z1 - c.z0, ends = [t.heightAt(cx, c.z0 + 0.1), t.heightAt(cx, c.z1 - 0.1), t.heightAt(cx, cz)], base = Math.min(...ends), wall = c.wall ?? 'limewash', dado = c.dado === undefined ? 'fieldgreen' : c.dado;
  const T = c.rough ? 0.3 : THICK;
  b.group(`uc_${c.id}`, 0, base, 0, 0, () => {
    const side = (s: Side) => {
      if (c.open?.includes(s)) return; const along = s === 'n' || s === 's', len = (along ? W : D) + T * 2, mid = along ? cx : cz, [px, pz, yaw] = s === 'n' ? [cx, c.z0 - T / 2, 0] : s === 's' ? [cx, c.z1 + T / 2, 0] : s === 'e' ? [c.x1 + T / 2, cz, PI / 2] : [c.x0 - T / 2, cz, PI / 2];
      const gaps = (c.gaps ?? []).filter((g) => g.side === s).map((g): Opening => ({ x: along ? g.at - mid : mid - g.at, w: g.w, y: g.y, h: g.h ?? 2.2, kind: g.leaf ? 'door' : 'open', leaf: g.leaf }));
      b.at(px, 0, pz, yaw, () => {
        b.wall(wall, len, c.h, T, gaps, 'steel');
        if (dado) { // the painted lower half, and the line above it
          const inner = s === 'n' || s === 'w' ? T / 2 + 0.006 : -T / 2 - 0.006; let at = -len / 2 + T; const stop = len / 2 - T, strip = (a: number, z: number) => { if (z - a > 0.05) { b.box(dado, [z - a, 1.15, 0.01], [(a + z) / 2, 0.02, inner], loose); b.box('dark', [z - a, 0.03, 0.014], [(a + z) / 2, 1.17, inner], loose); } };
          for (const g of [...gaps].sort((p, q) => p.x - q.x)) { strip(at, g.x - g.w / 2); at = g.x + g.w / 2; } strip(at, stop);
        }
      });
    };
    (['n', 's', 'e', 'w'] as const).forEach(side);
    const nx = Math.max(1, Math.round(W / 2)), nz = c.ramp ? Math.round(D / 0.8) : 1; if (c.ramp) b.at(cx, 0, cz, 0, () => b.sheet(c.floor ?? 'floor', W + 0.02, D + 0.02, (u, v) => t.heightAt(cx + (u - 0.5) * W * 0.9, c.z0 + v * D) - base + 0.025, nx, nz)); else b.box(c.floor ?? 'floor', [W + 0.02, 0.05, D + 0.02], [cx, -0.025, cz], loose);
    b.box(c.roof ?? 'concrete', [W + T * 2, 0.3, D + T * 2], [cx, c.h, cz]);
    if (c.rough) for (let i = 0, n = Math.round((W + D) * 1.1); i < n; i++) { // the rock comes through where nobody dressed it
      if (c.hung && W > D && (c.hung === 's') === i % 2 > 0) continue; const s = i % 2 ? 1 : -1, k = ((i * 0.618) % 1) - 0.5, up = ((i * 0.37) % 1) * c.h * 0.9, r = 0.24 + ((i * 0.77) % 1) * 0.34, along = W > D, x = along ? cx + k * W : s > 0 ? c.x1 + 0.12 : c.x0 - 0.12, z = along ? (s > 0 ? c.z1 + 0.12 : c.z0 - 0.12) : cz + k * D; if (c.gaps?.some((g) => (g.side === 'n' || g.side === 's' ? Math.abs(x - g.at) < g.w / 2 + r && along : Math.abs(z - g.at) < g.w / 2 + r && !along))) continue; b.cyl(c.wall ?? 'rock', r * 0.6, r, 0.5 + r, [x, up, z], 5, { r: [k * 3, i, k * 2] });
    }
  });
  return base;
}
/** A caged lamp on the wall or under the roof. The light itself is in the level's list. */
export function cagedLamp(b: StructureBuilder, x: number, y: number, z: number, name: string, mat: MatName = 'lamp') {
  b.group(name, x, y, z, 0, () => { b.cyl('steel', 0.1, 0.12, 0.05, [0, 0.12, 0], 10); b.cyl(mat, 0.055, 0.07, 0.13, [0, -0.02, 0], 10); for (let i = 0; i < 4; i++) { const a = (i * PI) / 2; b.bar('dark', [Math.cos(a) * 0.09, 0.13, Math.sin(a) * 0.09], [Math.cos(a) * 0.06, -0.06, Math.sin(a) * 0.06], 0.006, 3); } });
}
/** Pipes and cables along a passage that runs north to south. */
export function services(b: StructureBuilder, t: TerrainData, x: number, z0: number, z1: number, h: number, name: string) {
  const n = Math.max(1, Math.round((z1 - z0) / 5)), top = (z: number) => t.heightAt(x, z) + h;
  b.group(name, 0, t.heightAt(x, z0), 0, 0, () => { const g = t.heightAt(x, z0); for (let i = 0; i < n; i++) { const a = z0 + ((z1 - z0) * i) / n, c = z0 + ((z1 - z0) * (i + 1)) / n; b.bar('steel', [x, top(a) - g, a], [x, top(c) - g, c], 0.055, 8); b.bar('clay', [x, top(a) - g - 0.16, a], [x, top(c) - g - 0.16, c], 0.035, 7); b.bar('dark', [x, top(a) - g - 0.27, a], [x, top(c) - g - 0.27, c], 0.018, 5); b.box('steel', [0.14, 0.4, 0.05], [x, top(a) - g - 0.32, a + 0.2], loose); } });
}
