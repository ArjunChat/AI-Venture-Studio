import { clamp } from '../../utils/math';
import type { ColliderDef } from '../world/StructureBuilder';
import type { TerrainData } from '../world/terrainData';

export interface Point { x: number; z: number }
/** Metres per cell, and how much room a person needs around their centre. */
const CELL = 0.5, ROOM = 0.29, STEP = 0.42, TALL = 1.7, MAX_VISITS = 240_000;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1], COST = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

/** Where a person can walk, worked out from the same boxes the physics uses, with A* on top. */
export class NavGrid {
  /** Cells along one side. */ private readonly n: number; private readonly limit: number; readonly blocked: Uint8Array;
  private readonly g: Float32Array; private readonly from: Int32Array; private readonly mark: Uint32Array; private readonly closed: Uint32Array; private stamp = 0;
  private readonly heap: number[] = []; private readonly keys: number[] = [];

  constructor(t: TerrainData, colliders: ColliderDef[]) {
    this.limit = t.limit; const N = (this.n = Math.floor((t.limit * 2) / CELL)), all = N * N;
    this.blocked = new Uint8Array(all); this.g = new Float32Array(all); this.from = new Int32Array(all); this.mark = new Uint32Array(all); this.closed = new Uint32Array(all);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (t.normalAt(this.x(i), this.x(j))[1] < 0.7) this.blocked[j * N + i] = 1;
    for (const c of colliders) if (!c.of) this.stampBox(c, t);
  }
  private x(i: number) { return (i + 0.5) * CELL - this.limit; }
  private cell(v: number) { return clamp(Math.floor((v + this.limit) / CELL), 0, this.n - 1); }
  private index(x: number, z: number) { return this.cell(z) * this.n + this.cell(x); }

