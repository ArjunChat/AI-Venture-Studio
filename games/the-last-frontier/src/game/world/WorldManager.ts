import * as THREE from 'three';
import type { SettingsQuality } from '../../store/settingsStore';
import { loadGLTF, setAnisotropy } from '../core/assets';
import { applyEnvironment, createSky } from './Environment';
import { Lighting } from './Lighting';
import { createStructureMaterials, signTexture } from './materials';
import type { WorldLayout } from './structures';
import { createTerrainMaterial, createTerrainMeshes } from './Terrain';
import type { TerrainData } from './terrainData';
import { Vegetation } from './Vegetation';
import { Weather } from './Weather';
import { renderMapCanvas } from '../map/MapManager';

/** Assembles everything visible in the Silent Valley from the shared layout data. */
export class WorldManager {
  readonly group = new THREE.Group();
  readonly vegetation = new Vegetation();
  readonly lighting: Lighting; readonly weather: Weather; readonly sky: THREE.Mesh;
  private flag!: THREE.Mesh; private brazier!: THREE.PointLight;

  constructor(private terrain: TerrainData, private layout: WorldLayout, private quality: SettingsQuality, shadows: boolean) {
    setAnisotropy(quality === 'high' ? 8 : quality === 'medium' ? 4 : 1);
    this.lighting = new Lighting(quality, shadows); this.weather = new Weather(terrain, quality === 'low' ? 0.25 : 1); this.sky = createSky(quality === 'low');
    this.group.add(this.sky, this.lighting.group, this.weather.group, this.vegetation.group);
  }
  async load(renderer: THREE.WebGLRenderer, scene: THREE.Scene, progress: (f: number, label: string) => void) {
    progress(0.12, 'Reading sky and light'); await applyEnvironment(renderer, scene, this.sky);
    progress(0.24, 'Raising the mountains'); this.group.add(createTerrainMeshes(this.terrain, await createTerrainMaterial(this.quality)));
    progress(0.45, 'Building the outpost'); await this.buildStructures();
    progress(0.6, 'Placing equipment'); await this.buildProps();
    progress(0.74, 'Planting the deodar forest'); await this.vegetation.build(this.terrain, this.layout.trees, this.quality, renderer);
  }
  private async buildStructures() {
    const mats = await createStructureMaterials(), map = new THREE.CanvasTexture(renderMapCanvas(this.terrain, this.layout, 768)); map.colorSpace = THREE.SRGBColorSpace; mats.mapboard.map = map;
    for (const { cluster, mat, geometry } of this.layout.builder.geometries()) {
      const m = new THREE.Mesh(geometry, mats[mat]); m.name = `${cluster}:${mat}`; m.receiveShadow = true; m.castShadow = mat !== 'glass' && mat !== 'lamp' && mat !== 'rope'; m.matrixAutoUpdate = false; this.group.add(m);
    }
    await document.fonts?.ready;
    for (const s of this.layout.builder.signs) { const m = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), s.style === 'terminal' ? new THREE.MeshBasicMaterial({ map: signTexture(s.text, s.style, s.w, s.h) }) : new THREE.MeshStandardMaterial({ map: signTexture(s.text, s.style, s.w, s.h), roughness: 0.85 })); m.applyMatrix4(s.matrix); m.receiveShadow = true; this.group.add(m); }
    const pts: number[] = []; // cables, fence strands and guy lines
    for (const w of this.layout.wires) { const n = Math.max(2, Math.min(14, Math.ceil(w.a.distanceTo(w.b) / 3))); let p = w.a; for (let i = 1; i <= n; i++) { const f = i / n, q = w.a.clone().lerp(w.b, f); q.y -= Math.sin(f * Math.PI) * w.sag; pts.push(p.x, p.y, p.z, q.x, q.y, q.z); p = q; } }
    this.group.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), new THREE.LineBasicMaterial({ color: 0x23211f })));
    const t = this.terrain, L = this.lighting, y = (x: number, z: number) => t.heightAt(x, z);
    L.addLamp(-20, y(-20, 62) + 2.7, 62, 0xffd9a8, 16, 11); L.addLamp(111, y(111, -106) + 2.7, -105.4, 0xcfe4ff, 26, 13); this.brazier = L.addLamp(this.weather.brazier.x, this.weather.brazier.y + 0.5, this.weather.brazier.z, 0xff8a3c, 14, 12); L.addLamp(-44.6, y(-45, -43) + 1.1, -44.6, 0xff9a50, 5, 7);
    this.buildFlag(y(-7.5, 50));
  }
  private buildFlag(gy: number) { // original task-force pennant
    const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d')!; g.fillStyle = '#27343a'; g.fillRect(0, 0, 512, 320); g.fillStyle = '#c98a3a'; g.fillRect(0, 262, 512, 22);
    g.fillStyle = '#e8e0cc'; g.beginPath(); g.moveTo(120, 232); g.lineTo(226, 70); g.lineTo(276, 148); g.lineTo(308, 104); g.lineTo(392, 232); g.closePath(); g.fill(); g.fillStyle = '#27343a'; g.beginPath(); g.moveTo(226, 112); g.lineTo(196, 158); g.lineTo(224, 146); g.lineTo(236, 162); g.lineTo(250, 148); g.closePath(); g.fill();
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; this.flag = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5, 18, 6).translate(1.2, 0, 0), new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.9 })); this.flag.position.set(-7.5, gy + 8.9, 50); this.flag.castShadow = true; this.group.add(this.flag);
  }
  private async buildProps() {
    const byModel = new Map<string, THREE.Matrix4[]>(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const add = (model: string, m: THREE.Matrix4) => (byModel.get(model) ?? byModel.set(model, []).get(model)!).push(m);
    const region = (o: { model: string; x: number; z: number }) => `${o.model}@${Math.floor(o.x / 80)},${Math.floor(o.z / 80)}`; // split for frustum culling
    for (const p of this.layout.props) add(region(p), new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.gy, p.z), q.setFromEuler(e.set(p.tilt ?? 0, p.yaw ?? 0, 0, 'YXZ')), new THREE.Vector3().setScalar(p.scale ?? 1)));
    for (const r of this.layout.rocks) add(region(r), new THREE.Matrix4().compose(new THREE.Vector3(r.x, r.y - 0.02 * r.s, r.z), q.setFromEuler(e.set(r.tilt, r.yaw, 0, 'YXZ')), new THREE.Vector3().setScalar(r.s)));
    await Promise.all([...byModel].map(async ([model, list]) => {
      const { scene } = await loadGLTF(`models/${model.split('@')[0]}.glb`); scene.updateMatrixWorld(true);
      scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; const im = new THREE.InstancedMesh(o.geometry, o.material, list.length); list.forEach((m, i) => im.setMatrixAt(i, m.clone().multiply(o.matrixWorld))); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.name = model; this.group.add(im); });
    }));
  }
  update(dt: number, cam: THREE.Vector3, focus: THREE.Vector3) {
    this.weather.update(dt, cam, cam); this.vegetation.update(cam, dt); this.lighting.update(focus);
    const T = performance.now() / 1000; if (this.brazier) this.brazier.intensity = 12 + Math.sin(T * 11) * 2 + Math.sin(T * 23.7) * 2;
    if (this.flag) { const p = this.flag.geometry.getAttribute('position'); for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, Math.sin(x * 2.6 - T * 5) * 0.13 * x); } p.needsUpdate = true; this.flag.geometry.computeVertexNormals(); this.flag.rotation.y = -0.35 + Math.sin(T * 0.3) * 0.15; }
  }
}
