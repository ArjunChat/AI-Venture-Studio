import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { closeUp } from '../../firstperson/closeUp';
import type { WeaponId } from '../../../data/combat/weapons';

/** Original fictional weapons, modelled in code. Space: origin in the middle of the pistol grip, -Z towards the muzzle, +Y up, metres. */
export interface WeaponPoints {
  muzzle: THREE.Vector3; /** Middle of the grip the left hand holds. */ support: THREE.Vector3; /** On the sight line. */ sight: THREE.Vector3; eject: THREE.Vector3; /** Middle of the magazine. */ mag: THREE.Vector3; bolt: THREE.Vector3; /** Centre of the butt, or the back of the grip. */ butt: THREE.Vector3; travel: number; length: number;
}
interface Parts { body: THREE.BufferGeometry; mag: THREE.BufferGeometry; bolt: THREE.BufferGeometry; whole: THREE.BufferGeometry; points: WeaponPoints }
type Finish = [hex: number, rough: number, metal: number];
const STEEL: Finish = [0x2c2e30, 0.42, 0.8], BLACK: Finish = [0x1b1c1d, 0.55, 0.5], POLY: Finish = [0x2b2c29, 0.78, 0], OLIVE: Finish = [0x4b4d38, 0.8, 0], TAN: Finish = [0x7d6a4c, 0.8, 0], RUBBER: Finish = [0x151515, 0.95, 0], GLASS: Finish = [0x101c22, 0.08, 0.6], BRASS: Finish = [0xa98242, 0.35, 0.9], WHITE: Finish = [0xd8d8cc, 0.6, 0];

