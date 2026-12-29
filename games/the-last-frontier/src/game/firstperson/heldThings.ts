import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../utils/math';
import { closeUp } from './closeUp';
import type { Held } from './gestures';

const paint = (g: THREE.BufferGeometry, c: number) => { const n = g.getAttribute('position').count, a = new Float32Array(n * 3), k = new THREE.Color(c); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), c);
const tube = (r0: number, r1: number, l: number, x: number, y: number, z: number, c: number, open = false) => paint(new THREE.CylinderGeometry(r1, r0, l, 24, 1, open).rotateX(Math.PI / 2).translate(x, y, z), c);

/** Ruled paper with pencil marks: rows of times and strokes, nothing that pretends to be readable. */
function page() {
  const c = document.createElement('canvas'); c.width = 384; c.height = 512; const g = c.getContext('2d')!, r = mulberry32(91); g.fillStyle = '#d9d0b8'; g.fillRect(0, 0, 384, 512);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgb(120 96 60 / ${r() * 0.05})`; g.beginPath(); g.arc(r() * 384, r() * 512, r() * 9, 0, 7); g.fill(); }
  g.strokeStyle = 'rgb(70 84 104 / .35)'; g.lineWidth = 1; for (let y = 66; y < 500; y += 25) { g.beginPath(); g.moveTo(18, y); g.lineTo(366, y); g.stroke(); } g.strokeStyle = 'rgb(150 60 50 / .45)'; g.beginPath(); g.moveTo(84, 12); g.lineTo(84, 500); g.stroke();
  g.strokeStyle = 'rgb(42 40 44 / .82)'; g.lineWidth = 1.7; g.lineCap = 'round';
  for (let y = 62, row = 0; y < 470; y += 25, row++) { for (const [from, to] of [[24, 74], [96, row % 5 === 3 ? 190 : 250 + r() * 100]]) { let x = from; while (x < to) { const word = 10 + r() * 34; g.beginPath(); g.moveTo(x, y - 4); for (let k = 0; k < word; k += 3.2) g.lineTo(x + k, y - 3 - r() * 9); g.stroke(); x += word + 8; } } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Small original props that are only ever seen in the player's hands. */
export class HeldThings {
  readonly group = new THREE.Group(); private readonly made = new Map<Held, THREE.Group>(); private readonly junk: { dispose(): void }[] = [];
  private build(h: Held) {
    const g = new THREE.Group(), own = <T extends { dispose(): void }>(x: T) => { this.junk.push(x); return x; }, add = (parts: THREE.BufferGeometry[], rough: number, metal: number) => { const m = new THREE.Mesh(own(mergeGeometries(parts)!), own(closeUp(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal })))); g.add(m); parts.forEach((p) => p.dispose()); };
    if (h === 'page') {
      add([box(0.215, 0.3, 0.004, 0, 0, 0, 0x5a4630)], 0.8, 0); add([box(0.07, 0.022, 0.012, 0, 0.142, 0.006, 0x8b8d8a), box(0.03, 0.03, 0.006, 0, 0.158, 0.006, 0x8b8d8a)], 0.35, 0.85);
      const paper = new THREE.Mesh(own(new THREE.PlaneGeometry(0.196, 0.262).translate(0, -0.012, 0.0032)), own(closeUp(new THREE.MeshStandardMaterial({ map: own(page()), roughness: 0.95 })))); g.add(paper);
    } else if (h === 'glasses') {
      const parts: THREE.BufferGeometry[] = []; for (const s of [-1, 1]) parts.push(tube(0.028, 0.02, 0.085, s * 0.036, 0, -0.045, 0x2d3228), tube(0.0305, 0.0305, 0.012, s * 0.036, 0, -0.092, 0x16181a), tube(0.017, 0.018, 0.03, s * 0.032, 0, 0.01, 0x16181a)); parts.push(tube(0.008, 0.008, 0.06, 0, 0.004, -0.04, 0x3a3d3a), box(0.04, 0.012, 0.03, 0, 0, -0.04, 0x2d3228)); add(parts, 0.62, 0.15);
    } else { add([box(0.044, 0.074, 0.026, 0, 0, 0, 0x23262a), box(0.03, 0.02, 0.004, 0, 0.018, 0.0145, 0x0e0f10), box(0.008, 0.03, 0.02, -0.025, 0.006, 0, 0x3b4037), ...Array.from({ length: 4 }, (_, i) => box(0.026, 0.0016, 0.001, 0, 0.012 + i * 0.004, 0.0168, 0x55595c))], 0.7, 0.1); add(Array.from({ length: 14 }, (_, i) => tube(0.004, 0.004, 0.004, Math.sin(i * 1.7) * 0.004, -0.042 - i * 0.012, Math.cos(i * 1.7) * 0.004, 0x17191b)), 0.6, 0); }
    g.traverse((o) => { o.frustumCulled = false; }); this.group.add(g); this.made.set(h, g); return g;
  }
  /** Shows one thing, placed in the eye's space, or nothing. */
  show(h: Held | null, up: number, t: number) {
    for (const [k, g] of this.made) g.visible = k === h; if (!h) return; const g = this.made.get(h) ?? this.build(h), low = (1 - up) * 0.4; g.visible = true;
    if (h === 'page') { g.position.set(-0.115, -0.075 - low, -0.43); g.rotation.set(-0.42 + Math.sin(t * 0.8) * 0.008, 0.16, 0.05); } else if (h === 'glasses') { g.position.set(0, -0.012 - low * 0.8, -0.12 - (1 - up) * 0.1); g.rotation.set(0, 0, 0); } else { g.position.set(-0.085, -0.075 - low, -0.315); g.rotation.set(-0.35, 0.45, 0.18); }
  }
  dispose() { this.junk.forEach((j) => j.dispose()); this.group.removeFromParent(); }
}
