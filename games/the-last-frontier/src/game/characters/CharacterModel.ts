import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadGLTF } from '../core/assets';
import { createMaterials, type MaterialSet } from './CharacterMaterials';
import { partsFor, type Customization } from './Customization';

/** Looks that belong to the person rather than to the outfit. */
const LOOK: Record<string, { brow: string; lash: string; hair: string }> = {
  aditya: { brow: '009', lash: '01', hair: 'short02' }, nandita: { brow: '012', lash: '04', hair: 'bun' }, rohan: { brow: '009', lash: '01', hair: 'short04' },
  vikram: { brow: '011', lash: '01', hair: 'short04' }, sentry: { brow: '009', lash: '01', hair: 'short04' }, elder: { brow: '011', lash: '01', hair: 'short04' }, signaller: { brow: '009', lash: '01', hair: 'short04' },
  dar: { brow: '009', lash: '01', hair: 'short04' }, karan: { brow: '009', lash: '01', hair: 'short02' }, pema: { brow: '012', lash: '04', hair: 'bun' }, gonbo: { brow: '011', lash: '01', hair: 'short04' },
  pant: { brow: '011', lash: '01', hair: 'short02' }, sarita: { brow: '012', lash: '04', hair: 'bun' }, joshi: { brow: '009', lash: '01', hair: 'short02' }, sanyal: { brow: '012', lash: '04', hair: 'bun' }, suri: { brow: '009', lash: '01', hair: 'short02' }, meher: { brow: '012', lash: '04', hair: 'bun' },
  arvind: { brow: '009', lash: '01', hair: 'short04' }, lepcha: { brow: '011', lash: '01', hair: 'short04' }, tara: { brow: '012', lash: '04', hair: 'bun' }, padma: { brow: '012', lash: '04', hair: 'bun' }, balbir: { brow: '011', lash: '01', hair: 'short04' }, karim: { brow: '011', lash: '01', hair: 'short02' },
};
export interface Body { ankle: number; refAnkle: number; leg: number; eye: number; height: number; grey: number }
/** Room a person takes up in any pose, lying down included, about the middle of the body. */ const REACH = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7);
const FAR_DROP = new Set(['brows', 'lashes', 'teeth', 'eyes', 'patch', 'mous']);

/** The part of a jacket that moves with the arms. */
const sleeveCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
function sleeves(g: THREE.BufferGeometry, sk: THREE.Skeleton) {
  let out = sleeveCache.get(g); if (out) return out; const arm = sk.bones.map((b) => /(UpperArm|Forearm|Hand|Finger)/.test(b.name)), si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight'), idx = g.index!, keep: number[] = [];
  const on = (v: number) => { let w = 0; for (let k = 0; k < 4; k++) if (arm[si.getComponent(v, k)]) w += sw.getComponent(v, k); return w > 0.55; };
  for (let i = 0; i < idx.count; i += 3) { const [a, b, c] = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]; if (on(a) && on(b) && on(c)) keep.push(a, b, c); }
  out = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) out.setAttribute(k, g.getAttribute(k)); out.setIndex(keep); sleeveCache.set(g, out); return out;
}

/** One assembled person: a shared skeleton, the parts an outfit calls for, and two levels of detail. */
export class CharacterModel {
  readonly scene: THREE.Object3D; readonly skeleton: THREE.Skeleton; readonly body: Body;
  readonly bones = new Map<string, THREE.Bone>();
  readonly faces: THREE.SkinnedMesh[] = [];
  private readonly source = new Map<string, THREE.SkinnedMesh>();
  private near: THREE.SkinnedMesh[] = []; private far: THREE.SkinnedMesh[] = []; private merged: THREE.BufferGeometry[] = [];
  private mats: MaterialSet | null = null; private hidden = false; private lod = 0; private ticket = 0; private disposed = false;

  private constructor(readonly model: string, root: THREE.Object3D, private detail: 'low' | 'full', private readonly armsOnly = false) {
    this.scene = root; let shared: THREE.Skeleton | null = null; const meshes: THREE.SkinnedMesh[] = [];
    this.body = root.getObjectByName('person')!.userData as Body;
    root.traverse((o) => { if (o.name.startsWith('b_')) this.bones.set(o.name, o as THREE.Bone); // the root is animated but skins nothing, so the loader leaves it a plain node
      if (o instanceof THREE.SkinnedMesh) meshes.push(o); });
    for (const m of meshes) { // every part follows one skeleton, so its matrices upload once per frame
      if (shared) m.bind(shared, m.bindMatrix); else shared = m.skeleton;
      m.frustumCulled = false; this.source.set(m.name, m); m.removeFromParent();
    }
    this.skeleton = shared!;
  }
  static async load(model: string, outfit: Partial<Customization>, detail: 'low' | 'full' = 'full') {
    const m = new CharacterModel(model, cloneSkinned((await loadGLTF(`characters/${model}.glb`)).scene), detail); await m.dress(outfit); return m;
  }