  /** Blocks every cell where a standing person would touch the box between knee and head height. */
  private stampBox({ half: [hx, hy, hz], pos: [px, py, pz], quat: [qx, qy, qz, qw] }: ColliderDef, t: TerrainData) {
    const X = [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy + qz * qw), 2 * (qx * qz - qy * qw)], Y = [2 * (qx * qy - qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qx * qw)], Z = [2 * (qx * qz + qy * qw), 2 * (qy * qz - qx * qw), 1 - 2 * (qx * qx + qy * qy)];
    const ex = Math.abs(X[0]) * hx + Math.abs(Y[0]) * hy + Math.abs(Z[0]) * hz + ROOM, ey = Math.abs(X[1]) * hx + Math.abs(Y[1]) * hy + Math.abs(Z[1]) * hz, ez = Math.abs(X[2]) * hx + Math.abs(Y[2]) * hy + Math.abs(Z[2]) * hz + ROOM;
    for (let j = this.cell(pz - ez); j <= this.cell(pz + ez); j++) for (let i = this.cell(px - ex); i <= this.cell(px + ex); i++) {
      if (this.blocked[j * this.n + i]) continue; const x = this.x(i), z = this.x(j), y = t.heightAt(x, z); if (py + ey < y + STEP || py - ey > y + TALL) continue;
      const lo = Math.max(y + STEP, py - ey), hi = Math.min(y + TALL, py + ey);
      for (let k = 0; k < 4; k++) { const dx = x - px, dy = lo + ((hi - lo) * k) / 3 - py, dz = z - pz; if (Math.abs(dx * X[0] + dy * X[1] + dz * X[2]) < hx + ROOM && Math.abs(dx * Y[0] + dy * Y[1] + dz * Y[2]) < hy + 0.02 && Math.abs(dx * Z[0] + dy * Z[1] + dz * Z[2]) < hz + ROOM) { this.blocked[j * this.n + i] = 1; break; } }
    }
  }
  private readonly bars = new Map<string, number[]>();
  /** Something large that is parked here for a while. */
  park(id: string, boxes: ColliderDef[], t: TerrainData, here: boolean) {
    const had = this.bars.get(id); if (here === !!had) return; if (had) { for (const k of had) this.blocked[k] = 0; this.bars.delete(id); return; } const before = this.blocked.slice(), cells: number[] = []; for (const c of boxes) this.stampBox(c, t);
    for (let k = 0; k < before.length; k++) if (this.blocked[k] !== before[k]) cells.push(k); this.bars.set(id, cells);
  }
  /** A door that nobody can push open is a wall for as long as it is shut. */
  bar(id: string, ax: number, az: number, bx: number, bz: number, shut: boolean) {
    const had = this.bars.get(id); if (shut === !!had) return; if (had) { for (const k of had) this.blocked[k] = 0; this.bars.delete(id); return; } const cells: number[] = [], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.2);
    for (let i = 0; i <= n; i++) for (const [dx, dz] of [[0, 0], [0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) { const k = this.index(ax + ((bx - ax) * i) / n + dx, az + ((bz - az) * i) / n + dz); if (!this.blocked[k]) { this.blocked[k] = 1; cells.push(k); } } this.bars.set(id, cells);
  }
  walkable(x: number, z: number) { return Math.abs(x) < this.limit - 1 && Math.abs(z) < this.limit - 1 && !this.blocked[this.index(x, z)]; }
  /** The closest walkable point, searching outwards. */
  nearest(x: number, z: number, reach = 4): Point | null {
    if (this.walkable(x, z)) return { x, z }; const ci = this.cell(x), cj = this.cell(z), R = Math.ceil(reach / CELL); let best: Point | null = null, bd = Infinity;
    for (let r = 1; r <= R && !best; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue; const px = this.x(ci + i), pz = this.x(cj + j), d = (px - x) ** 2 + (pz - z) ** 2; if (d < bd && this.walkable(px, pz)) { bd = d; best = { x: px, z: pz }; } }
    return best;
  }
  /** True when a straight walk between two points stays on walkable cells. */
  straight(ax: number, az: number, bx: number, bz: number) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (CELL * 0.4)); for (let i = 1; i <= n; i++) if (!this.walkable(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false; return true; }

  private push(k: number, key: number) { const h = this.heap, K = this.keys; let i = h.push(k) - 1; K.push(key); while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= key) break; h[i] = h[p]; K[i] = K[p]; i = p; } h[i] = k; K[i] = key; }
  private pop() { const h = this.heap, K = this.keys, top = h[0], last = h.pop()!, key = K.pop()!; if (h.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && K[c + 1] < K[c]) c++; if (K[c] >= key) break; h[i] = h[c]; K[i] = K[c]; i = c; } h[i] = last; K[i] = key; } return top; }
  /** Corner points from one place to another, or null when there is no way. The start is not included. `careful` goes from cell to cell at first, for somebody caught on a corner. */
  path(ax: number, az: number, bx: number, bz: number, careful = false): Point[] | null {
    const a = this.nearest(ax, az), b = this.nearest(bx, bz); if (!a || !b) return null; if (!careful && this.straight(a.x, a.z, b.x, b.z)) return [b];
    const s = ++this.stamp, start = this.index(a.x, a.z), goal = this.index(b.x, b.z), gi = goal % this.n, gj = (goal / this.n) | 0; this.heap.length = this.keys.length = 0; this.mark[start] = s; this.g[start] = 0; this.from[start] = -1; this.push(start, 0);
    let visits = 0, found = false;
    while (this.heap.length && visits < MAX_VISITS) {
      const k = this.pop(); if (this.closed[k] === s) continue; this.closed[k] = s; visits++; if (k === goal) { found = true; break; } const i = k % this.n, j = (k / this.n) | 0, g = this.g[k];
      for (let d = 0; d < 8; d++) {
        const ni = i + DX[d], nj = j + DZ[d]; if (ni < 1 || nj < 1 || ni >= this.n - 1 || nj >= this.n - 1) continue; const n = nj * this.n + ni; if (this.blocked[n]) continue;
        if (d > 3 && (this.blocked[j * this.n + ni] || this.blocked[nj * this.n + i])) continue; // never cut a corner
        const c = g + COST[d]; if (this.mark[n] === s && c >= this.g[n] - 1e-4) continue;
        this.mark[n] = s; this.g[n] = c; this.from[n] = k; const hx = Math.abs(ni - gi), hz = Math.abs(nj - gj); this.push(n, c + (Math.max(hx, hz) + 0.414 * Math.min(hx, hz)) * 1.12);
      }
    }
    if (!found) return null;
    const cells: Point[] = []; for (let k = goal; k !== -1; k = this.from[k]) cells.push({ x: this.x(k % this.n), z: this.x((k / this.n) | 0) }); cells.reverse(); cells[cells.length - 1] = b;
    const out: Point[] = []; let at: Point = a, i = 0; if (careful) { while (i < Math.min(5, cells.length - 1)) out.push((at = cells[i++])); } while (i < cells.length - 1) { let far = i + 1; for (let j = Math.min(cells.length - 1, i + 60); j > i + 1; j--) if (this.straight(at.x, at.z, cells[j].x, cells[j].z)) { far = j; break; } at = cells[far]; out.push(at); i = far; }
    return out;
  }
}
