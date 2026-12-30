import * as THREE from 'three';
import type { SoundId } from '../../data/audio/sounds';
import type { MissionPackage } from '../missions/MissionPackage';
import type { LivingState } from '../story/StoryDirector';

const FLASH = 0.5, DUST = 14;
/** Shows the few things that happen far away: a light on a mountain and the dust after it, or a sound through the ground. What was already true when the game was loaded is not shown again. */
export class Moments {
  private readonly past: Set<number>; private light: { flash: THREE.Sprite; dust: THREE.Sprite; t: number } | null = null; private readonly glow: THREE.CanvasTexture;
  constructor(private readonly list: NonNullable<MissionPackage['moments']>, private readonly scene: THREE.Scene, story: LivingState, private readonly groundAt: (x: number, z: number) => number, private readonly on: (s: SoundId) => void) {
    this.past = new Set(list.flatMap((m, i) => (m.when(story) ? [i] : [])));
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); this.glow = new THREE.CanvasTexture(c);
  }
  update(dt: number, story: LivingState) {
    this.list.forEach((m, i) => { if (this.past.has(i) || !m.when(story)) return; this.past.add(i); if (m.flash) this.strike(m.flash); if (m.sound) this.on(m.sound); });
    const l = this.light; if (!l) return; l.t += dt; const f = Math.max(0, 1 - l.t / FLASH), d = Math.min(1, l.t / DUST); l.flash.material.opacity = f * f; l.flash.visible = f > 0; l.dust.material.opacity = 0.34 * Math.min(1, l.t * 1.5) * (1 - d) ** 1.5; l.dust.scale.set(10 + 22 * Math.sqrt(d), 8 + 26 * Math.sqrt(d), 1); if (d >= 1) this.clear();
  }
  private strike([x, up, z]: readonly [number, number, number]) {
    this.clear(); const y = this.groundAt(x, z) + up, make = (color: THREE.ColorRepresentation, blending: THREE.Blending) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color, blending, transparent: true, depthWrite: false, fog: false, opacity: 0 })); s.position.set(x, y, z); this.scene.add(s); return s; };
    const flash = make(new THREE.Color(9, 9.4, 10), THREE.AdditiveBlending); flash.scale.setScalar(34); this.light = { flash, dust: make(0x9aa0a8, THREE.NormalBlending), t: 0 };
  }
  private clear() { if (!this.light) return; for (const s of [this.light.flash, this.light.dust]) { this.scene.remove(s); s.material.dispose(); } this.light = null; }
  dispose() { this.clear(); this.glow.dispose(); }
}
