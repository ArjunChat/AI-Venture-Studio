import * as THREE from 'three';
import { loadHDR } from '../core/assets';
import { type Air, SHARED, SUN_DIR } from './atmosphere';

const SKY = ['low', 'high', 'glow', 'halo', 'lit', 'dark', 'blush', 'veil'] as const;
/** Gives the sky the colours of an hour. */
export function paintSky(sky: THREE.Mesh, { sky: k }: Air) { const u = (sky.material as THREE.ShaderMaterial).uniforms; for (const n of SKY) u[n].value.set(...k[n]); u.band.value.set(k.band[0], k.band[1], k.disc[0], k.disc[1]); u.cloud.value.set(...k.cloud); u.stars.value = k.stars; }

/** Procedural sky: two drifting cloud layers with a brighter patch where the sun stands behind them, and a few stars while it is still dark enough. */
export function createSky(octaves: number) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, defines: { OCT: octaves },
    uniforms: { uTime: SHARED.time, sun: { value: SUN_DIR }, ...Object.fromEntries(SKY.map((n) => [n, { value: new THREE.Vector3() }])), band: { value: new THREE.Vector4() }, cloud: { value: new THREE.Vector4() }, stars: { value: 0 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: /* glsl */ `
      varying vec3 vD; uniform float uTime; uniform vec3 sun, low, high, glow, halo, lit, dark, blush, veil; uniform vec4 band, cloud; uniform float stars;
      float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < OCT; i++) { s += a * n(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vD); float y = max(d.y, 0.0), sd = max(dot(d, sun), 0.0);
        vec3 col = mix(low, high, pow(y, 0.5));
        col = mix(col, glow, exp(-y * 5.5) * (band.x + band.y * pow(sd, 3.0)));
        if (stars > 0.0) { vec3 g = d * 190.0, c = floor(g); vec3 p = fract(c * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); float r = fract((p.x + p.y) * p.z); col += vec3(0.8, 0.88, 1.0) * step(0.9975, r) * smoothstep(0.42, 0.05, length(fract(g) - 0.5)) * stars * smoothstep(0.05, 0.4, y) * (0.6 + 0.4 * sin(uTime * 2.0 + r * 900.0)); }
        col += halo * (pow(sd, 14.0) * band.z + pow(sd, 240.0) * band.w);
        if (d.y > 0.015) {
          vec2 uv = d.xz / (d.y + 0.16); float t = uTime * 0.006;
          float c = fbm(uv * 1.25 + vec2(t, t * 0.35)), wisp = fbm(uv * vec2(0.7, 2.3) - vec2(t * 1.7, 0.0) + 20.0);
          float den = smoothstep(cloud.x, cloud.y, c), shade = fbm(uv * 1.25 + vec2(t, t * 0.35) + sun.xz * 0.16);
          vec3 cc = mix(lit, dark, clamp((c - shade) * 2.2 + 0.42 + den * 0.25, 0.0, 1.0)); cc += blush * pow(sd, 7.0) * 0.55;
          float fade = smoothstep(0.015, 0.2, d.y); col = mix(col, cc, den * cloud.z * fade); col = mix(col, veil, smoothstep(0.52, 0.86, wisp) * cloud.w * fade);
        }
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat); sky.frustumCulled = false; sky.renderOrder = -10; sky.name = 'sky'; return sky;
}

const lights = new WeakMap<THREE.Scene, THREE.WebGLRenderTarget>();
/** The picture belongs to a render target, and only freeing that frees its memory. */
export function releaseEnvironment(scene: THREE.Scene) { lights.get(scene)?.dispose(); lights.delete(scene); scene.environment = null; }

/** Image-based lighting from a CC0 Poly Haven HDRI, pre-filtered for PBR. Falls back to the procedural sky if it cannot load. */
export async function applyEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, sky: THREE.Mesh, picture = 'klippad_sunrise_1', turn = 1.9) {
  releaseEnvironment(scene); const pm = new THREE.PMREMGenerator(renderer); let light: THREE.WebGLRenderTarget;
  try { const hdr = await loadHDR(`${picture}_1k.hdr`); hdr.mapping = THREE.EquirectangularReflectionMapping; light = pm.fromEquirectangular(hdr); hdr.dispose(); }
  catch { const s = new THREE.Scene(), c = sky.clone(); s.add(c); light = pm.fromScene(s, 0, 0.1, 100); }
  scene.environment = light.texture; lights.set(scene, light);
  scene.environmentRotation.y = turn; pm.dispose();
}