class Shop {
  private readonly list: THREE.BufferGeometry[] = [];
  put(g: THREE.BufferGeometry, [hex, rough, metal]: Finish) {
    const n = g.index ? g.toNonIndexed() : g, c = new THREE.Color(hex), count = n.getAttribute('position').count, col = new Float32Array(count * 3), surf = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) { col.set([c.r, c.g, c.b], i * 3); surf.set([rough, metal], i * 2); }
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    n.setAttribute('color', new THREE.BufferAttribute(col, 3)); n.setAttribute('aSurf', new THREE.BufferAttribute(surf, 2)); this.list.push(n); return this;
  }
  /** A flat profile, drawn as [z, y] from the left side, given a width and rounded edges. */
  side(p: [number, number][], width: number, f: Finish, bevel = 0.003, x = 0) {
    const s = new THREE.Shape(p.map(([z, y]) => new THREE.Vector2(-z, y))), w = Math.max(0.001, width - bevel * 2), g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 6 });
    g.translate(0, 0, -w / 2); g.rotateY(Math.PI / 2); g.translate(x, 0, 0); return this.put(g, f);
  }
  box(w: number, h: number, d: number, x: number, y: number, z: number, f: Finish, bevel = 0.002) { return this.side([[z - d / 2, y - h / 2], [z + d / 2, y - h / 2], [z + d / 2, y + h / 2], [z - d / 2, y + h / 2]], w, f, Math.min(bevel, w / 3, h / 3, d / 3), x); }
  tube(r: number, z0: number, z1: number, y: number, f: Finish, r2 = r, x = 0, seg = 14) { const g = new THREE.CylinderGeometry(r2, r, Math.abs(z1 - z0), seg); g.rotateX(-Math.PI / 2); g.translate(x, y, (z0 + z1) / 2); return this.put(g, f); }
  pin(r: number, x: number, y: number, z: number, w: number, f: Finish) { const g = new THREE.CylinderGeometry(r, r, w, 10); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return this.put(g, f); }
  ring(r: number, thick: number, y: number, z: number, d: number, f: Finish) { const s = new THREE.Shape(); s.absarc(0, 0, r + thick, 0, Math.PI * 2, false); const h = new THREE.Path(); h.absarc(0, 0, r, 0, Math.PI * 2, true); s.holes.push(h); const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 14 }); g.translate(0, y, z - d / 2); return this.put(g, f); }
  rail(z0: number, z1: number, y: number, w = 0.021) { this.box(w - 0.005, 0.006, Math.abs(z1 - z0), 0, y - 0.003, (z0 + z1) / 2, BLACK, 0.001); const n = Math.floor(Math.abs(z1 - z0) / 0.01); for (let i = 0; i < n; i++) this.box(w, 0.0045, 0.0055, 0, y + 0.002, Math.min(z0, z1) + 0.005 + i * 0.01, BLACK, 0.0008); return this; }
  done() { const g = mergeGeometries(this.list)!; g.computeBoundingSphere(); this.list.length = 0; return g; }
}
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function grip(s: Shop, f: Finish, guard: number) {
  s.side([[-0.02, 0.045], [0.026, 0.045], [0.034, 0.02], [0.052, -0.055], [0.046, -0.066], [0.006, -0.066], [-0.002, -0.05], [-0.012, 0.0]], 0.031, f, 0.007); for (let i = 0; i < 5; i++) s.box(0.0325, 0.0022, 0.026, 0, -0.045 + i * 0.014, 0.024 - i * 0.004, RUBBER, 0.0006);
  s.box(0.011, 0.0035, guard, 0, -0.002, -0.022 - guard / 2 + 0.012, f, 0.001); s.side([[-0.012 - guard, 0.0], [-0.007 - guard, 0.0], [-0.004 - guard, 0.044], [-0.012 - guard, 0.044]], 0.011, f, 0.001); // trigger guard
  s.side([[-0.036, 0.042], [-0.028, 0.042], [-0.03, 0.02], [-0.038, 0.008], [-0.042, 0.009], [-0.036, 0.022]], 0.007, STEEL, 0.001);
}
function rifle(): Parts {
  const s = new Shop(), y = 0.09;
  s.side([[-0.2, 0.052], [-0.155, 0.04], [-0.07, 0.036], [0.105, 0.046], [0.118, 0.07], [0.105, 0.122], [-0.2, 0.122]], 0.044, STEEL, 0.004); // receiver
  s.side([[-0.165, 0.05], [-0.155, 0.012], [-0.078, 0.02], [-0.07, 0.045]], 0.036, STEEL, 0.003); // magazine well
  s.box(0.004, 0.022, 0.07, 0.0225, 0.095, -0.055, BLACK, 0.001); for (const [z, h] of [[-0.14, 0.062], [0.03, 0.06], [0.085, 0.07]]) s.pin(0.0035, 0, h, z, 0.047, BLACK); s.box(0.006, 0.006, 0.024, -0.024, 0.062, 0.0, BLACK); // port, pins, selector
  s.side([[-0.485, 0.066], [-0.46, 0.058], [-0.2, 0.052], [-0.2, 0.122], [-0.485, 0.118]], 0.05, OLIVE, 0.007); // handguard
  for (let i = 0; i < 6; i++) { s.side([[-0.44 + i * 0.038, 0.083], [-0.424 + i * 0.038, 0.083], [-0.415 + i * 0.038, 0.101], [-0.431 + i * 0.038, 0.101]], 0.0512, BLACK, 0.0005); }
  s.rail(-0.475, 0.1, 0.129); s.tube(0.0085, -0.485, -0.61, y, STEEL); s.tube(0.013, -0.606, -0.668, y, BLACK, 0.0125, 0, 10); for (const z of [-0.625, -0.642, -0.657]) s.box(0.0275, 0.006, 0.006, 0, y, z, RUBBER, 0.0005);
  s.tube(0.0145, 0.105, 0.2, y - 0.005, BLACK); s.side([[0.14, 0.108], [0.3, 0.114], [0.345, 0.106], [0.352, -0.012], [0.338, -0.022], [0.318, -0.014], [0.29, 0.03], [0.17, 0.058], [0.14, 0.066]], 0.036, OLIVE, 0.007); s.side([[0.35, 0.106], [0.362, 0.1], [0.364, -0.014], [0.35, -0.022]], 0.038, RUBBER, 0.004); s.side([[0.19, 0.074], [0.27, 0.052], [0.285, 0.086], [0.19, 0.092]], 0.0365, POLY, 0.001);
  grip(s, POLY, 0.05);
  // reflex sight: hood, lens rim and mount
  s.box(0.026, 0.012, 0.062, 0, 0.138, -0.045, BLACK); s.ring(0.0165, 0.0032, 0.1665, -0.055, 0.05, BLACK); s.box(0.03, 0.012, 0.05, 0, 0.1465, -0.055, BLACK, 0.003); s.pin(0.0062, 0.021, 0.157, -0.05, 0.012, BLACK);
  s.side([[-0.468, 0.132], [-0.456, 0.132], [-0.456, 0.146], [-0.463, 0.146]], 0.012, BLACK, 0.001); // folded front sight
  const body = s.done();
  s.side([[-0.152, 0.03], [-0.084, 0.034], [-0.082, -0.03], [-0.09, -0.085], [-0.106, -0.135], [-0.166, -0.117], [-0.156, -0.075], [-0.151, -0.025]], 0.0265, POLY, 0.003); s.side([[-0.102, -0.128], [-0.105, -0.143], [-0.172, -0.123], [-0.166, -0.11]], 0.031, BLACK, 0.002); for (let i = 0; i < 4; i++) s.box(0.0275, 0.003, 0.05, 0, -0.02 - i * 0.024, -0.118 - i * i * 0.0014, BLACK, 0.0006);
  const mag = s.done(); s.box(0.003, 0.016, 0.055, 0.0238, 0.096, -0.055, STEEL, 0.001); s.box(0.018, 0.008, 0.012, -0.03, 0.108, -0.06, BLACK, 0.002);
  return pack(body, mag, s.done(), { muzzle: v(0, y, -0.672), support: v(0, 0.072, -0.34), sight: v(0, 0.1665, -0.03), eject: v(0.028, 0.098, -0.05), mag: v(0, -0.06, -0.125), bolt: v(-0.036, 0.108, -0.06), butt: v(0, 0.06, 0.362), travel: 0.055, length: 1.03 });
}
function marksman(): Parts {
  const s = new Shop(), y = 0.088;
  s.side([[-0.22, 0.05], [-0.1, 0.036], [0.11, 0.044], [0.13, 0.07], [0.11, 0.118], [-0.22, 0.118]], 0.046, STEEL, 0.004); s.box(0.004, 0.022, 0.085, 0.0235, 0.094, -0.075, BLACK, 0.001); for (const z of [-0.17, 0.02, 0.09]) s.pin(0.0035, 0, 0.06, z, 0.049, BLACK);
  s.side([[-0.6, 0.066], [-0.57, 0.056], [-0.22, 0.046], [-0.22, 0.118], [-0.6, 0.112]], 0.047, TAN, 0.008); for (let i = 0; i < 9; i++) s.box(0.0482, 0.008, 0.021, 0, 0.09, -0.565 + i * 0.038, BLACK, 0.0008);
  s.tube(0.0105, -0.6, -0.8, y, STEEL, 0.009); s.tube(0.0145, -0.795, -0.86, y, BLACK, 0.0135, 0, 10); for (const z of [-0.815, -0.832, -0.849]) s.box(0.031, 0.006, 0.007, 0, y, z, RUBBER, 0.0005); s.rail(-0.24, 0.11, 0.125);
  s.side([[0.11, 0.112], [0.2, 0.116], [0.38, 0.11], [0.388, -0.02], [0.366, -0.026], [0.32, 0.0], [0.24, 0.03], [0.15, 0.046], [0.11, 0.05]], 0.04, TAN, 0.008); s.side([[0.386, 0.11], [0.404, 0.102], [0.404, -0.018], [0.386, -0.026]], 0.042, RUBBER, 0.004); s.side([[0.17, 0.112], [0.335, 0.108], [0.33, 0.136], [0.18, 0.138]], 0.032, POLY, 0.007); // cheek rest
  grip(s, POLY, 0.05);
  s.tube(0.0155, -0.2, 0.09, 0.178, BLACK, 0.0155, 0, 18); s.tube(0.0155, -0.2, -0.245, 0.178, BLACK, 0.026, 0, 18); s.tube(0.026, -0.245, -0.31, 0.178, BLACK, 0.026, 0, 18); s.tube(0.0225, 0.075, 0.135, 0.178, BLACK, 0.021, 0, 18); s.tube(0.0235, -0.3115, -0.3125, 0.178, GLASS, 0.0235, 0, 18); s.tube(0.0185, 0.1345, 0.1365, 0.178, GLASS, 0.0185, 0, 18);
  s.tube(0.011, -0.065, -0.045, 0.178, BLACK, 0.011, 0.024); s.pin(0.0105, 0.022, 0.178, -0.05, 0.018, BLACK); s.box(0.018, 0.018, 0.018, 0, 0.2, -0.05, BLACK, 0.004); for (const z of [-0.14, 0.03]) { s.box(0.026, 0.04, 0.022, 0, 0.144, z, BLACK, 0.003); s.ring(0.0155, 0.005, 0.178, z, 0.02, BLACK); }
  for (const x of [-0.017, 0.017]) { s.tube(0.0055, -0.545, -0.36, 0.044, STEEL, 0.0045, x, 8); s.box(0.012, 0.012, 0.014, x, 0.044, -0.355, RUBBER); } s.box(0.046, 0.014, 0.024, 0, 0.053, -0.55, BLACK, 0.003); // folded bipod
  const body = s.done(); s.side([[-0.152, 0.036], [-0.072, 0.036], [-0.068, -0.062], [-0.078, -0.072], [-0.152, -0.056]], 0.029, BLACK, 0.003); s.side([[-0.068, -0.058], [-0.076, -0.078], [-0.156, -0.06], [-0.154, -0.046]], 0.032, POLY, 0.002);
  const mag = s.done(); s.box(0.003, 0.016, 0.07, 0.0248, 0.095, -0.075, STEEL, 0.001); s.pin(0.0045, 0.038, 0.095, -0.045, 0.03, STEEL); s.pin(0.0085, 0.055, 0.095, -0.045, 0.012, BLACK);
  return pack(body, mag, s.done(), { muzzle: v(0, y, -0.864), support: v(0, 0.066, -0.36), sight: v(0, 0.178, 0.14), eject: v(0.028, 0.097, -0.07), mag: v(0, -0.02, -0.112), bolt: v(0.055, 0.095, -0.045), butt: v(0, 0.055, 0.404), travel: 0.075, length: 1.26 });
}
function sidearm(): Parts {
  const s = new Shop(), y = 0.066;
  s.side([[-0.125, 0.038], [0.03, 0.036], [0.05, 0.044], [0.046, 0.05], [-0.128, 0.05]], 0.025, POLY, 0.003); s.side([[-0.026, 0.04], [0.036, 0.04], [0.037, 0.02], [0.052, -0.064], [0.048, -0.07], [0.0, -0.07], [-0.004, -0.062], [-0.016, 0.0]], 0.029, POLY, 0.006); for (let i = 0; i < 6; i++) s.box(0.0302, 0.002, 0.024, 0, -0.052 + i * 0.012, 0.025 - i * 0.0026, RUBBER, 0.0005);
  s.box(0.01, 0.0035, 0.048, 0, 0.004, -0.046, POLY, 0.001); s.side([[-0.074, 0.003], [-0.068, 0.003], [-0.062, 0.04], [-0.07, 0.04]], 0.01, POLY, 0.001); s.side([[-0.044, 0.038], [-0.037, 0.038], [-0.039, 0.02], [-0.046, 0.011], [-0.049, 0.012], [-0.044, 0.022]], 0.006, BLACK, 0.001); s.tube(0.0055, -0.128, -0.137, y, STEEL); s.box(0.012, 0.007, 0.03, 0, 0.034, -0.1, BLACK, 0.001);
  const body = s.done(); s.side([[0.003, -0.066], [0.05, -0.066], [0.053, -0.078], [-0.002, -0.078]], 0.03, BLACK, 0.002); s.side([[0.004, -0.06], [0.044, -0.06], [0.03, 0.03], [-0.01, 0.03]], 0.02, STEEL, 0.002);
  const mag = s.done(); s.side([[-0.132, 0.05], [0.05, 0.05], [0.052, 0.074], [0.046, 0.083], [-0.126, 0.083], [-0.133, 0.076]], 0.026, STEEL, 0.004); for (let i = 0; i < 5; i++) s.side([[0.012 + i * 0.007, 0.054], [0.0145 + i * 0.007, 0.054], [0.0165 + i * 0.007, 0.079], [0.014 + i * 0.007, 0.079]], 0.0268, BLACK, 0.0002); s.box(0.0268, 0.011, 0.028, 0.0004, 0.074, -0.03, BLACK, 0.0005);
  s.box(0.0035, 0.007, 0.006, 0, 0.0865, -0.12, BLACK, 0.0005); s.box(0.002, 0.0025, 0.0065, 0, 0.0885, -0.1172, WHITE, 0.0004); for (const x of [-0.0062, 0.0062]) s.box(0.0068, 0.007, 0.007, x, 0.0865, 0.04, BLACK, 0.0006);
  return pack(body, mag, s.done(), { muzzle: v(0, y, -0.14), support: v(-0.004, -0.01, -0.012), sight: v(0, 0.0895, 0.044), eject: v(0.016, 0.076, -0.03), mag: v(0, -0.07, 0.026), bolt: v(0, 0.066, 0.03), butt: v(0, 0.02, 0.05), travel: 0.034, length: 0.19 });
}
function pack(body: THREE.BufferGeometry, mag: THREE.BufferGeometry, bolt: THREE.BufferGeometry, points: WeaponPoints): Parts { return { body, mag, bolt, points, whole: mergeGeometries([body, mag, bolt])! }; }

