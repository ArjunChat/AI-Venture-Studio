import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const ASSET_BASE = `${import.meta.env.BASE_URL}assets/`;
const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const texLoader = new THREE.TextureLoader();
const gltfs = new Map<string, Promise<GLTF>>(), textures = new Map<string, Promise<THREE.Texture>>();

export const loadGLTF = (path: string) => { let p = gltfs.get(path); if (!p) { p = gltfLoader.loadAsync(ASSET_BASE + path); p.catch(() => gltfs.delete(path)); gltfs.set(path, p); } return p; };
export const loadTexture = (path: string, srgb = false) => loadAssetTexture(`textures/${path}`, srgb);
export function loadAssetTexture(path: string, srgb = false) {
  let p = textures.get(path);
  if (!p) { p = texLoader.loadAsync(ASSET_BASE + path).then((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }); textures.set(path, p); p.catch(() => textures.delete(path)); }
  return p;
}
export const loadHDR = (path: string) => new HDRLoader().loadAsync(`${ASSET_BASE}env/${path}`);

/** Anisotropic filtering level for surfaces; the Low tier turns it off. Set before loading. */
let anisotropy = 8;
export const setAnisotropy = (n: number) => { anisotropy = n; textures.forEach((p) => void p.then((t) => { if (t.anisotropy !== n) { t.anisotropy = n; t.needsUpdate = true; } })); };

/** Vertically stacked layer strip -> array texture. */
export async function loadLayerStrip(path: string, layers: number, size: number, srgb: boolean) {
  const img = await new THREE.ImageLoader().loadAsync(`${ASSET_BASE}textures/${path}`);
  const c = document.createElement('canvas'); c.width = size; c.height = size * layers;
  const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, size, size * layers);
  const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, size, size * layers).data.buffer), size, size, layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true; return t;
}

/** Half-size copies for the Low preset, one for each picture however many people share it. */
const halves = new Map<THREE.Texture, THREE.Texture>();
export function halved(t: THREE.Texture) {
  let h = halves.get(t); if (h) return h; const i = t.image as ImageBitmap | HTMLImageElement | undefined; if (!i?.width || i.width < 2048) return t;
  const c = document.createElement('canvas'); c.width = i.width / 2; c.height = i.height / 2; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height);
  h = t.clone(); h.source = new THREE.Source(c); h.needsUpdate = true; halves.set(t, h); return h;
}

/** Frees the graphics memory of every model and picture kept for sharing. They stay ready in main memory, and go back to the graphics card when they are next drawn. */
export async function releaseShared() {
  const models = await Promise.allSettled(gltfs.values()), pictures = await Promise.allSettled(textures.values());
  for (const g of models) if (g.status === 'fulfilled') g.value.scene.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; o.geometry.dispose(); for (const m of [o.material].flat() as THREE.Material[]) for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose(); });
  for (const t of halves.values()) t.dispose();
  for (const t of pictures) if (t.status === 'fulfilled') t.value.dispose();
}
