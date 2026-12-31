import * as THREE from 'three';

export type MatName =
  | 'concrete' | 'plaster' | 'floor' | 'olive' | 'steel' | 'corrugated' | 'stone' | 'planks' | 'slate' | 'canvas' | 'hesco'
  | 'sandbag' | 'bark' | 'rubber' | 'glass' | 'dark' | 'lamp' | 'redlamp' | 'white' | 'screen' | 'cloth_red' | 'cloth_blue' | 'cloth_yellow' | 'cloth_white' | 'cloth_green' | 'rope' | 'mapboard'
  | 'net' | 'whitewash' | 'limewash' | 'fieldgreen' | 'solar' | 'hay' | 'clay' | 'painted_wood' | 'weatherboard' | 'water' | 'puddle' | 'rock' | 'flood' | 'ice' | 'snow' | 'torrent' | 'spill';

/** Metres covered by one texture tile. */
const TILE: Partial<Record<MatName, number>> = { concrete: 3, plaster: 2.6, floor: 3, olive: 2.2, steel: 1.4, corrugated: 2, stone: 2, rock: 1.7, planks: 1.8, slate: 2.2, canvas: 0.9, hesco: 0.7, sandbag: 0.35, bark: 1.2, net: 3.4, limewash: 2.6, fieldgreen: 2.6, painted_wood: 1.5, weatherboard: 1.6 };

export interface ColliderDef { half: [number, number, number]; pos: [number, number, number]; quat: [number, number, number, number]; tag?: string; mat?: MatName; /** Part of something that comes and goes, by the name after the @ of its group. */ of?: string }
export interface SignDef { text: string[]; w: number; h: number; matrix: THREE.Matrix4; style: 'board' | 'stencil' | 'terminal' | 'stone' | 'enamel' | 'tag' | 'register' | 'gauge' | 'burnt'; /** Only there while this holds, like the group it belongs to. */ of?: string }
export interface Opening { x: number; w: number; y?: number; h: number; kind: 'door' | 'window' | 'open'; /** Hangs a working leaf in the doorway. */ leaf?: { id: string; label: string; open: boolean; mat: 'planks' | 'steel'; swing?: number } }
/** A leaf in a doorway. `yaw` is the direction of the closed leaf, away from the hinge. */
export interface DoorDef { id: string; label: string; open: boolean; mat: 'planks' | 'steel'; w: number; h: number; hinge: [number, number, number]; yaw: number; /** Middle of the doorway. */ x: number; z: number; /** Direction it stands open in at the start. */ side: 1 | -1; /** How far it opens, in radians, where that is not a little more than a right angle. */ swing?: number }

type V3 = [number, number, number];
interface Opts { r?: V3; solid?: boolean; s?: V3 }
class Bucket { pos: number[] = []; nor: number[] = []; uv: number[] = []; aux: number[] = []; idx: number[] = [] }

/**
 * Accumulates static geometry into one buffer per cluster + material, and records matching physics boxes.
 * Visual and collision geometry come from the same calls, so they cannot drift apart.
 */
