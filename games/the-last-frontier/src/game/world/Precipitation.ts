import * as THREE from 'three';
import { mulberry32 } from '../../utils/math';
import { SHARED } from './atmosphere';
import type { TerrainData } from './terrainData';

/** What falls from the sky, and the roofs it stops at. Heights of roofs are above the ground in the middle of them. */
export interface Falling { kind: 'rain' | 'snow'; /** 1 is steady. */ amount: number; roofs: readonly { x: number; z: number; hx: number; hz: number; up: number }[] }
const ROOFS = 10, REACH = { rain: [15, 11], snow: [17, 12] } as const;

/**
 * Rain or snow in a box that travels with the camera: every drop is a thin upright card whose place is worked out in the vertex shader, so nothing is moved on the processor.
 * It is an approximation: drops do not collide with anything except the listed roofs, under which they are left out.
 */
export class Precipitation {
  readonly mesh: THREE.Mesh; private readonly roofs: { box: THREE.Vector4; top: number }[]; private readonly u;
  /** How open the sky is over the camera, 0 to 1. */ open = 1;
  constructor(private readonly def: Falling, t: TerrainData, density: number) {
    const rain = def.kind === 'rain', [R, H] = REACH[def.kind], n = Math.round((rain ? 5200 : 4600) * def.amount * Math.max(0.35, Math.min(1, density))), r = mulberry32(77), at = new Float32Array(n * 4); for (let i = 0; i < at.length; i++) at[i] = r();
    this.roofs = def.roofs.map((f) => ({ box: new THREE.Vector4(f.x, f.z, f.hx, f.hz), top: t.heightAt(f.x, f.z) + f.up }));
    this.u = { uTime: SHARED.time, uWind: SHARED.wind, uCam: { value: new THREE.Vector3() }, uRoof: { value: Array.from({ length: ROOFS }, () => new THREE.Vector4(1e5, 1e5, 0, 0)) }, uTop: { value: new Array<number>(ROOFS).fill(-1e5) }, uColor: { value: new THREE.Color(0.5, 0.55, 0.62) } };
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(at, 4)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: `attribute vec4 aSeed; uniform float uTime, uWind; uniform vec3 uCam; uniform vec4 uRoof[${ROOFS}]; uniform float uTop[${ROOFS}]; varying float vA; varying vec2 vP;
        void main(){ float R = ${R.toFixed(1)}, H = ${H.toFixed(1)}; vec3 box = vec3(R * 2.0, H, R * 2.0); float v = ${rain ? '8.5 + 2.5 * aSeed.w' : '0.95 + 0.6 * aSeed.w'}; vec3 dir = vec3(${rain ? '0.9 * uWind, -v, 0.35 * uWind' : '0.75 * uWind, -v, 0.3 * uWind'});
        vec3 p = aSeed.xyz * box + dir * mod(uTime, 4000.0); ${rain ? '' : 'p.x += sin(uTime * 1.3 + aSeed.w * 40.0) * 0.35; p.z += cos(uTime * 1.1 + aSeed.x * 40.0) * 0.35;'}
        vec3 lo = uCam - vec3(R, H * 0.42, R); p = lo + mod(p - lo, box);
        float away = length(p.xz - uCam.xz), open = 1.0; for (int i = 0; i < ${ROOFS}; i++) { vec2 q = abs(p.xz - uRoof[i].xy) - uRoof[i].zw; if (max(q.x, q.y) < 0.0 && p.y < uTop[i]) open = 0.0; }
        vec3 side = normalize(vec3(uCam.z - p.z, 0.0, p.x - uCam.x) + vec3(1e-4, 0.0, 0.0)); vec3 w = p;
        ${rain ? 'w += side * position.x * (0.0035 + away * 0.00055) - normalize(dir) * position.y * (0.30 + 0.22 * aSeed.w);' : 'float s = 0.010 + 0.012 * aSeed.w; w += side * position.x * s; w.y += (position.y - 0.5) * s * 2.0;'}
        vP = position.xy; vA = open * smoothstep(0.5, 1.8, away) * (1.0 - smoothstep(R * 0.62, R, away)); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`,
      fragmentShader: `uniform vec3 uColor; varying float vA; varying vec2 vP; void main(){ float a = ${rain ? '(1.0 - vP.x * vP.x) * smoothstep(0.0, 0.25, vP.y) * (1.0 - vP.y) * 0.62' : 'smoothstep(1.0, 0.35, length(vec2(vP.x, vP.y * 2.0 - 1.0))) * 0.9'} * vA; if (a < 0.004) discard; gl_FragColor = vec4(uColor, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7;
  }
  /** Takes the colour of the sky behind it. */
  tint(c: readonly [number, number, number], k = 1) { this.u.uColor.value.setRGB(c[0] * k, c[1] * k, c[2] * k); }
  update(cam: THREE.Vector3) {
    this.u.uCam.value.copy(cam); const far = (r: THREE.Vector4) => Math.max(Math.abs(cam.x - r.x) - r.z, Math.abs(cam.z - r.y) - r.w); this.roofs.sort((a, b) => far(a.box) - far(b.box));
    for (let i = 0; i < Math.min(ROOFS, this.roofs.length); i++) { this.u.uRoof.value[i].copy(this.roofs[i].box); this.u.uTop.value[i] = this.roofs[i].top; }
    const near = this.roofs[0]; this.open = !near ? 1 : cam.y < near.top ? Math.max(0, Math.min(1, far(near.box) / 1.5)) : 1;
  }
  get loud() { return this.def.kind === 'rain' ? this.def.amount * (0.35 + 0.65 * this.open) : 0; }
}
