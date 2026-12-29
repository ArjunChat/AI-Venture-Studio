import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CAMERA } from '../../app/gameConfig';
import type { SettingsQuality } from '../../store/settingsStore';
import { FOG_COLOR, installAtmosphere } from '../world/atmosphere';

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
  private readonly ro: ResizeObserver; private resolution = 1;
  constructor(readonly canvas: HTMLCanvasElement, private quality: SettingsQuality, shadows: boolean) {
    installAtmosphere();
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'low', powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = shadows; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.fog = new THREE.FogExp2(FOG_COLOR, 0.001); this.scene.add(this.camera);
    if (quality !== 'low') {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: quality === 'high' ? 4 : 2 });
      this.composer = new EffectComposer(this.renderer, target);
      this.composer.addPass(new RenderPass(this.scene, this.camera)); this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.7, 1.05)); this.composer.addPass(new OutputPass()); this.composer.addPass(new ShaderPass(Grade));
    }
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement ?? canvas);
  }
  setResolution(r: number) { if (r === this.resolution) return; this.resolution = r; this.resize(); }
  get pixelRatio() { return Math.min(devicePixelRatio, this.quality === 'high' ? 1.75 : this.quality === 'medium' ? 1.25 : 1) * this.resolution; }
  /** Screen height in device pixels over 2 tan(fov/2): converts metres to point-sprite pixels. */
  get pointScale() { return (this.renderer.domElement.height / 2) / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)); }
  resize() {
    const p = this.canvas.parentElement!, w = Math.max(1, p.clientWidth), h = Math.max(1, p.clientHeight);
    this.renderer.setPixelRatio(this.pixelRatio); this.renderer.setSize(w, h, false); this.composer?.setPixelRatio(this.pixelRatio); this.composer?.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  render(dt: number) { if (this.composer) this.composer.render(dt); else this.renderer.render(this.scene, this.camera); }
  dispose() {
    this.ro.disconnect(); this.composer?.dispose();
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments || o instanceof THREE.Points) { o.geometry.dispose(); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m: THREE.Material) => m.dispose()); } });
    this.scene.environment?.dispose(); this.renderer.dispose();
  }
}
