import { SILENT_VALLEY } from '../../data/levels/silentValley';
import type { Pad, Vec2 } from '../../data/world/layout';
import { clamp, lerp, noise2, smoothstep } from '../../utils/math';
import { inside, levelOf, type LevelDef, type Rect } from './Level';

export function sampleSpline(points: Vec2[], step = 1.5): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const c = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (3 * b - a - 3 * d + e) * t3);
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export interface RoadPath { id: string; width: number; pts: Vec2[]; heights: number[]; foot?: boolean }

export interface TerrainData {
  n: number; cell: number; /** Half the side length of the playable square, and how far a person may walk from the middle. */ half: number; limit: number;
  heights: Float32Array;
  /** Per node surface weights: road, packed dirt, forest floor. */
  road: Float32Array; dirt: Float32Array; forest: Float32Array;
  roads: RoadPath[];
  heightAt(x: number, z: number): number;
  /** What lies open to the sky: the ground, or the hillside over rooms cut into it. */ surface(x: number, z: number): number; readonly cover: readonly Rect[]; readonly lips: NonNullable<LevelDef['lips']>;
  /** The untouched landscape, valid far beyond the playable square. */ natural(x: number, z: number): number;
  normalAt(x: number, z: number): [number, number, number];
  roadDistance(x: number, z: number): number;
  forestDensity(x: number, z: number): number;
  padWeight(x: number, z: number): number;
}

const padWeightOf = (p: Pad, x: number, z: number) => {
  const dx = Math.max(0, Math.abs(x - p.x) - p.hx), dz = Math.max(0, Math.abs(z - p.z) - p.hz);
  return 1 - smoothstep(0, p.falloff, Math.hypot(dx, dz));
};

