import * as THREE from 'three';

/** Contents of vegetation/trees.json, written by tools/vegetation/bake_trees.py. */
export interface TreeData {
  reps: { w: number; h: number; zc: number; L: number; profile: [number, number][] }[];
  kinds: { scale: number; height: number; width: number; trunk: [number, number, number, number][]; branches: [number, number, number, number, number, number, number][] }[];
  plants: { asset: string; w: number; h: number }[];
}
const COLS = 8, BARK_CELL = 7;

/**
 * Rebuilds one tree from its measured trunk and branches. Each branch is a curved card seen from above plus an upright
 * card seen from the side, so it has volume from every angle. Bark sits in the same atlas: one material, one draw call.
 */
export function treeGeometry(d: TreeData, kind: number, detailed: boolean) {
  const K = d.kinds[kind], pos: number[] = [], nor: number[] = [], uv: number[] = [], shade: number[] = [], idx: number[] = [];
  const S = K.scale, crownBase = Math.min(...K.branches.map((b) => b[1])), top = K.trunk[K.trunk.length - 1];
  const centre = (y: number) => { let i = 1; while (i < K.trunk.length - 1 && K.trunk[i][0] < y) i++; const a = K.trunk[i - 1], b = K.trunk[i], f = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))); return [a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]; };
  const push = (x: number, y: number, z: number, n: THREE.Vector3, u: number, v: number, s: number) => { pos.push(x * S, y * S, z * S); nor.push(n.x, n.y, n.z); uv.push(u, v); shade.push(s); return pos.length / 3 - 1; };
  const N = new THREE.Vector3();
  // Trunk: every ring segment spans the whole bark cell, mirrored so the texture is continuous.
  const sides = detailed ? 8 : 5, rings = detailed ? K.trunk : K.trunk.filter((_, i) => i % 3 === 0 || i === K.trunk.length - 1); let prev = -1;
  const butt = K.trunk[3][3] * 1.45; // the scans include a mound of earth around the roots
  rings.forEach(([y, cx, cz, ring], j) => {
    const r = Math.min(ring, butt);
    const first = pos.length / 3; for (let i = 0; i <= sides; i++) { const a = (i / sides) * Math.PI * 2; N.set(Math.sin(a), 0, Math.cos(a)); push(cx + N.x * r, y, cz + N.z * r, N, (BARK_CELL + 0.03 + 0.94 * (i / sides)) / COLS, 0.5 + 0.02 + (j % 2) * 0.46, y > crownBase ? 0.55 : 0.95); }
    if (prev >= 0) for (let i = 0; i < sides; i++) idx.push(prev + i, prev + i + 1, first + i, prev + i + 1, first + i + 1, first + i); prev = first;
  });
  const p = new THREE.Vector3(), f = new THREE.Vector3(), s = new THREE.Vector3(), u = new THREE.Vector3();
  const card = (bx: number, by: number, bz: number, L: number, rep: number, side: boolean, segs: number, across: number) => {
    const R = d.reps[rep], first = pos.length / 3, w = (side ? R.h : R.w) * L, A = side ? u : s, B = side ? s : u;
    for (let j = 0; j <= segs; j++) for (let i = 0; i <= across; i++) {
      const t = j / segs, x = i / across - 0.5, k = t * 3, k0 = Math.min(2, Math.floor(k)), edge = Math.abs(x) * 2, q = (e: number) => R.profile[k0][e] + (R.profile[k0 + 1][e] - R.profile[k0][e]) * (k - k0);
      const lift = side ? 0 : (q(0) * (1 - edge) + q(1) * edge) * L;
      p.set(bx, by, bz).addScaledVector(f, (t / 0.97 - 0.02) * L).addScaledVector(A, x * w + (side ? R.zc * L : 0)).addScaledVector(B, lift);
      const [cx, cz] = centre(p.y), h = (p.y - crownBase) / (K.height - crownBase); N.set(p.x - cx, 0, p.z - cz); const out = Math.min(1, N.length() / (K.width * 0.42 * (1.05 - h * 0.8))); N.normalize().multiplyScalar(0.35 + out).addScaledVector(u, side ? 0.35 : 0.8).normalize(); // soft crown normals
      push(p.x, p.y, p.z, N, (rep + 0.004 + (x + 0.5) * 0.992) / COLS, (side ? 0 : 0.5) + 0.002 + t * 0.496, (0.42 + 0.58 * out ** 0.8) * (0.8 + 0.2 * h));
    }
    for (let j = 0; j < segs; j++) for (let i = 0; i < across; i++) { const a = first + j * (across + 1) + i; idx.push(a, a + 1, a + across + 1, a + 1, a + across + 2, a + across + 1); }
  };
  // The bake keeps only branches that clear the trunk, so the dense, steep shoots of the leader are added back here.
  const crown = [...K.branches], high = Math.max(...K.branches.map((b) => b[1])), span = K.height - high;
  for (let i = 0, n = detailed ? 14 : 8; i < n; i++) { const k = i / n, y = high - span * 0.25 + span * 1.05 * k, [cx, cz] = centre(y); crown.push([cx, y, cz, i * 2.4, 0.35 + k * 0.75, (K.width * 0.2) * (1 - k * 0.72), i % 2 ? 1 : 3]); }
  for (const [x, y, z, yaw, pitch, L, rep] of crown) {
    f.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)); s.set(Math.cos(yaw), 0, -Math.sin(yaw)); u.crossVectors(f, s).normalize(); if (u.y < 0) u.negate();
    card(x, y, z, L, rep, false, detailed ? 3 : 1, detailed ? 2 : 1); card(x, y, z, L, rep, true, 1, 1);
  }
  for (const a of [0, Math.PI / 2]) { f.set(0, 1, 0); s.set(Math.cos(a), 0, Math.sin(a)); u.set(-Math.sin(a), 0, Math.cos(a)); const L = Math.max(span * 0.6, K.height * 0.08); card(top[1], K.height - L, top[2], L, 0, false, 1, 1); } // leader
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1)); g.setIndex(idx);
  return g;
}

/** Unit-sized upright quads crossing at the centre. `aShade` darkens the base where a plant shades itself. */
export function crossedQuads(planes: { yaw: number; x?: number; z?: number; k?: number; lean?: number }[]) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], shade: number[] = [], idx: number[] = [];
  for (const { yaw, x = 0, z = 0, k = 1, lean = 0 } of planes) {
    const c = Math.cos(yaw), s = Math.sin(yaw), b = pos.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const q = (u - 0.5) * k, l = v * lean; pos.push(x + q * c + l * s, v * k, z - q * s + l * c); nor.push(q * c * 0.9, 0.75, -q * s * 0.9); uv.push(u, v); shade.push(v ? 1.05 : 0.5); }
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1)); g.setIndex(idx); return g;
}
