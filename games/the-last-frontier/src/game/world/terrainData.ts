import { FORESTS, PADS, ROADS, WORLD, type Vec2 } from '../../data/world/layout';
import { clamp, fbm, lerp, noise2, ridged, smoothstep } from '../../utils/math';

/** Pure, deterministic terrain model. Rendering, physics, map and tests all sample the same grid. */
const N = WORLD.size / WORLD.cell + 1;
const HALF = WORLD.size / 2;

const valleyAxis = (z: number) => 16 * Math.sin(z * 0.011) + 4;

/** Continuous height of the untouched landscape, valid far beyond the playable area. */
export function naturalHeight(x: number, z: number): number {
  const side = Math.abs(x - valleyAxis(z));
  const wall = Math.max(0, side - 82);
  const head = Math.max(0, -z - 142);
  const r = Math.hypot(Math.max(0, side - 60), Math.max(0, -z - 60), Math.max(0, z - 420) * 0.8);
  let h = 14 + fbm(x * 0.011, z * 0.011, 4) * 9 + fbm(x * 0.05, z * 0.05, 3) * 1.5;
  h += Math.min(wall * 0.2 + (wall * wall) / 260, 90 + wall * 0.32) + Math.min((head * head) / 90, 110 + head * 0.28);
  const m = smoothstep(90, 980, r);
  h += m * (ridged(x * 0.00135 + 3.1, z * 0.00135 + 7.7, 6) * 900 - 60);
  h += smoothstep(60, 260, r) * ridged(x * 0.007, z * 0.007, 4) * 34;
  h -= smoothstep(180, 900, z) * 40;
  return h;
}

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

export interface RoadPath { id: string; width: number; pts: Vec2[]; heights: number[] }

export interface TerrainData {
  n: number; cell: number; half: number;
  heights: Float32Array;
  /** Per node surface weights: road, packed dirt, forest floor. */
  road: Float32Array; dirt: Float32Array; forest: Float32Array;
  roads: RoadPath[];
  heightAt(x: number, z: number): number;
  normalAt(x: number, z: number): [number, number, number];
  roadDistance(x: number, z: number): number;
  forestDensity(x: number, z: number): number;
  padWeight(x: number, z: number): number;
}

export function forestDensity(x: number, z: number) {
  let d = 0;
  for (const f of FORESTS) {
    const r = Math.hypot((x - f.x) / f.rx, (z - f.z) / f.rz) + noise2(x * 0.045, z * 0.045) * 0.22;
    d = Math.max(d, f.density * (1 - smoothstep(0.62, 1.05, r)));
  }
  return d;
}

const padWeightOf = (p: (typeof PADS)[number], x: number, z: number) => {
  const dx = Math.max(0, Math.abs(x - p.x) - p.hx), dz = Math.max(0, Math.abs(z - p.z) - p.hz);
  return 1 - smoothstep(0, p.falloff, Math.hypot(dx, dz));
};

function build(): TerrainData {
  const padY = PADS.map((p) => naturalHeight(p.x, p.z) + p.lift);
  const padded = (x: number, z: number) => {
    let h = naturalHeight(x, z);
    PADS.forEach((p, i) => { h = lerp(h, padY[i], padWeightOf(p, x, z) * p.blend); });
    return h;
  };
  const corePad = (x: number, z: number) => PADS.reduce((m, p) => Math.max(m, p.blend >= 1 && padWeightOf(p, x, z) >= 0.999 ? 1 : 0), 0);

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
  for (const r of ROADS) {
    const pts = sampleSpline(r.points);
    let heights = pts.map(([x, z]) => padded(x, z));
    if (roads[0]) heights[0] = nearest(roads[0], ...pts[0])[1]; // trails branch off the main road at its level
    // Relax the profile between levelled pads so every road stays walkable; points on pads are pinned.
    const pinned = pts.map(([x, z]) => corePad(x, z) === 1);
    for (let it = 0; it < 2600; it++) {
      heights = heights.map((h, i) => (pinned[i] || i === 0 || i === heights.length - 1 ? h : (heights[i - 1] + heights[i + 1] + h) / 3));
    }
    roads.push({ id: r.id, width: r.width, pts, heights });
  }

  const heights = new Float32Array(N * N), road = new Float32Array(N * N), dirt = new Float32Array(N * N), forest = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i * WORLD.cell - HALF, z = j * WORLD.cell - HALF, k = j * N + i;
    let h = padded(x, z);
    const core = corePad(x, z);
    for (const p of roads) {
      const [d, rh] = nearest(p, x, z);
      const shoulder = p.width + (p.id === 'main' ? 7 : 4);
      h = lerp(h, rh, (1 - smoothstep(p.width * 0.9, shoulder, d)) * (1 - core));
      road[k] = Math.max(road[k], (1 - smoothstep(p.width * 0.75, p.width + 1.6, d)) * (p.id === 'main' ? 1 : 0.75));
    }
    heights[k] = h;
    for (const p of PADS) dirt[k] = Math.max(dirt[k], padWeightOf(p, x, z) * (p.id === 'village' ? 0.75 : p.id === 'clearing' ? 0.3 : 1));
    forest[k] = forestDensity(x, z);
  }

  const heightAt = (x: number, z: number) => {
    const fx = clamp((x + HALF) / WORLD.cell, 0, N - 1.0001), fz = clamp((z + HALF) / WORLD.cell, 0, N - 1.0001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i;
    const a = heights[k], b = heights[k + 1], c = heights[k + N], d = heights[k + N + 1];
    // Same triangle split as the render mesh and collider (diagonal b-c).
    return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
  return {
    n: N, cell: WORLD.cell, half: HALF, heights, road, dirt, forest, roads, heightAt, forestDensity,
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
    padWeight: (x, z) => PADS.reduce((m, p) => Math.max(m, padWeightOf(p, x, z)), 0),
  };
}

let cached: TerrainData | null = null;
export const getTerrain = () => (cached ??= build());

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
