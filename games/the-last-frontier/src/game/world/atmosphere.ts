import * as THREE from 'three';
import { clamp, lerp } from '../../utils/math';

type V3 = readonly [number, number, number];
/** The light, haze and sky of one hour in one place. Colours are linear. */
export interface Air {
  sun: { /** Towards the sun; any length. */ dir: V3; color: V3; power: number };
  fill: { sky: number; ground: number; power: number }; environment: number; exposure: number;
  /** `base` is the height at which the ground haze has its full density. `share` is how much of the warm tone there is away from the sun, and how much more towards it. */
  haze: { ground: number; uniform: number; falloff: number; base: number; cool: V3; warm: V3; share: readonly [number, number] };
  sky: { low: V3; high: V3; /** Band above the horizon: colour, how much of it everywhere, how much more under the sun. */ glow: V3; band: readonly [number, number]; /** Around the sun, and the disc itself. */ halo: V3; disc: readonly [number, number]; lit: V3; dark: V3; blush: V3; veil: V3; /** Where cloud begins and is thick, how solid it is, and how much high veil. */ cloud: readonly [number, number, number, number]; stars: number };
}
/** Late afternoon under high cloud, a pale sun in the west-south-west that still gives things a lit side: the Silent Valley, and any level that does not say otherwise. */
export const DAYLIGHT: Air = {
  sun: { dir: [-0.76, 0.44, 0.5], color: [1, 0.93, 0.84], power: 4.6 }, fill: { sky: 0xb4c4d6, ground: 0x6a6658, power: 1.15 }, environment: 0.62, exposure: 1.1,
  haze: { ground: 0.0021, uniform: 0.00056, falloff: 0.03, base: 14, cool: [0.36, 0.435, 0.51], warm: [0.74, 0.7, 0.64], share: [0.05, 0.55] },
  sky: { low: [0.52, 0.58, 0.64], high: [0.15, 0.23, 0.34], glow: [0.86, 0.8, 0.72], band: [0.1, 0.6], halo: [1, 0.92, 0.8], disc: [0.34, 1.3], lit: [0.8, 0.82, 0.84], dark: [0.27, 0.31, 0.37], blush: [0.9, 0.82, 0.7], veil: [0.72, 0.75, 0.78], cloud: [0.3, 0.66, 0.88, 0.35], stars: 0 },
};
/** Lights that do not depend on the hour. */
export const LAMPS = { portrait: 5, torch: 60 } as const;

const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const mixList = <T extends readonly number[]>(a: T, b: T, t: number) => a.map((v, i) => lerp(v, b[i], t)) as unknown as T;
const mixHex = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
/** An hour between two others. */
export function between(a: Air, b: Air, at: number): Air {
  const t = clamp(at, 0, 1); if (t === 0) return a; if (t === 1) return b; const n = (x: number, y: number) => lerp(x, y, t), H = a.haze, I = b.haze, S = a.sky, T = b.sky;
  return {
    sun: { dir: mix3(a.sun.dir, b.sun.dir, t), color: mix3(a.sun.color, b.sun.color, t), power: n(a.sun.power, b.sun.power) }, fill: { sky: mixHex(a.fill.sky, b.fill.sky, t), ground: mixHex(a.fill.ground, b.fill.ground, t), power: n(a.fill.power, b.fill.power) }, environment: n(a.environment, b.environment), exposure: n(a.exposure, b.exposure),
    haze: { ground: n(H.ground, I.ground), uniform: n(H.uniform, I.uniform), falloff: n(H.falloff, I.falloff), base: n(H.base, I.base), cool: mix3(H.cool, I.cool, t), warm: mix3(H.warm, I.warm, t), share: mixList(H.share, I.share, t) },
    sky: { low: mix3(S.low, T.low, t), high: mix3(S.high, T.high, t), glow: mix3(S.glow, T.glow, t), band: mixList(S.band, T.band, t), halo: mix3(S.halo, T.halo, t), disc: mixList(S.disc, T.disc, t), lit: mix3(S.lit, T.lit, t), dark: mix3(S.dark, T.dark, t), blush: mix3(S.blush, T.blush, t), veil: mix3(S.veil, T.veil, t), cloud: mixList(S.cloud, T.cloud, t), stars: n(S.stars, T.stars) },
  };
}

export const SUN_DIR = new THREE.Vector3();
/** Read by every material at once. three copies uniforms for each material but passes a typed array along as it is, so writing here changes them all. */
const AIR = new Float32Array(16);
export const SHARED = { time: { value: 0 }, wind: { value: 1 } };
/** Makes an hour the one that is seen. */
export function breathe({ sun, haze: h }: Air) {
  SUN_DIR.set(...sun.dir).normalize(); AIR.set([SUN_DIR.x, SUN_DIR.y, SUN_DIR.z, h.falloff, ...h.cool, h.ground, ...h.warm, h.uniform, h.base, ...h.share, 0]);
}
breathe(DAYLIGHT);

const FOG_GLSL = /* glsl */ `
  uniform vec4 uAir[4];
  // Analytic exponential height fog plus a sun-aligned in-scatter lobe (an approximation, not ray-marched volumetrics).
  vec3 applyAtmosphere(vec3 col, vec3 wp, vec3 cam) {
    vec3 d = wp - cam; float L = max(length(d), 0.001); d /= L;
    float b = uAir[0].w, dy = d.y * L;
    float k = abs(dy) > 0.01 ? (1.0 - exp(-clamp(b * dy, -20.0, 20.0))) / (b * dy) : 1.0;
    float low = uAir[1].w * exp(-clamp(b * (cam.y - uAir[3].x), -2.0, 12.0)) * k * L;
    float amount = 1.0 - exp(-(low + uAir[2].w * L));
    float s = pow(max(dot(d, uAir[0].xyz), 0.0), 6.0);
    vec3 haze = mix(uAir[1].rgb, uAir[2].rgb, uAir[3].y + uAir[3].z * s);
    return mix(col, haze, clamp(amount, 0.0, 0.96));
  }`;

/** Replaces three's fog chunks globally, so every built-in material shares the same atmosphere. Call once before compiling. */
let installed = false;
export function installAtmosphere() {
  if (installed) return; installed = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  C.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogWorld;\n#endif';
  C.fog_vertex = '#ifdef USE_FOG\nvFogWorld = transpose(mat3(viewMatrix)) * mvPosition.xyz + cameraPosition;\n#endif';
  C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFogWorld;\n${FOG_GLSL}\n#endif`;
  // three applies fog after tone mapping when drawing to the screen but before it when drawing to a buffer.
  // Fogging just ahead of tone mapping keeps every quality tier in linear light and identical.
  C.fog_fragment = '';
  C.tonemapping_fragment = `#ifdef USE_FOG\ngl_FragColor.rgb = applyAtmosphere(gl_FragColor.rgb, vFogWorld, cameraPosition);\n#endif\n${C.tonemapping_fragment}`;
  for (const s of Object.values(THREE.ShaderLib)) if ('fogColor' in s.uniforms) s.uniforms.uAir = { value: AIR };
}
