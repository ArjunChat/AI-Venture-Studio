import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DEPTH = 'float lin(vec2 uv){ float z = texture2D(tDepth, uv).x; return near * far / (far - z * (far - near)); }';

/**
 * Screen-space ambient occlusion at half resolution from the depth buffer only, followed by a depth-aware blur.
 * It is an approximation: it darkens contact areas and creases, and cannot see anything outside the frame.
 */
export class AmbientOcclusionPass extends Pass {
  private ao: THREE.ShaderMaterial; private mix: THREE.ShaderMaterial; private quad = new FullScreenQuad();
  private target = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false });
  constructor(private camera: THREE.PerspectiveCamera, samples: number) {
    super();
    const base = () => ({ tDepth: { value: null as THREE.Texture | null }, near: { value: 0.1 }, far: { value: 1000 }, texel: { value: new THREE.Vector2() } });
    this.ao = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, defines: { TAPS: samples }, uniforms: { ...base(), proj: { value: new THREE.Vector2() } }, vertexShader: VERT, fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D tDepth; uniform float near, far; uniform vec2 texel, proj; ${DEPTH}
      vec2 snap(vec2 uv){ return (floor(uv / texel) + 0.5) * texel; } // positions must belong to the texel whose depth is read
      vec3 at(vec2 uv){ return vec3((uv * 2.0 - 1.0) * proj, -1.0) * lin(uv); }
      void main(){
        float z = lin(vUv); if (z > 70.0) { gl_FragColor = vec4(1.0); return; }
        vec2 c = snap(vUv); vec3 P = at(c), r = at(c + vec2(texel.x, 0.0)) - P, l = P - at(c - vec2(texel.x, 0.0)), u = at(c + vec2(0.0, texel.y)) - P, d = P - at(c - vec2(0.0, texel.y));
        vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d)); // nearer neighbour on each axis keeps silhouettes clean
        float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), R = mix(0.55, 1.6, smoothstep(2.0, 25.0, z)), occ = 0.0;
        for (int i = 0; i < TAPS; i++) {
          float k = (float(i) + ign) / float(TAPS), a = (float(i) + ign) * 2.3999632; vec2 o = vec2(cos(a), sin(a)) * sqrt(k) * min(R / (z * proj.y * 2.0), 0.16); o.x *= proj.y / proj.x;
          vec3 v = at(snap(c + o)) - P; float len = length(v); occ += max(0.0, dot(v, N) / (len + 0.02 + z * 0.002) - 0.12) * (1.0 - smoothstep(R * 0.35, R * 1.25, len));
        }
        gl_FragColor = vec4(mix(clamp(1.0 - occ * 2.0 / float(TAPS), 0.0, 1.0), 1.0, smoothstep(40.0, 70.0, z)), 0.0, 0.0, 1.0);
      }` });
    this.mix = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { ...base(), tDiffuse: { value: null }, tAO: { value: this.target.texture } }, vertexShader: VERT, fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform sampler2D tDepth, tDiffuse, tAO; uniform float near, far; uniform vec2 texel; ${DEPTH}
      void main(){
        vec4 c = texture2D(tDiffuse, vUv); float z = lin(vUv), s = 0.0, w = 0.0;
        if (z < 70.0) for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { vec2 q = vUv + (vec2(x, y) - 0.5) * texel; float k = exp(-abs(lin(q) - z) * 12.0 / (0.4 + z * 0.12)) + 1e-4; s += texture2D(tAO, q).r * k; w += k; }
        float ao = z < 70.0 ? s / w : 1.0; gl_FragColor = vec4(c.rgb * mix(vec3(ao), vec3(1.0), 0.12), c.a);
      }` });
  }
  setSize(w: number, h: number) { const x = Math.ceil(w / 2), y = Math.ceil(h / 2); this.target.setSize(x, y); (this.ao.uniforms.texel.value as THREE.Vector2).set(1 / w, 1 / h); (this.mix.uniforms.texel.value as THREE.Vector2).set(1 / x, 1 / y); }
  render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const c = this.camera, t = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) / c.zoom;
    for (const m of [this.ao, this.mix]) { m.uniforms.tDepth.value = read.depthTexture; m.uniforms.near.value = c.near; m.uniforms.far.value = c.far; }
    (this.ao.uniforms.proj.value as THREE.Vector2).set(t * c.aspect, t); this.quad.material = this.ao; renderer.setRenderTarget(this.target); this.quad.render(renderer);
    this.mix.uniforms.tDiffuse.value = read.texture; this.quad.material = this.mix; renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
  dispose() { this.ao.dispose(); this.mix.dispose(); this.target.dispose(); this.quad.dispose(); }
}
