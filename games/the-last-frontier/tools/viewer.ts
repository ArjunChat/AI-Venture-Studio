// Development-only inspector, served by `npm run dev` at /viewer.html and never part of the build.
// Exposes window.view(options) so scripts can render any person, pose, outfit or expression deterministically.
import * as THREE from 'three';
import { loadHDR } from '../src/game/core/assets';
import { CharacterController } from '../src/game/characters/CharacterController';
import { DEFAULT_OUTFITS, NPC_OUTFITS, type Customization } from '../src/game/characters/Customization';
import type { Expression, FacePose } from '../src/game/characters/FaceController';
import type { ClipName, MotionInput } from '../src/game/characters/motion';

export interface ViewOptions { who: string; outfit?: Partial<Customization>; yaw?: number; y?: number; d?: number; fov?: number; motion?: MotionInput; clip?: ClipName; seconds?: number; expression?: Expression; mouth?: FacePose; lod?: 0 | 1; slope?: number }
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); document.body.appendChild(r.domElement); r.setSize(innerWidth, innerHeight); r.setPixelRatio(devicePixelRatio); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x59646a); const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 50);
const sun = new THREE.DirectionalLight(0xffdfb8, 3.3); sun.position.set(2.4, 3.1, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -1.3, right: 1.3, top: 2.2, bottom: -1.2 }); sun.shadow.normalBias = 0.012; sun.shadow.bias = -0.0003;
const rim = new THREE.DirectionalLight(0x8fb4e6, 3.2); rim.position.set(-3, 2.6, -2.4); scene.add(sun, rim, new THREE.HemisphereLight(0x9fb4cc, 0x3a3128, 0.35));
const floor = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshStandardMaterial({ color: 0x5a554b, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const env = loadHDR('klippad_sunrise_1_1k.hdr').then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; scene.environment = new THREE.PMREMGenerator(r).fromEquirectangular(t).texture; scene.environmentIntensity = 0.42; });
const cache = new Map<string, CharacterController>(); let shown: CharacterController | null = null;
async function view(o: ViewOptions) {
  await env; let c = cache.get(o.who); const outfit = { ...((DEFAULT_OUTFITS as Record<string, Customization>)[o.who] ?? NPC_OUTFITS[o.who]), ...o.outfit };
  if (!c) { c = await CharacterController.load(o.who, o.who === 'nandita' ? 'f' : 'm', outfit, { emotes: true }); cache.set(o.who, c); } else await c.dress(outfit);
  if (shown && shown !== c) shown.root.removeFromParent(); shown = c; scene.add(c.root); c.root.rotation.y = Math.PI + (o.yaw ?? 0); c.model.setLod(o.lod ?? 0);
  floor.rotation.set(-Math.PI / 2, o.slope ?? 0, 0); c.ground = (x) => (o.slope ? -Math.tan(o.slope) * x : 0);
  c.stand(o.clip ?? 'idle'); c.face.set(o.expression ?? 'neutral'); const n = Math.round((o.seconds ?? 1) * 60);
  for (let i = 0; i < n; i++) { if (o.mouth) c.face.speak(o.mouth); else c.face.speak({}); c.update(o.motion ?? { state: 'idle', speed: 0 }, 1 / 60); }
  cam.fov = o.fov ?? 30; cam.updateProjectionMatrix(); cam.position.set(0, (o.y ?? 0.95) + 0.04, o.d ?? 4); cam.lookAt(0, o.y ?? 0.95, 0); r.render(scene, cam);
  return { ...c.model.stats, calls: r.info.render.calls, tris: r.info.render.triangles, body: c.model.body, parts: c.model.partNames(), anim: c.animation.debug() };
}
declare global { interface Window { view: typeof view } }
window.view = view;
