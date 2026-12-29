import * as THREE from 'three';
import { mulberry32 } from '../../utils/math';
import { blownDust, debris, fire, footDust, motes, smoke, sparks } from '../effects/presets';
import { ParticleSystem } from '../effects/ParticleSystem';
import { SHARED } from './atmosphere';
import { naturalHeight, type TerrainData } from './terrainData';

/** Wind, drifting valley mist and every particle effect in the scene. */
export class Weather {
  readonly group = new THREE.Group();
  readonly wind = new THREE.Vector3(1.6, 0, 0.6);
  readonly soft: ParticleSystem; readonly glow: ParticleSystem;
  readonly brazier: THREE.Vector3;
  private readonly focus = new THREE.Vector3();
  private mist: { s: THREE.Sprite; x: number; v: number; o: number }[] = [];
  private arc = 0;
  private readonly arcPos: THREE.Vector3;

  constructor(private t: TerrainData, density: number) {
    this.soft = new ParticleSystem(1400, false); this.glow = new ParticleSystem(500, true); this.group.add(this.soft.points, this.glow.points);
    const at = (x: number, z: number, up: number) => new THREE.Vector3(x, t.heightAt(x, z) + up, z);
    const f = (this.brazier = at(6.6, 92.4, 0.95));
    this.glow.addEmitter(f, 38, fire(f), 80); this.glow.addEmitter(f, 5, sparks(f, 0.7), 50); this.soft.addEmitter(f, 5 * density, smoke(f, 0.7, 0.12), 170);
    const hearth = at(-46.5, -45, 5.6); this.soft.addEmitter(hearth, 3.5 * density, smoke(hearth, 0.9, 0.42), 220);
    const ex = at(-28.9, 57.4, 0.9); this.soft.addEmitter(ex, 4 * density, smoke(ex, 0.35, 0.22), 60);
    this.arcPos = at(103.2, -101.2, 0.12);
    this.glow.addEmitter(this.focus, 26 * density, motes(this.focus), 0); this.soft.addEmitter(this.focus, 3.2 * density, debris(this.focus), 0); this.soft.addEmitter(this.focus, 4 * density, blownDust(this.focus, t.heightAt), 0);
    if (density > 0.3) this.buildMist();
  }
  private buildMist() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d')!, r = mulberry32(3);
    for (let i = 0; i < 46; i++) { const x = 50 + r() * 156, y = 44 + r() * 40, s = 16 + r() * 34, k = g.createRadialGradient(x, y, 0, x, y, s); k.addColorStop(0, 'rgba(255,255,255,0.11)'); k.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = k; g.fillRect(0, 0, 256, 128); }
    const tex = new THREE.CanvasTexture(c);
    const put = (x: number, y: number, z: number, w: number, o: number) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xcfd2d8, transparent: true, depthWrite: false, opacity: o, fog: false })); s.scale.set(w, w * 0.3, 1); s.position.set(x, y, z); s.renderOrder = 3; this.group.add(s); this.mist.push({ s, x, v: 0.5 + r() * 1.4, o }); };
    for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = 330 + r() * 700, x = Math.cos(a) * d, z = Math.sin(a) * d; put(x, naturalHeight(x, z) + 30 + r() * 90, z, 240 + r() * 340, 0.14 + r() * 0.16); }
    for (const [x, z] of [[-150, -110], [-140, 10], [60, -170], [150, -60], [120, 140], [-110, 150], [10, -185]]) put(x, this.t.heightAt(x, z) + 9, z, 110, 0.13);
  }
  footstep(x: number, y: number, z: number, power: number) { this.soft.emit(footDust(x, y, z, power), Math.round(3 * power)); }
  update(dt: number, cam: THREE.Vector3, focus: THREE.Vector3) {
    SHARED.time.value += dt; const T = SHARED.time.value; this.focus.copy(focus);
    const gust = 1 + 0.5 * Math.sin(T * 0.31) + 0.3 * Math.sin(T * 0.83 + 1); this.wind.set(1.5 * gust, 0.05, 0.6 * gust); SHARED.wind.value = gust;
    this.arc -= dt; if (this.arc < 0) { this.arc = 0.5 + Math.random() * 3; if (cam.distanceToSquared(this.arcPos) < 3600) this.glow.emit(sparks(this.arcPos, 1.3), 14); }
    this.soft.update(dt, cam, this.wind); this.glow.update(dt, cam, this.wind);
    for (const m of this.mist) { m.s.position.x = m.x + Math.sin(T * 0.004 * m.v + m.x) * 90; const d = m.s.position.distanceTo(cam); m.s.material.opacity = m.o * THREE.MathUtils.smoothstep(d, 45, 170); }
  }
}
