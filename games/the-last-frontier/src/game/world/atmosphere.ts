import * as THREE from 'three';

/** Late golden hour: sun low in the west-south-west. */
export const SUN_DIR = new THREE.Vector3(-0.78, 0.36, 0.52).normalize();
export const SUN_COLOR = new THREE.Color(1, 0.72, 0.45);
export const FOG_COLOR = new THREE.Color(0.56, 0.6, 0.68);
export const SHARED = { time: { value: 0 }, wind: { value: 1 } };

const v = (a: THREE.Vector3) => `vec3(${a.x.toFixed(4)},${a.y.toFixed(4)},${a.z.toFixed(4)})`;
export const FOG_GLSL = /* glsl */ `
  // Analytic exponential height fog plus a sun-aligned in-scatter lobe (an approximation, not ray-marched volumetrics).
  vec3 applyAtmosphere(vec3 col, vec3 wp, vec3 cam) {
    vec3 d = wp - cam; float L = max(length(d), 0.001); d /= L;
    float b = 0.028, dy = d.y * L;
    float k = abs(dy) > 0.01 ? (1.0 - exp(-clamp(b * dy, -20.0, 20.0))) / (b * dy) : 1.0;
    float low = 0.0021 * exp(-clamp(b * (cam.y - 14.0), -2.0, 12.0)) * k * L;
    float amount = 1.0 - exp(-(low + 0.00055 * L));
    float s = pow(max(dot(d, ${v(SUN_DIR)}), 0.0), 6.0);
    vec3 haze = mix(vec3(0.16, 0.215, 0.33), vec3(1.05, 0.62, 0.33), 0.07 + 0.55 * s);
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
