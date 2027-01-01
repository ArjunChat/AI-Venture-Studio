import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { StructureBuilder } from './StructureBuilder';

type Part = ReturnType<StructureBuilder['geometries']>[number];
/** Side of a square whose things are drawn in one go, in metres. Buildings are many materials and few triangles, so a wide square costs little even where half of it is out of view. */ const PLOT = 180;
/** Bigger things keep to themselves. */ const LARGE = 60;

/** Joins things of one material that stand near each other, so a fence, a bench and a lamp post cost one draw call and not three. Whatever the story can take away stays by itself, and so does what is seen through. */
export function neighbours(parts: Part[], clear: (mat: Part['mat']) => boolean): Part[] {
  const out: Part[] = [], plots = new Map<string, Part[]>();
  for (const p of parts) {
    const { center: c, radius: r } = p.geometry.boundingSphere!; if (p.cluster.includes('@') || r > LARGE || clear(p.mat)) { out.push(p); continue; }
    const key = `${p.mat} ${Math.floor(c.x / PLOT)},${Math.floor(c.z / PLOT)}`, l = plots.get(key); if (l) l.push(p); else plots.set(key, [p]);
  }
  for (const [key, l] of plots) { if (l.length === 1) { out.push(l[0]); continue; } const geometry = mergeGeometries(l.map((p) => p.geometry))!; geometry.computeBoundingSphere(); geometry.computeBoundingBox(); out.push({ cluster: `plot ${key}`, mat: l[0].mat, geometry, size: Math.max(...l.map((p) => p.size ?? p.geometry.boundingSphere!.radius)) }); }
  return out;
}
