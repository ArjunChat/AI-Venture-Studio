import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CAMERA } from '../../app/gameConfig';
import type { SettingsQuality } from '../../store/settingsStore';
import { DAYLIGHT, installAtmosphere } from '../world/atmosphere';
import { releaseEnvironment } from '../world/Environment';
import { QUALITY, type QualityProfile } from '../world/quality';
import { AmbientOcclusionPass } from './AmbientOcclusionPass';

const Grade = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c * vec3(0.94, 1.0, 1.06), c * vec3(1.05, 1.0, 0.93), smoothstep(0.15, 0.75, l)); c = mix(vec3(l), c, 0.94); c = mix(c, c * c * (3.0 - 2.0 * c), 0.22);
    vec2 p = vUv - 0.5; c *= 1.0 - dot(p, p) * 0.62; gl_FragColor = vec4(c, 1.0); }`,
};

/** Renderer, camera, tone mapping and post-processing. */
export class SceneManager {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(60, 1, CAMERA.near, CAMERA.far);
  readonly renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private readonly ro: ResizeObserver; private resolution = 1; private readonly Q: QualityProfile;
  /** Extra scale applied while the machine cannot hold 45 frames per second. */
  private adaptive = 1; private slow = 0; private fast = 0;
  constructor(readonly canvas: HTMLCanvasElement, quality: SettingsQuality, shadows: boolean) {
    const Q = (this.Q = QUALITY[quality]);
    installAtmosphere();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.msaa === 0, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = DAYLIGHT.exposure;
    this.renderer.shadowMap.enabled = shadows; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.FogExp2(0x9aa8b8, 0.001) /* only switches the haze of atmosphere.ts on */; this.scene.add(this.camera);
    if (Q.msaa) {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: Q.msaa }); if (Q.ao) target.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera)); if (Q.ao) this.composer.addPass(new AmbientOcclusionPass(this.camera, Q.ao === 2 ? 20 : 11)); this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.2, 0.7, 1.1)); this.composer.addPass(new OutputPass()); this.composer.addPass(new ShaderPass(Grade));
    }
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement ?? canvas);
  }
  setResolution(r: number) { if (r === this.resolution) return; this.resolution = r; this.resize(); }
  get pixelRatio() { return Math.min(devicePixelRatio, this.Q.pixelRatio) * this.Q.renderScale * this.resolution * this.adaptive; }
  /** Adaptive resolution: steps down after two slow seconds and creeps back up after eight comfortable ones. */
  adapt(dt: number, enabled: boolean) {
    if (!enabled) { if (this.adaptive !== 1) { this.adaptive = 1; this.resize(); } return; }
    if (dt <= 0 || dt > 0.5) return; // tab switches and loading hitches say nothing about speed
    this.slow = dt > 1 / 45 ? this.slow + dt : Math.max(0, this.slow - dt * 2); this.fast = dt < 1 / 57 ? this.fast + dt : 0;
    const next = this.slow > 2 ? Math.max(0.6, this.adaptive - 0.1) : this.fast > 8 ? Math.min(1, this.adaptive + 0.1) : this.adaptive;
    if (this.slow > 2) this.slow = 0; if (this.fast > 8) this.fast = 0; if (next !== this.adaptive) { this.adaptive = next; this.resize(); }
  }
  /** Screen height in device pixels over 2 tan(fov/2): converts metres to point-sprite pixels. */
  get pointScale() { return (this.renderer.domElement.height / 2) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)); }
  resize() {
    const p = this.canvas.parentElement!, w = Math.max(1, p.clientWidth), h = Math.max(1, p.clientHeight);
    this.renderer.setPixelRatio(this.pixelRatio); this.renderer.setSize(w, h, false); this.composer?.setPixelRatio(this.pixelRatio); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  /** Draws one frame with everything below the given objects shown, whatever hides it now and wherever it stands, so that shapes and pictures reach the graphics card while loading and not when somebody first walks into view. */
  warm(roots: readonly THREE.Object3D[]) {
    const hidden: THREE.Object3D[] = [], culled: THREE.Object3D[] = []; for (const r of roots) r.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    this.render(0); for (const o of hidden) o.visible = false; for (const o of culled) o.frustumCulled = true;
  }
  render(dt: number) { if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera); }
  dispose() {
    this.ro.disconnect(); this.composer?.dispose();
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => m.dispose()); } });
    releaseEnvironment(this.scene); this.renderer.dispose();
  }
}