const cache = new Map<WeaponId, Parts>(); let shared: THREE.MeshStandardMaterial | null = null;
/** Geometry is made once per weapon and lives as long as the page: missions and the menu reuse it. */
export const weaponParts = (id: WeaponId) => { let p = cache.get(id); if (!p) cache.set(id, (p = id === 'rifle' ? rifle() : id === 'marksman' ? marksman() : sidearm())); return p; };
export function weaponMaterial() {
  if (shared) return shared; const m = (shared = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 0.9 }));
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aSurf; varying vec2 vSurf; varying vec3 vOwn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vSurf = aSurf; vOwn = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vSurf; varying vec3 vOwn; float hsh( vec3 p ) { return fract( sin( dot( p, vec3( 12.9898, 78.233, 37.719 ) ) ) * 43758.5453 ); }
      float grain( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( mix( hsh( i ), hsh( i + vec3( 1, 0, 0 ) ), f.x ), mix( hsh( i + vec3( 0, 1, 0 ) ), hsh( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( hsh( i + vec3( 0, 0, 1 ) ), hsh( i + vec3( 1, 0, 1 ) ), f.x ), mix( hsh( i + vec3( 0, 1, 1 ) ), hsh( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n float gFine = grain( vOwn * 900.0 ), gWear = grain( vOwn * 42.0 ) * 0.6 + grain( vOwn * 130.0 ) * 0.4; diffuseColor.rgb *= 0.86 + gFine * 0.18 + ( gWear - 0.5 ) * 0.22; diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.3, 0.26, 0.2 ), smoothstep( 0.62, 0.9, gWear ) * 0.22 );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( vSurf.x + ( gWear - 0.5 ) * 0.22, 0.05, 1.0 );').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;');
  };
  m.customProgramCacheKey = () => 'tlf-weapon'; return m;
}

let near: THREE.MeshStandardMaterial | null = null;
/** The same surface for the weapon in the player's own hands. */
const viewMaterial = () => { if (near) return near; const w = weaponMaterial(), m = w.clone(); m.onBeforeCompile = w.onBeforeCompile; m.customProgramCacheKey = w.customProgramCacheKey; return (near = closeUp(m)); };

let ghost: THREE.Material | null = null; const ghostMaterial = () => (ghost ??= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));

