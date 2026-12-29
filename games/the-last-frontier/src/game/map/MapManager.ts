import { LOCATIONS, WORLD } from '../../data/world/layout';
import { mulberry32 } from '../../utils/math';
import type { WorldLayout } from '../world/structures';
import type { TerrainData } from '../world/terrainData';

/** World metres -> normalised map coordinates (0..1, north up). */
export const toMap = (x: number, z: number): [number, number] => [(x + WORLD.size / 2) / WORLD.size, (z + WORLD.size / 2) / WORLD.size];

/** Survey-style chart computed from the live terrain grid: hill-shade, contours, forest, roads and building footprints. */
export function renderMapCanvas(t: TerrainData, layout: WorldLayout, size = 1400) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d')!, img = g.createImageData(size, size), step = WORLD.size / size, INT = 5;
  const H = new Float32Array((size + 1) * (size + 1)); for (let j = 0; j <= size; j++) for (let i = 0; i <= size; i++) H[j * (size + 1) + i] = t.heightAt(i * step - t.half, j * step - t.half);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const k = j * (size + 1) + i, h = H[k], dx = (H[k + 1] - h) / step, dz = (H[k + size + 1] - h) / step, x = i * step - t.half, z = j * step - t.half;
    const shade = Math.max(0, Math.min(1, 0.62 - dx * 0.38 - dz * 0.38)), f = t.forestDensity(x, z) > 0.42 ? 1 : 0, alt = Math.min(1, Math.max(0, (h - 8) / 90));
    let r = 52 + alt * 62, gg = 58 + alt * 52, b = 50 + alt * 46; if (f) { r = r * 0.72 + 2; gg = gg * 0.92 + 6; b *= 0.68; }
    const s = 0.42 + shade * 0.95; r *= s; gg *= s; b *= s;
    const lv = Math.floor(h / INT); if (lv !== Math.floor(H[k + 1] / INT) || lv !== Math.floor(H[k + size + 1] / INT)) { const w = Math.max(lv, 0) % 5 === 0 ? 0.5 : 0.24; r += (205 - r) * w; gg += (180 - gg) * w; b += (130 - b) * w; }
    img.data.set([r, gg, b, 255], (j * size + i) * 4);
  }
  g.putImageData(img, 0, 0);
  const P = (x: number, z: number): [number, number] => { const [u, v] = toMap(x, z); return [u * size, v * size]; }, m = size / WORLD.size;
  const line = (pts: [number, number][], w: number, col: string, dash: number[] = []) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash); g.lineJoin = g.lineCap = 'round'; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...P(...p)) : g.moveTo(...P(...p)))); g.stroke(); g.setLineDash([]); };
  const rnd = mulberry32(1); g.fillStyle = 'rgba(150,176,120,.32)'; for (const tr of layout.trees) { const [x, y] = P(tr.x, tr.z); g.beginPath(); g.arc(x, y, m * (1 + rnd()), 0, 7); g.fill(); }
  for (const r of t.roads) { const main = r.id === 'main'; line(r.pts, m * (main ? 6.5 : 2.2), 'rgba(16,18,16,.75)'); line(r.pts, m * (main ? 4.2 : 1.1), main ? '#c6b27e' : '#b8a679', main ? [] : [m * 4, m * 3]); }
  g.strokeStyle = 'rgba(224,206,160,.85)'; g.lineWidth = m * 0.9; const [fx, fy] = P(-38, 27.5); g.strokeRect(fx, fy, 76 * m, 67 * m);
  for (const f of layout.footprints) { const [x, y] = P(f.x, f.z); g.save(); g.translate(x, y); g.rotate(-f.yaw); g.fillStyle = f.kind === 'military' ? '#e4d5a8' : '#c08a5c'; g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = m * 0.4; g.fillRect((-f.w / 2) * m, (-f.d / 2) * m, f.w * m, f.d * m); g.strokeRect((-f.w / 2) * m, (-f.d / 2) * m, f.w * m, f.d * m); g.restore(); }
  g.strokeStyle = 'rgba(230,220,190,.12)'; g.lineWidth = 1; for (let i = 0; i <= 8; i++) { const p = (i / 8) * size; g.beginPath(); g.moveTo(p, 0); g.lineTo(p, size); g.moveTo(0, p); g.lineTo(size, p); g.stroke(); }
  return c;
}
export const MAP_LOCATIONS = LOCATIONS.filter((l) => l.discoverable);
