import * as THREE from 'three';
import { loadHDR } from '../core/assets';
import { LIGHTING, SHARED, SUN_DIR } from './atmosphere';

/** Procedural golden-hour sky with drifting cloud layers. */
export function createSky(octaves: number) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, defines: { OCT: octaves },
    uniforms: { uTime: SHARED.time, sun: { value: SUN_DIR } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `
      varying vec3 vD; uniform float uTime; uniform vec3 sun;
      float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vD); float y = max(d.y, 0.0), sd = max(dot(d, sun), 0.0);
        vec3 col = mix(vec3(0.62, 0.60, 0.60), vec3(0.085, 0.17, 0.36), pow(y, 0.42));
        col = mix(col, vec3(1.25, 0.66, 0.32), exp(-y * 5.5) * (0.22 + 0.78 * pow(sd, 3.0)));
        col += vec3(1.3, 0.72, 0.34) * (pow(sd, 22.0) * 0.32 + pow(sd, 320.0) * 1.6) + vec3(26.0, 17.0, 9.0) * smoothstep(0.99965, 0.9998, sd);
        if (d.y > 0.015) {
          vec2 uv = d.xz / (d.y + 0.16); float t = uTime * 0.006;
          float c = fbm(uv * 1.25 + vec2(t, t * 0.35)), wisp = fbm(uv * vec2(0.7, 2.3) - vec2(t * 1.7, 0.0) + 20.0);
          float den = smoothstep(0.50, 0.80, c), lit = fbm(uv * 1.25 + vec2(t, t * 0.35) + sun.xz * 0.16);
          vec3 cc = mix(vec3(1.18, 0.80, 0.55), vec3(0.34, 0.34, 0.42), clamp((c - lit) * 2.2 + 0.42 + den * 0.25, 0.0, 1.0)); cc += vec3(1.0, 0.55, 0.25) * pow(sd, 7.0) * 0.8;
          float fade = smoothstep(0.015, 0.2, d.y); col = mix(col, cc, den * 0.88 * fade); col = mix(col, vec3(1.05, 0.8, 0.66), smoothstep(0.52, 0.86, wisp) * 0.35 * fade);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat); sky.frustumCulled = false; sky.renderOrder = -10; sky.name = 'sky'; return sky;
}

/** Image-based lighting from a CC0 Poly Haven HDRI, pre-filtered for PBR. Falls back to the procedural sky if it cannot load. */
export async function applyEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: THREE.Mesh) {
  const pm = new THREE.PMREMGenerator(renderer);
  try { const hdr = await loadHDR('klippad_sunrise_1_1k.hdr'); hdr.mapping = THREE.EquirectangularReflectionMapping; scene.environment = pm.fromEquirectangular(hdr).texture; hdr.dispose(); }
  catch { const s = new THREE.Scene(), c = sky.clone(); s.add(c); scene.environment = pm.fromScene(s, 0, 0.1, 100).texture; }
  scene.environmentIntensity = LIGHTING.environment; scene.environmentRotation.y = 1.9; pm.dispose();
}