  /** Sleeves, hands and gloves on the same skeleton, for the first-person view. */
  static async loadArms(model: string, outfit: Partial<Customization>, detail: 'low' | 'full' = 'full') {
    const m = new CharacterModel(model, cloneSkinned((await loadGLTF(`characters/${model}.glb`)).scene), detail, true); await m.dress(outfit); return m;
  }

  /** Applies an outfit. Safe to call repeatedly; the newest call wins. */
  async dress(outfit: Partial<Customization>) {
    const ticket = ++this.ticket, look = LOOK[this.model], all = partsFor(this.model, outfit), body = this.armsOnly ? ['uniform', 'hands'] : all.body, gear = this.armsOnly ? all.gear.filter((n) => /^gloves/.test(n)) : all.gear, head = this.source.get('head')!;
    const mats = await createMaterials(head.material as THREE.MeshStandardMaterial, look.brow, look.lash, look.hair, this.body.grey, outfit, this.detail);
    if (ticket !== this.ticket || this.disposed) { mats.all.forEach((m) => m.dispose()); return; }
    this.clear(); this.mats = mats; this.faces.length = 0;
    const add = (src: THREE.SkinnedMesh, list: THREE.SkinnedMesh[], geometry = src.geometry) => {
      const m = new THREE.SkinnedMesh(geometry, mats.of(src.name)); m.name = src.name; m.bind(this.skeleton, src.bindMatrix); m.bindMode = src.bindMode;
      m.castShadow = !/^(brows|lashes|eyes|teeth|patch|mous)/.test(src.name); m.receiveShadow = !/^(lashes)/.test(src.name); m.position.copy(src.position); m.quaternion.copy(src.quaternion); m.scale.copy(src.scale);
      // whoever is out of view costs nothing; the player's own arms are placed by hand and always drawn
      if (this.armsOnly) m.frustumCulled = false; else { m.updateMatrix(); m.boundingSphere = REACH.clone().applyMatrix4(m.matrix.clone().invert()); }
      if (src.morphTargetInfluences && geometry.morphAttributes.position) { m.morphTargetDictionary = src.morphTargetDictionary; m.morphTargetInfluences = src.morphTargetInfluences.map(() => 0); if (list === this.near) this.faces.push(m); }
      this.holder.add(m); list.push(m); return m;
    };
    for (const n of body) { const s = this.source.get(n); if (!s) continue; add(s, this.near, this.armsOnly && n === 'uniform' ? sleeves(s.geometry, this.skeleton) : s.geometry); if (!this.armsOnly && !FAR_DROP.has(n)) add(this.source.get(`${n}_lod1`) ?? s, this.far); }
    for (const [suffix, list] of [['', this.near], ['_lod1', this.far]] as const) {
      const parts = gear.map((n) => this.source.get(n + suffix)).filter((x): x is THREE.SkinnedMesh => !!x); if (!parts.length || (this.armsOnly && suffix)) continue;
      const g = mergeGeometries(parts.map((p) => p.geometry)); this.merged.push(g); add(parts[0], list, g).name = `gear${suffix}`;
    }
    this.applyVisibility();
  }
  private get holder() { return this.scene.getObjectByName('person')!; }
  private clear() { for (const m of [...this.near, ...this.far]) m.removeFromParent(); this.near = []; this.far = []; this.merged.forEach((g) => g.dispose()); this.merged = []; this.mats?.all.forEach((m) => m.dispose()); }
  private applyVisibility() {
    for (const m of this.near) m.visible = this.lod === 0; for (const m of this.far) m.visible = this.lod === 1;
    for (const m of this.mats?.all ?? []) { m.colorWrite = !this.hidden; m.depthWrite = !this.hidden && !m.transparent; }
  }
  setLod(l: 0 | 1) { if (l !== this.lod) { this.lod = l; this.applyVisibility(); } }
  get level() { return this.lod; }
  /** In first person the body stays in the world as a shadow only. */
  setHidden(h: boolean) { if (h !== this.hidden) { this.hidden = h; this.applyVisibility(); } }
  get stats() { const t = (l: THREE.SkinnedMesh[]) => l.reduce((n, m) => n + m.geometry.index!.count / 3, 0); return { near: t(this.near), far: t(this.far), draws: this.near.length, farDraws: this.far.length }; }
  get materials(): readonly THREE.Material[] { return this.mats?.all ?? []; }
  partNames() { return this.near.map((m) => m.name); }
  dispose() { this.disposed = true; this.clear(); this.skeleton.dispose(); this.scene.removeFromParent(); }
}