export class StructureBuilder {
  readonly buckets = new Map<string, Map<MatName, Bucket>>();
  readonly colliders: ColliderDef[] = [];
  readonly signs: SignDef[] = [];
  readonly doors: DoorDef[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  private cluster = 'misc';
  private groundY = 0;

  /** Start a cluster rooted at a world position. `name@flag` is seen only while the flag is up; `name+@flag` can be walked into only then, too. */
  group(name: string, x: number, y: number, z: number, yaw: number, fn: () => void) {
    this.cluster = name; this.groundY = y;
    this.at(x, y, z, yaw, fn);
  }
  at(x: number, y: number, z: number, yaw: number, fn: () => void) {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
    this.stack.push(this.top.clone().multiply(m)); fn(); this.stack.pop();
  }
  private get top() { return this.stack[this.stack.length - 1]; }

  geo(mat: MatName, g: THREE.BufferGeometry, p: V3, o: Opts = {}, boxUv = true) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.r ?? [0, 0, 0]))), new THREE.Vector3(...(o.s ?? [1, 1, 1])));
    let clusterMap = this.buckets.get(this.cluster);
    if (!clusterMap) this.buckets.set(this.cluster, (clusterMap = new Map()));
    let b = clusterMap.get(mat);
    if (!b) clusterMap.set(mat, (b = new Bucket()));
    const w = this.top.clone().multiply(m), nm = new THREE.Matrix3().getNormalMatrix(w), base = b.pos.length / 3;
    const P = g.getAttribute('position'), Nn = g.getAttribute('normal'), U = g.getAttribute('uv');
    const v = new THREE.Vector3(), n = new THREE.Vector3(), ln = new THREE.Vector3(), sc = o.s ?? [1, 1, 1], tile = TILE[mat] ?? 2;
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i); ln.fromBufferAttribute(Nn, i);
      if (boxUv) { // project along the dominant local axis so texel density is uniform
        const ax = Math.abs(ln.x), ay = Math.abs(ln.y), az = Math.abs(ln.z);
        const lx = v.x * sc[0] + p[0], ly = v.y * sc[1] + p[1], lz = v.z * sc[2] + p[2];
        if (ay >= ax && ay >= az) b.uv.push(lx / tile, lz / tile); else if (ax >= az) b.uv.push(lz / tile, ly / tile); else b.uv.push(lx / tile, ly / tile);
      } else b.uv.push(U.getX(i), U.getY(i));
      v.applyMatrix4(w); n.copy(ln).applyMatrix3(nm).normalize();
      b.pos.push(v.x, v.y, v.z); b.nor.push(n.x, n.y, n.z); b.aux.push(v.y - this.groundY);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) b.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < P.count; i++) b.idx.push(base + i);
  }

  /** Box whose origin is the centre of its base. Rotation is around that origin. */
  box(mat: MatName, size: V3, p: V3, o: Opts = {}) {
    const g = new THREE.BoxGeometry(...size).translate(0, size[1] / 2, 0);
    this.geo(mat, g, p, o); g.dispose();
    if (o.solid !== false) this.solid(size, p, o.r, undefined, mat);
  }
  cyl(mat: MatName, rTop: number, rBot: number, h: number, p: V3, seg = 10, o: Opts = {}) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, seg).translate(0, h / 2, 0);
    this.geo(mat, g, p, o); g.dispose();
    if (o.solid) { const r = Math.max(rTop, rBot); this.solid([r * 1.8, h, r * 1.8], p, o.r, undefined, mat); }
  }
  /** Thin round bar between two local points. */
  bar(mat: MatName, a: V3, c: V3, r: number, seg = 5) {
    const A = new THREE.Vector3(...a), d = new THREE.Vector3(...c).sub(A), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), e = new THREE.Euler().setFromQuaternion(q);
    this.cyl(mat, r, r, len, a, seg, { r: [e.x, e.y, e.z] });
  }
  solid(size: V3, p: V3, r: V3 = [0, 0, 0], tag?: string, mat?: MatName) {
    const m = this.top.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(1, 1, 1)));
    const pos = new THREE.Vector3(0, size[1] / 2, 0).applyMatrix4(m), q = new THREE.Quaternion().setFromRotationMatrix(m);
    this.colliders.push({ half: [size[0] / 2, size[1] / 2, size[2] / 2], pos: [pos.x, pos.y, pos.z], quat: [q.x, q.y, q.z, q.w], tag, mat, ...(this.cluster.includes('+') ? { of: this.cluster.split('@')[1] } : {}) });
  }
  sign(text: string[], w: number, h: number, p: V3, yaw: number, style: SignDef['style'] = 'board') {
    this.signs.push({ text, w, h, style, of: this.cluster.split('@')[1], matrix: this.top.clone().multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(...p)) });
  }

  /** A page or plate lying down: turned around the vertical first, then tipped back by `tilt`. */
  flat(text: string[], w: number, h: number, p: V3, yaw: number, tilt: number, style: SignDef['style']) { this.signs.push({ text, w, h, style, of: this.cluster.split('@')[1], matrix: this.top.clone().multiply(new THREE.Matrix4().makeRotationY(yaw).setPosition(...p)).multiply(new THREE.Matrix4().makeRotationX(tilt)) }); }

  /** Wall along local X, centred on the origin, with real openings. */
  wall(mat: MatName, len: number, h: number, t: number, openings: Opening[] = [], frame: MatName = 'planks') {
    let cursor = -len / 2;
    for (const o of [...openings].sort((a, b) => a.x - b.x)) {
      const l = o.x - o.w / 2, r = o.x + o.w / 2, y = o.y ?? 0;
      if (l - cursor > 0.01) this.box(mat, [l - cursor, h, t], [(l + cursor) / 2, 0, 0]);
      if (y > 0) this.box(mat, [o.w, y, t], [o.x, 0, 0]);
      if (h - y - o.h > 0.01) this.box(mat, [o.w, h - y - o.h, t], [o.x, y + o.h, 0]);
      if (o.kind !== 'open') {
        const f = 0.07, d = t + 0.06;
        this.box(frame, [f, o.h, d], [l + f / 2, y, 0], { solid: false }); this.box(frame, [f, o.h, d], [r - f / 2, y, 0], { solid: false });
        this.box(frame, [o.w, f, d], [o.x, y + o.h - f, 0], { solid: false });
      }
      if (o.leaf) { // hangs between the frame posts, hinged on the left as seen from outside
        const f = 0.07, w = o.w - f * 2, p = new THREE.Vector3(l + f, y + 0.01, 0).applyMatrix4(this.top), c = new THREE.Vector3(o.x, y, 0).applyMatrix4(this.top), x = new THREE.Vector3(1, 0, 0).transformDirection(this.top);
        this.doors.push({ ...o.leaf, w, h: o.h - f - 0.02, hinge: [p.x, p.y, p.z], yaw: Math.atan2(-x.z, x.x), x: c.x, z: c.z, side: 1 });
      }
      if (o.kind === 'window') {
        this.box(frame, [o.w + 0.12, 0.06, t + 0.16], [o.x, y - 0.03, 0], { solid: false });
        this.box(frame, [0.05, o.h, 0.05], [o.x, y, 0], { solid: false }); this.box(frame, [o.w, 0.05, 0.05], [o.x, y + o.h / 2, 0], { solid: false });
        this.box('glass', [o.w, o.h, 0.02], [o.x, y, 0], { solid: false }); this.solid([o.w, o.h, t * 0.6], [o.x, y, 0]);
      }
      cursor = r;
    }
    if (len / 2 - cursor > 0.01) this.box(mat, [len / 2 - cursor, h, t], [(len / 2 + cursor) / 2, 0, 0]);
  }
  /** Four walls, w along X and d along Z. Opening x runs along each wall as seen from outside. */
  room(mat: MatName, w: number, d: number, h: number, t: number, o: { n?: Opening[]; s?: Opening[]; e?: Opening[]; w?: Opening[] } = {}, frame: MatName = 'planks') {
    this.at(0, 0, d / 2 - t / 2, 0, () => this.wall(mat, w, h, t, o.s, frame));
    this.at(0, 0, -d / 2 + t / 2, Math.PI, () => this.wall(mat, w, h, t, o.n, frame));
    this.at(w / 2 - t / 2, 0, 0, Math.PI / 2, () => this.wall(mat, d - 2 * t, h, t, o.e, frame));
    this.at(-w / 2 + t / 2, 0, 0, -Math.PI / 2, () => this.wall(mat, d - 2 * t, h, t, o.w, frame));
  }
  /** Gable roof with ridge along X. */
  gable(mat: MatName, w: number, d: number, rise: number, y: number, over = 0.45, thick = 0.12, gableMat: MatName | null = 'planks') {
    const run = d / 2 + over, slope = Math.atan2(rise, d / 2), len = run / Math.cos(slope);
    for (const s of [-1, 1]) {
      const cy = y + rise - Math.tan(slope) * (run / 2), g = new THREE.BoxGeometry(w + over * 2, thick, len);
      this.geo(mat, g, [0, cy + thick / 2, (s * run) / 2], { r: [s * slope, 0, 0] }); g.dispose();
    }
    this.solid([w, rise * 0.55, d * 0.6], [0, y, 0]);
    if (gableMat) for (const s of [-1, 1]) {
      const sh = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rise)]);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false });
      this.geo(gableMat, g, [s * (w / 2 - 0.08) - 0.06, y, 0], { r: [0, Math.PI / 2, 0] }); g.dispose();
    }
  }
  /** Cloth-like sheet over a grid of heights, for nets and tarpaulins. `h(u, v)` gives the height for u, v in 0..1. */
  sheet(mat: MatName, w: number, d: number, h: (u: number, v: number) => number, nx = 12, nz = 10) {
    const g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2), p = g.getAttribute('position'), t = TILE[mat] ?? 2, uv = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) { const u = p.getX(i) / w + 0.5, v = p.getZ(i) / d + 0.5; p.setY(i, h(u, v)); uv.setXY(i, p.getX(i) / t, p.getZ(i) / t); }
    g.computeVertexNormals(); this.geo(mat, g, [0, 0, 0], {}, false); g.dispose();
  }
  /** The same cloth lying somewhere above the ground, or hanging from its upper edge. */
  sheetAt(mat: MatName, at: V3, w: number, d: number, h: (u: number, v: number) => number) { this.at(at[0], at[1], at[2], 0, () => this.sheet(mat, w, d, h, 6, 8)); }
  sheetUp(mat: MatName, at: V3, w: number, h: number, yaw: number) { const g = new THREE.PlaneGeometry(w, h, 16, 1).translate(0, -h / 2, 0), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 17) * 0.045); g.computeVertexNormals(); this.geo(mat, g, at, { r: [0, yaw, 0] }); g.dispose(); }
  /** Concertina wire: a helix resting at height y between two local points. */
  coil(out: { p: THREE.Vector3[] }[], a: V3, c: V3, r = 0.34) {
    const A = new THREE.Vector3(...a).applyMatrix4(this.top), B = new THREE.Vector3(...c).applyMatrix4(this.top), len = A.distanceTo(B), turns = Math.round(len / 0.42), d = B.clone().sub(A).normalize(), s = new THREE.Vector3(-d.z, 0, d.x), pts: THREE.Vector3[] = [];
    for (let i = 0; i <= turns * 9; i++) { const f = i / (turns * 9), an = (i / 9) * Math.PI * 2, k = r * (1 + 0.12 * Math.sin(i * 1.7)); pts.push(A.clone().lerp(B, f).addScaledVector(s, Math.cos(an) * k).add(new THREE.Vector3(0, r + Math.sin(an) * k, 0))); }
    out.push({ p: pts });
  }
  sandbags(len: number, rows: number, p: V3, yaw = 0) {
    this.at(p[0], p[1], p[2], yaw, () => {
      const n = Math.max(1, Math.round(len / 0.56));
      for (let r = 0; r < rows; r++) for (let i = 0; i < n - (r % 2); i++) {
        const x = -len / 2 + (i + 0.5 + (r % 2) * 0.5) * (len / n), j = Math.sin((i * 12.9 + r * 78.2 + len) * 43.7);
        this.geo('sandbag', SANDBAG, [x, 0.1 + r * 0.175, j * 0.025], { r: [0, j * 0.12, j * 0.04] });
      }
      this.solid([len, rows * 0.175 + 0.04, 0.36], [0, 0, 0]);
    });
  }

  /** Bake one mesh per cluster/material. */
  geometries() {
    const out: { cluster: string; mat: MatName; geometry: THREE.BufferGeometry; /** Of the largest thing in it, where several were joined. */ size?: number }[] = [];
    for (const [cluster, mats] of this.buckets) for (const [mat, b] of mats) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('aAbove', new THREE.Float32BufferAttribute(b.aux, 1));
      g.setIndex(b.idx); g.computeBoundingSphere(); g.computeBoundingBox();
      out.push({ cluster, mat, geometry: g });
    }
    return out;
  }
}

const SANDBAG = (() => {
  const g = new THREE.SphereGeometry(1, 9, 6), p = g.getAttribute('position'), v = new THREE.Vector3(), sq = (a: number, e: number) => Math.sign(a) * Math.abs(a) ** e;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); p.setXYZ(i, sq(v.x, 0.62) * 0.3, sq(v.y, 0.7) * 0.1, sq(v.z, 0.62) * 0.18); }
  g.computeVertexNormals();
  return g;
})();
