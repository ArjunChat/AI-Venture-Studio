import * as THREE from 'three';
import type { SettingsQuality } from '../../store/settingsStore';
import { loadGLTF, setAnisotropy } from '../core/assets';
import { type Air, between, breathe, DAYLIGHT } from './atmosphere';
import { applyEnvironment, createSky, paintSky } from './Environment';
import { Lighting } from './Lighting';
import { QUALITY, type QualityProfile } from './quality';
import type { MissionPackage } from '../missions/MissionPackage';
import { createStructureMaterials, signTexture } from './materials';
import { neighbours } from './neighbours';
import { StructureBuilder, type DoorDef } from './StructureBuilder';
import { createTerrainMaterial, createTerrainMeshes } from './Terrain';
import type { Level, Rect } from './Level';
import { Vegetation } from './Vegetation';
import { Weather } from './Weather';
import { renderMapCanvas } from '../map/MapManager';

/** Lamps that burn at the same time where a level has more. */ const LIGHTS = 7;
/** Assembles everything visible in a level from its definition. */
export class WorldManager {
  readonly group = new THREE.Group();
  readonly vegetation = new Vegetation();
  readonly lighting: Lighting; readonly weather: Weather; readonly sky: THREE.Mesh;
  private readonly profile: QualityProfile; private readonly hours: readonly [Air, Air]; private hour = 0; private shown = -1; /** How far the light has moved on, 0 to 1. The world follows slowly. */ towards = 0; private stage: { renderer: THREE.WebGLRenderer; scene: THREE.Scene } | null = null; private culled: { o: THREE.Object3D; of?: string; x: number; z: number; range: number }[] = []; private cullIn = 0; private flag?: THREE.Mesh; private brazier?: THREE.PointLight; private readonly terrain; private readonly layout; private readonly leaves = new Map<string, THREE.Group>();

