import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { signCanvas } from './materials';
import type { SignDef } from './StructureBuilder';

/** Side of a sheet in pixels. */ const SHEET = 2048;
/** Painted border that keeps neighbours on a sheet from bleeding into each other at a distance. */ const EDGE = 8;
/** Pixels for a metre of sign: as many as a big screen shows of it from arm's length. */ const SHARP = 1450;
const PLOT = 48;

export interface Cell { sheet: number; x: number; y: number; w: number; h: number }
/** How large a sign is painted. Never finer than the drawing it is made from, and two of the widest fit beside each other. */
export const pixels = ({ w, h }: Pick<SignDef, 'w' | 'h'>, drawn = 1024) => { const wide = Math.min(drawn, SHEET / 2 - EDGE * 2, Math.max(64, Math.ceil(w * SHARP)), Math.floor((SHEET - EDGE * 2) * Math.min(1, w / h))); return { w: wide, h: Math.max(8, Math.round((wide * h) / w)) }; };
/** Puts signs side by side on as few sheets as it takes, tallest first. */
export function pack(sizes: readonly { w: number; h: number }[]): { cells: Cell[]; heights: number[] } {
  const cells: Cell[] = [], heights: number[] = []; let sheet = 0, x = 0, y = 0, row = 0;
  for (const i of sizes.map((_, i) => i).sort((a, b) => sizes[b].h - sizes[a].h)) {
    const w = sizes[i].w + EDGE * 2, h = sizes[i].h + EDGE * 2; if (x + w > SHEET) { x = 0; y += row; row = 0; } if (y + h > SHEET) { sheet++; x = y = row = 0; }
    cells[i] = { sheet, x: x + EDGE, y: y + EDGE, w: sizes[i].w, h: sizes[i].h }; x += w; row = Math.max(row, h); heights[sheet] = Math.max(heights[sheet] ?? 0, y + row);
  }
  return { cells, heights };
}
export interface Board { mesh: THREE.Mesh; /** What has to be there for it to be seen. */ of?: string; /** Widest single sign on it. */ size: number }

/** Every painted sign of a level, on shared pictures. Signs that stand near each other are drawn together; one that the story can take away stays by itself. */
export function signboards(signs: readonly SignDef[]): Board[] {
  // what reads the same is painted once: the calendars of one station are all alike
  const unlike = [...new Map(signs.map((s) => [JSON.stringify([s.text, s.style, s.w, s.h]), s])).entries()], art = unlike.map(([, s]) => signCanvas(s.text, s.style, s.w, s.h)), { cells, heights } = pack(unlike.map(([, s], i) => pixels(s, art[i].width))), which = new Map(unlike.map(([k], i) => [k, i]));
  const sheets = heights.map((height, n) => {
    const c = document.createElement('canvas'); c.width = SHEET; c.height = height; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high';
    cells.forEach((e, i) => { if (e.sheet !== n) return; g.drawImage(art[i], e.x - EDGE, e.y - EDGE, e.w + EDGE * 2, e.h + EDGE * 2); g.drawImage(art[i], e.x, e.y, e.w, e.h); });
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; return { map, height, painted: null as THREE.Material | null, lit: null as THREE.Material | null };
  });
  const groups = new Map<string, { sheet: number; lit: boolean; of?: string; size: number; parts: THREE.BufferGeometry[] }>();
  signs.forEach((s, i) => {
    const e = cells[which.get(JSON.stringify([s.text, s.style, s.w, s.h]))!], H = heights[e.sheet], g = new THREE.PlaneGeometry(s.w, s.h), uv = g.getAttribute('uv'); for (let k = 0; k < uv.count; k++) uv.setXY(k, (e.x + uv.getX(k) * e.w) / SHEET, 1 - (e.y + (1 - uv.getY(k)) * e.h) / H); g.applyMatrix4(s.matrix);
    const lit = s.style === 'terminal', at = s.matrix.elements, key = `${e.sheet} ${lit} ${s.of ? i : `${Math.floor(at[12] / PLOT)},${Math.floor(at[14] / PLOT)}`}`, of = groups.get(key) ?? { sheet: e.sheet, lit, of: s.of, size: 0, parts: [] }; of.parts.push(g); of.size = Math.max(of.size, s.w, s.h); groups.set(key, of);
  });
  return [...groups.values()].map(({ sheet, lit, of, size, parts }) => {
    const p = sheets[sheet], geometry = parts.length > 1 ? mergeGeometries(parts)! : parts[0], material = lit ? (p.lit ??= new THREE.MeshBasicMaterial({ map: p.map })) : (p.painted ??= new THREE.MeshStandardMaterial({ map: p.map, roughness: 0.85 }));
    geometry.computeBoundingSphere(); const mesh = new THREE.Mesh(geometry, material); mesh.name = 'signs'; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; return { mesh, of, size };
  });
}