/** Pure and deterministic. Rendering, physics, map and tests all sample the same grid. */
export function buildTerrain({ world, pads, roads: tracks, forests, natural, gravel, cover = [], lips = [] }: LevelDef): TerrainData {
  const cell = world.cell, half = world.size / 2, N = world.size / cell + 1;
  const forestDensity = (x: number, z: number) => {
    let d = 0;
    for (const f of forests) {
      const r = Math.hypot((x - f.x) / f.rx, (z - f.z) / f.rz) + noise2(x * 0.045, z * 0.045) * 0.22;
      d = Math.max(d, f.density * (1 - smoothstep(0.62, 1.05, r)));
    }
    return d;
  };
  const padY = pads.map((p) => natural(p.x, p.z) + p.lift);
  const padded = (x: number, z: number) => {
    let h = natural(x, z);
    pads.forEach((p, i) => { h = lerp(h, padY[i], padWeightOf(p, x, z) * p.blend); });
    return h;
  };
  const corePad = (x: number, z: number) => pads.reduce((m, p) => Math.max(m, p.blend >= 1 && padWeightOf(p, x, z) >= 0.999 ? 1 : 0), 0);

  const nearest = (path: RoadPath, x: number, z: number) => {
    let bd = Infinity, bh = 0;
    for (let i = 0; i < path.pts.length - 1; i++) {
      const [ax, az] = path.pts[i], [bx, bz] = path.pts[i + 1];
      const vx = bx - ax, vz = bz - az;
      const t = clamp(((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz), 0, 1);
      const d = (ax + vx * t - x) ** 2 + (az + vz * t - z) ** 2;
      if (d < bd) { bd = d; bh = lerp(path.heights[i], path.heights[i + 1], t); }
    }
    return [Math.sqrt(bd), bh] as const;
  };

  const roads: RoadPath[] = [];
  for (const r of tracks) {
    const pts = sampleSpline(r.points);
    let heights = pts.map(([x, z]) => padded(x, z));
    const from = roads.find((p) => nearest(p, ...pts[0])[0] < 6); if (from) heights[0] = nearest(from, ...pts[0])[1]; // trails branch off an earlier road at its level
    // Relax the profile between levelled pads so every road stays walkable; points on pads are pinned.
    const pinned = pts.map(([x, z]) => corePad(x, z) === 1);
    for (let it = 0; it < 2600; it++) {
      heights = heights.map((h, i) => (pinned[i] || i === 0 || i === heights.length - 1 ? h : (heights[i - 1] + heights[i + 1] + h) / 3));
    }
    roads.push({ id: r.id, width: r.width, pts, heights, foot: r.foot });
  }

  const heights = new Float32Array(N * N), road = new Float32Array(N * N), dirt = new Float32Array(N * N), forest = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * cell - half, z = j * cell - half, k = j * N + i;
    let h = padded(x, z);
    const core = corePad(x, z);
    for (const p of roads) {
      const [d, rh] = nearest(p, x, z);
      const shoulder = p.width + (p.id === 'main' ? 7 : 4);
      h = lerp(h, rh, (1 - smoothstep(p.width * 0.9, shoulder, d)) * (1 - core));
      if (p.foot) dirt[k] = Math.max(dirt[k], (1 - smoothstep(p.width * 0.5, p.width + 1.1, d)) * 0.8); else road[k] = Math.max(road[k], (1 - smoothstep(p.width * 0.75, p.width + 1.6, d)) * (p.id === 'main' ? 1 : 0.75));
    }
    heights[k] = h; if (gravel) road[k] = Math.max(road[k], gravel(x, z));
    for (const p of pads) dirt[k] = Math.max(dirt[k], padWeightOf(p, x, z) * (p.dirt ?? 1));
    forest[k] = forestDensity(x, z);
  }

  const heightAt = (x: number, z: number) => {
    const fx = clamp((x + half) / cell, 0, N - 1.0001), fz = clamp((z + half) / cell, 0, N - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    const a = heights[k], b = heights[k + 1], c = heights[k + N], d = heights[k + N + 1];
    // Same triangle split as the render mesh and collider (diagonal b-c).
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
  return {
    n: N, cell, half, limit: world.limit, natural, heights, road, dirt, forest, roads, heightAt, forestDensity, cover, lips, surface: (x, z) => (cover.some((r) => inside(r, x, z)) ? natural(x, z) : heightAt(x, z)),
    normalAt(x, z) {
      const e = 1.2, dx = heightAt(x + e, z) - heightAt(x - e, z), dz = heightAt(x, z + e) - heightAt(x, z - e);
      const l = Math.hypot(dx, 2 * e, dz);
      return [-dx / l, (2 * e) / l, -dz / l];
    },
    roadDistance(x, z) {
      let m = Infinity;
      for (const p of roads) for (const [px, pz] of p.pts) m = Math.min(m, (px - x) ** 2 + (pz - z) ** 2);
      return Math.sqrt(m);
    },
    padWeight: (x, z) => pads.reduce((m, p) => Math.max(m, padWeightOf(p, x, z)), 0),
  };
}

/** The ground of a level, or of the Silent Valley. */
export const getTerrain = (level: LevelDef = SILENT_VALLEY) => levelOf(level).terrain;

/** The hillside over rooms cut into it. Its rim dips under the open ground around it, so the seam does not show. */
export function coverMesh(t: TerrainData) {
  // laid on the corners of the ground's own grid, so that both meet without a seam where the pit ends
  const pos: number[] = [], idx: number[] = [], wood: number[] = [], c = t.cell, snap = (v: number, r: (n: number) => number) => r((v + t.half) / c) * c - t.half;
  for (const r of t.cover) {
    const x0 = snap(r.x0, Math.floor), z0 = snap(r.z0, Math.floor), nx = Math.round((snap(r.x1, Math.ceil) - x0) / c), nz = Math.round((snap(r.z1, Math.round) - z0) / c), base = pos.length / 3;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const x = x0 + i * c, z = z0 + j * c; pos.push(x, t.natural(x, z) + (t.lips.find((l) => l.z === z && x >= l.x0 && x <= l.x1)?.h ?? 0), z); wood.push(0, 0, t.forestDensity(x, z)); }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i, b = a + 1, d = a + nx + 1; idx.push(a, d, b, b, d, d + 1); }
  }
  return { positions: new Float32Array(pos), indices: new Uint32Array(idx), splat: new Float32Array(wood) };
}

export function terrainMesh(t: TerrainData) {
  const positions = new Float32Array(t.n * t.n * 3), indices = new Uint32Array((t.n - 1) ** 2 * 6);
  for (let j = 0, k = 0; j < t.n; j++) for (let i = 0; i < t.n; i++, k++) {
    positions[k * 3] = i * t.cell - t.half; positions[k * 3 + 1] = t.heights[k]; positions[k * 3 + 2] = j * t.cell - t.half;
  }
  let q = 0;
  for (let j = 0; j < t.n - 1; j++) for (let i = 0; i < t.n - 1; i++) {
    const a = j * t.n + i, b = a + 1, c = a + t.n, d = c + 1;
    indices[q++] = a; indices[q++] = c; indices[q++] = b; indices[q++] = b; indices[q++] = c; indices[q++] = d;
  }
  return { positions, indices };
}
