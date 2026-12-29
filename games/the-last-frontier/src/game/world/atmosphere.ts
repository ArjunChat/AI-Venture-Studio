import * as THREE from 'three';

/** Late golden hour: sun low in the west-south-west. */
export const SUN_DIR = new THREE.Vector3(-0.76, 0.44, 0.5).normalize();
export const SUN_COLOR = new THREE.Color(1, 0.79, 0.56);
export const FOG_COLOR = new THREE.Color(0.56, 0.6, 0.68);
/** One place for the light balance of the valley; Lighting, Environment and SceneManager all read from here. */
export const LIGHTING = {
  sun: 8.2, skyFill: { sky: 0xa9c0e0, ground: 0x7a6248, intensity: 0.42 }, environment: 0.55, exposure: 1.12, portrait: 5, torch: 60,
  haze: { ground: 0.0015, uniform: 0.00042, falloff: 0.026, cool: [0.25, 0.335, 0.47], warm: [1.1, 0.72, 0.44] },
} as const;
export const SHARED = { time: { value: 0 }, wind: { value: 1 } };

const v = (a: THREE.Vector3) => `vec3(${a.x.toFixed(4)},${a.y.toFixed(4)},${a.z.toFixed(4)})`;
export const FOG_GLSL = /* glsl */ `
  // Analytic exponential height fog plus a sun-aligned in-scatter lobe (an approximation, not ray-marched volumetrics).
  vec3 applyAtmosphere(vec3 col, vec3 wp, vec3 cam) {
    vec3 d = wp - cam; float L = max(length(d), 0.001); d /= L;
    float b = ${LIGHTING.haze.falloff}, dy = d.y * L;
    float k = abs(dy) > 0.01 ? (1.0 - exp(-clamp(b * dy, -20.0, 20.0))) / (b * dy) : 1.0;
    float low = ${LIGHTING.haze.ground} * exp(-clamp(b * (cam.y - 14.0), -2.0, 12.0)) * k * L;
    float amount = 1.0 - exp(-(low + ${LIGHTING.haze.uniform} * L));
    float s = pow(max(dot(d, ${v(SUN_DIR)}), 0.0), 6.0);
    vec3 haze = mix(vec3(${LIGHTING.haze.cool.join(', ')}), vec3(${LIGHTING.haze.warm.join(', ')}), 0.05 + 0.55 * s);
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
}