/** One weapon in somebody's hands. `simple` draws it in a single call, without moving parts. */
export class WeaponModel {
  readonly root = new THREE.Group(); readonly points: WeaponPoints; private readonly mag: THREE.Mesh | null = null; private readonly bolt: THREE.Mesh | null = null; private recoil = 0;
  constructor(readonly id: WeaponId, simple = false, /** In the player's own hands. */ own = false) {
    const p = weaponParts(id); this.points = p.points; const add = (g: THREE.BufferGeometry) => { const m = new THREE.Mesh(g, own ? viewMaterial() : weaponMaterial()); m.castShadow = !own; m.receiveShadow = true; this.root.add(m); return m; };
    if (simple) add(p.whole); else { add(p.body); this.mag = add(p.mag); this.bolt = add(p.bolt); }
  }
  /** Draws only the shadow, for a body that the first-person camera sits inside. */
  setGhost(g: boolean) { const m = g ? ghostMaterial() : weaponMaterial(); this.root.children.forEach((c) => { (c as THREE.Mesh).material = m; }); }
  fired() { this.recoil = 1; }
  /** `mag` is the offset of the magazine (null while it is out of sight), `pull` how far the action is drawn, `open` whether it is locked back. */
  update(dt: number, mag: THREE.Vector3 | null, pull: number, open: boolean) {
    this.recoil = Math.max(0, this.recoil - dt * 14); if (!this.mag || !this.bolt) return;
    this.mag.visible = mag !== null; if (mag) this.mag.position.copy(mag); this.bolt.position.z = Math.max(this.recoil, pull, open ? 0.8 : 0) * this.points.travel;
  }
  dispose() { this.root.removeFromParent(); }
}

/** A spent case, shared by the pooled effect. */
export function caseGeometry() { const s = new Shop(); s.tube(0.0045, -0.015, 0.012, 0, BRASS, 0.0045, 0, 8); return s.done(); }