  constructor(readonly level: Level, quality: SettingsQuality, shadows: boolean, /** What the mission itself has put there. */ readonly dress?: MissionPackage['dress']) {
    this.terrain = level.terrain; this.layout = level.layout;
    const Q = (this.profile = QUALITY[quality]); setAnisotropy(Q.anisotropy);
    const L = level.def.light; this.hours = [L?.from ?? DAYLIGHT, L?.to ?? L?.from ?? DAYLIGHT]; this.lighting = new Lighting(Q, shadows); this.weather = new Weather(level, Q.particles); this.sky = createSky(Q.shaderPrecisionClouds);
    this.group.add(this.sky, this.lighting.group, this.weather.group, this.vegetation.group);
  }
  /** How far inside the hill the viewer is. */ deep = 0; private sunk = 0;
  /** Shows the hour at once, as after loading. */
  setHour(t: number) { this.towards = this.hour = t; this.light(); }
  /** Redrawn in small steps, so the shadows do not creep with every frame. */
  private light() { const h = Math.round(this.hour * 240) / 240, u = this.level.def.under, k = Math.round(this.deep * 60) / 60; if ((h === this.shown && k === this.sunk) || !this.stage) return; this.shown = h; this.sunk = k; const open = between(...this.hours, h), a = u && k ? between(open, u.light, k) : open; breathe(a); paintSky(this.sky, a); this.weather.falling?.tint(a.sky.low, 0.55); this.lighting.set(a); this.stage.scene.environmentIntensity = a.environment; this.stage.renderer.toneMappingExposure = a.exposure; }
  async load(renderer: THREE.WebGLRenderer, scene: THREE.Scene, progress: (f: number, label: string) => void) {
    progress(0.12, 'Reading sky and light'); this.stage = { renderer, scene }; this.setHour(this.towards); await applyEnvironment(renderer, scene, this.sky, this.level.def.light?.picture, this.level.def.light?.turn);
    progress(0.24, 'Raising the mountains'); this.group.add(createTerrainMeshes(this.terrain, await createTerrainMaterial(this.profile, this.level.def.ground)));
    progress(0.45, this.level.def.loading?.[0] ?? 'Building the outpost'); await this.buildStructures();
    progress(0.6, 'Placing equipment'); await this.buildProps();
    progress(0.74, this.level.def.loading?.[1] ?? 'Planting the deodar forest'); await this.vegetation.build(this.terrain, this.layout.trees, this.profile, this.level.def.plants);
  }
  private async buildStructures() {
    const mats = (this.mats = await createStructureMaterials()), map = new THREE.CanvasTexture(renderMapCanvas(this.level, 768)); map.colorSpace = THREE.SRGBColorSpace; mats.mapboard.map = map;
    const own = new StructureBuilder(); this.dress?.(own, this.terrain);
    for (const { cluster, mat, geometry, size } of neighbours([...this.layout.builder.geometries(), ...own.geometries()], (m) => (mats[m] as THREE.Material).transparent)) {
      const m = new THREE.Mesh(geometry, mats[mat]); m.name = `${cluster}:${mat}`; m.receiveShadow = true; m.castShadow = mat !== 'glass' && mat !== 'lamp' && mat !== 'rope' && mat !== 'solar'; m.matrixAutoUpdate = false; this.group.add(m); const s = geometry.boundingSphere!; this.cull(m, s.center, s.radius, Math.max(2, size ?? s.radius), cluster.split('@')[1]);
    }
    for (const d of this.layout.builder.doors) this.hang(d, mats);
    await document.fonts?.ready;
    for (const s of [...this.layout.builder.signs, ...own.signs]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), s.style === 'terminal' ? new THREE.MeshBasicMaterial({ map: signTexture(s.text, s.style, s.w, s.h) }) : new THREE.MeshStandardMaterial({ map: signTexture(s.text, s.style, s.w, s.h), roughness: 0.85 })); m.applyMatrix4(s.matrix); m.receiveShadow = true; this.group.add(m); if (s.of) this.cull(m, m.position, Math.max(s.w, s.h), 2, s.of); }
    const pts: number[] = []; // cables, fence strands and guy lines
    for (const w of this.layout.wires) { const n = Math.max(2, Math.min(14, Math.ceil(w.a.distanceTo(w.b) / 3))); let p = w.a; for (let i = 1; i <= n; i++) { const f = i / n, q = w.a.clone().lerp(w.b, f); q.y -= Math.sin(f * Math.PI) * w.sag; pts.push(p.x, p.y, p.z, q.x, q.y, q.z); p = q; } }
    this.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), new THREE.LineBasicMaterial({ color: 0x23211f })));
    const cv = new Float32Array(this.layout.coils.reduce((a, c) => a + (c.p.length - 1) * 6, 0)); let ci = 0; for (const { p } of this.layout.coils) for (let i = 1; i < p.length; i++) { p[i - 1].toArray(cv, ci); p[i].toArray(cv, ci + 3); ci += 6; }
    this.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(cv, 3)), new THREE.LineBasicMaterial({ color: 0x6d6a63, transparent: true, opacity: 0.75 })));
    const t = this.terrain, L = this.lighting, y = (x: number, z: number) => t.heightAt(x, z);
    const lamps = this.level.def.dressing.lamps.map(({ at: [x, up, z], base, ...l }) => ({ ...l, x, y: y(base?.[0] ?? x, base?.[1] ?? z) + up, z })); if (lamps.length > LIGHTS || lamps.some((l) => l.of)) L.addLamps(lamps, LIGHTS); else for (const l of lamps) L.addLamp(l.x, l.y, l.z, l.color, l.power, l.reach);
    const f = this.weather.brazier; if (f) this.brazier = L.addLamp(f.x, f.y + 0.5, f.z, 0xff8a3c, 14, 12);
    const flag = this.level.def.dressing.flag; if (flag) this.buildFlag(flag[0], y(...flag), flag[1]);
  }
  /** A door leaf with its battens, handles and hinges, in the leaf's own space so it can swing. */
  private hang(d: DoorDef, mats: Awaited<ReturnType<typeof createStructureMaterials>>) {
    const b = new StructureBuilder(), steel = d.mat === 'steel', x = d.w / 2, g = new THREE.Group(), T = 0.055;
    b.box(d.mat, [d.w - 0.02, d.h - 0.03, T], [x, 0.01, 0], { solid: false });
    for (const s of [-1, 1]) {
      const z = s * (T / 2 + 0.012); for (const y of steel ? [0.14, d.h - 0.3] : [0.24, d.h / 2 - 0.05, d.h - 0.36]) b.box(d.mat, [d.w - 0.1, 0.13, 0.024], [x, y, z], { solid: false });
      if (steel) for (const k of [0.1, d.w - 0.1]) b.box('steel', [0.09, d.h - 0.3, 0.02], [k, 0.14, z], { solid: false });
      b.box('steel', [0.05, 0.2, 0.014], [d.w - 0.1, 0.94, z + s * 0.012], { solid: false }); b.box('steel', [0.13, 0.024, 0.02], [d.w - 0.14, 1.04, z + s * 0.045], { solid: false }); b.box('steel', [0.022, 0.024, 0.05], [d.w - 0.09, 1.04, z + s * 0.028], { solid: false });
    }
    for (const y of [0.22, d.h - 0.4]) b.box('steel', [0.035, 0.12, 0.09], [0.012, y, 0], { solid: false });
    for (const { mat, geometry } of b.geometries()) { const m = new THREE.Mesh(geometry, mats[mat]); m.castShadow = m.receiveShadow = true; g.add(m); }
    g.position.set(...d.hinge); g.rotation.y = d.yaw; this.group.add(g); this.leaves.set(d.id, g);
  }
  private mats: Awaited<ReturnType<typeof createStructureMaterials>> | null = null; private readonly pools: THREE.Mesh[] = [];
  /** Standing water that rises and falls. */
  setWater(list: readonly { area: Rect; y: number; deep: number }[]) {
    list.forEach((w, i) => { let m = this.pools[i]; if (!m && this.mats) { const { x0, z0, x1, z1 } = w.area, fine = x1 - x0 > 60 ? 0.07 : 0.35 /* long swell on a lake, ripples in a room */, g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), uv = g.getAttribute('uv'); for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * (x1 - x0) * fine, uv.getY(k) * (z1 - z0) * fine); m = this.pools[i] = new THREE.Mesh(g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2), this.mats.flood); m.receiveShadow = true; m.name = 'flood'; this.group.add(m); } if (m) { m.visible = w.deep > 0.01; m.position.y = w.y; } });
  }
  setDoors(list: readonly { def: { id: string }; yaw: number }[]) { for (const d of list) { const g = this.leaves.get(d.def.id); if (g) g.rotation.y = d.yaw; } }
  private buildFlag(fx: number, gy: number, fz: number) { // original task-force pennant
    const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d')!; g.fillStyle = '#27343a'; g.fillRect(0, 0, 512, 320); g.fillStyle = '#c98a3a'; g.fillRect(0, 262, 512, 22);
    g.fillStyle = '#e8e0cc'; g.beginPath(); g.moveTo(120, 232); g.lineTo(226, 70); g.lineTo(276, 148); g.lineTo(308, 104); g.lineTo(392, 232); g.closePath(); g.fill(); g.fillStyle = '#27343a'; g.beginPath(); g.moveTo(226, 112); g.lineTo(196, 158); g.lineTo(224, 146); g.lineTo(236, 162); g.lineTo(250, 148); g.closePath(); g.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; this.flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5, 18, 6).translate(1.2, 0, 0), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 })); this.flag.position.set(fx, gy + 8.9, fz); this.flag.castShadow = true; this.group.add(this.flag);
  }
  private async buildProps() {
    const byModel = new Map<string, THREE.Matrix4[]>(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const add = (model: string, m: THREE.Matrix4) => (byModel.get(model) ?? byModel.set(model, []).get(model)!).push(m);
    const region = (o: { model: string; x: number; z: number; of?: string }) => `${o.model}@${Math.floor(o.x / 80)},${Math.floor(o.z / 80)}@${o.of ?? ''}`; // split for frustum culling
    for (const p of this.layout.props) add(region(p), new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.gy, p.z), q.setFromEuler(e.set(p.tilt ?? 0, p.yaw ?? 0, 0, 'YXZ')), new THREE.Vector3().setScalar(p.scale ?? 1)));
    for (const r of this.layout.rocks) add(region(r), new THREE.Matrix4().compose(new THREE.Vector3(r.x, r.y - 0.02 * r.s, r.z), q.setFromEuler(e.set(r.tilt, r.yaw, 0, 'YXZ')), new THREE.Vector3().setScalar(r.s)));
    await Promise.all([...byModel].map(async ([model, list]) => {
      const { scene } = await loadGLTF(`models/${model.split('@')[0]}.glb`); scene.updateMatrixWorld(true);
      scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; const im = new THREE.InstancedMesh(o.geometry, o.material, list.length); list.forEach((m, i) => im.setMatrixAt(i, m.clone().multiply(o.matrixWorld))); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.name = model; this.group.add(im); o.geometry.computeBoundingSphere();
        const size = Math.max(...list.map((m) => m.getMaxScaleOnAxis())) * o.geometry.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis(); this.cull(im, im.boundingSphere!.center, im.boundingSphere!.radius, size, model.split('@')[2]); });
    }));
  }
  /** Objects that have been taken, by the name the player uses them under. */ readonly gone = new Set<string>();
  /** Registers a static mesh for size-based distance culling. */
  private cull(o: THREE.Object3D, c: THREE.Vector3, spread: number, size: number, of?: string) { this.culled.push({ o, of, x: c.x, z: c.z, range: spread + size * this.profile.objectRange }); }
  update(dt: number, cam: THREE.Vector3, focus: THREE.Vector3) {
    const u = this.level.def.under; if (u) { const k = u.at(cam.x, cam.z); if (k !== this.deep) { this.deep = k; this.light(); } }
    if (this.hour !== this.towards) { const step = dt / 420; this.hour += Math.max(-step, Math.min(step, this.towards - this.hour)); this.light(); }
    if ((this.cullIn -= dt) <= 0) { this.cullIn = 0.25; for (const c of this.culled) c.o.visible = !(c.of && this.gone.has(c.of)) && Math.hypot(c.x - cam.x, c.z - cam.z) < c.range; }
    this.weather.group.visible = this.deep < 0.6; this.weather.update(dt, cam, cam, this.gone); this.vegetation.update(cam, dt); this.lighting.update(focus, cam, this.gone, dt);
    const T = performance.now() / 1000; if (this.brazier) this.brazier.intensity = 12 + Math.sin(T * 11) * 2 + Math.sin(T * 23.7) * 2;
    if (this.flag) { const p = this.flag.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x * 2.6 - T * 5) * 0.13 * x); } p.needsUpdate = true; this.flag.geometry.computeVertexNormals(); this.flag.rotation.y = -0.35 + Math.sin(T * 0.3) * 0.15; }
  }
  /** Takes the level out of the scene and frees its graphics memory. Pictures and models shared with the next level are sent to the graphics card again when they are drawn. */
  dispose() { this.group.removeFromParent(); release(this.group); }
}
/** Frees everything below an object: shapes, materials, their pictures, instance data and shadow maps. */
function release(root: THREE.Object3D) {
  const materials = new Set<THREE.Material>();
  root.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points) { o.geometry.dispose(); for (const m of [o.material, o.customDepthMaterial].flat()) if (m) materials.add(m as THREE.Material); }
    if (o instanceof THREE.Sprite) materials.add(o.material); if (o instanceof THREE.InstancedMesh) o.dispose(); if (o instanceof THREE.Light) o.dispose();
  });
  for (const m of materials) { for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose(); if (m instanceof THREE.ShaderMaterial) for (const u of Object.values(m.uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose(); m.dispose(); }
}
