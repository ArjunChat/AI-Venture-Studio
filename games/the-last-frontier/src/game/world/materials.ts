import * as THREE from 'three';
import { loadTexture } from '../core/assets';
import { SHARED } from './atmosphere';
import type { MatName } from './StructureBuilder';

interface Spec { tex?: string; color?: number; rough?: number; metal?: number; normal?: number; grime?: number; emissive?: number; power?: number; double?: boolean; flutter?: boolean }
const SPEC: Record<MatName, Spec> = {
  concrete: { tex: 'concrete_wall_006', color: 0xcfcac2, grime: 1 }, plaster: { tex: 'worn_plaster_wall', color: 0xf2e6d2, grime: 0.9 }, floor: { tex: 'concrete_floor_worn_001', color: 0xb5b0a8, grime: 0.2 },
  olive: { tex: 'green_metal_rust', color: 0x9da282, metal: 0.25, rough: 1.25, grime: 1.1 }, steel: { tex: 'rusty_metal_02', color: 0xb9b7b2, metal: 0.75, grime: 0.4 }, corrugated: { tex: 'worn_corrugated_iron', color: 0xb9bcae, metal: 0.45, grime: 0.9, double: true },
  stone: { tex: 'stone_brick_wall_001', color: 0xe2dbd0, normal: 1.3, grime: 0.8 }, planks: { tex: 'weathered_brown_planks', color: 0xc9b49c, grime: 0.7 }, slate: { tex: 'roof_slates_02', color: 0x9a979a, normal: 1.4, grime: 0.3 },
  canvas: { tex: 'denim_fabric_05', color: 0xa7a47c, grime: 0.9, double: true }, hesco: { tex: 'denim_fabric_05', color: 0xe0c79c, grime: 1.2, normal: 1.6 }, sandbag: { tex: 'denim_fabric_05', color: 0xe6cfa2, grime: 0.7, normal: 1.5 },
  bark: { tex: 'pine_bark', color: 0xb9aa9c, grime: 0.4 }, rubber: { color: 0x17171a, rough: 0.92, grime: 0.7 }, dark: { color: 0x1c1e1d, rough: 0.7, metal: 0.2, grime: 0.6 }, glass: { color: 0x1a2226, rough: 0.12, metal: 0.55 },
  lamp: { color: 0xfff0d0, emissive: 0xffd9a0, power: 2.6 }, redlamp: { color: 0x7a1208, emissive: 0xff2a12, power: 1.8 }, screen: { color: 0x0c2a22, emissive: 0x4dffc0, power: 0.9 }, white: { color: 0xc9c7bf, rough: 0.75, grime: 0.7 },
  rope: { color: 0x7d7058, rough: 1 }, mapboard: { color: 0xffffff, rough: 0.85 },
  cloth_red: { color: 0xa83224, rough: 1, double: true, flutter: true }, cloth_blue: { color: 0x2c5790, rough: 1, double: true, flutter: true }, cloth_yellow: { color: 0xd0a032, rough: 1, double: true, flutter: true }, cloth_white: { color: 0xd9d4c8, rough: 1, double: true, flutter: true }, cloth_green: { color: 0x3f7748, rough: 1, double: true, flutter: true },
};

/** World-space dirt build-up near the ground, rain streaks on walls and broken-up roughness. */
function weather(m: THREE.MeshStandardMaterial, grime: number, flutter: boolean) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = SHARED.time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aAbove; varying float vAbove; varying vec3 vWW, vWWN; uniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvAbove = aAbove; vWW = (modelMatrix * vec4(position, 1.0)).xyz; vWWN = normal;${flutter ? '\nfloat fl = sin(uTime * 5.0 + position.x * 2.1 + position.z * 1.7 + position.y * 3.0); transformed.xz += normal.xz * fl * 0.07 * (1.0 - uv.y);' : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vAbove; varying vec3 vWW, vWWN;
      float gh(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float gn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f); return mix(mix(mix(gh(i), gh(i+vec3(1,0,0)), f.x), mix(gh(i+vec3(0,1,0)), gh(i+vec3(1,1,0)), f.x), f.y), mix(mix(gh(i+vec3(0,0,1)), gh(i+vec3(1,0,1)), f.x), mix(gh(i+vec3(0,1,1)), gh(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float g1 = gn(vWW * 0.9) * 0.6 + gn(vWW * 3.7) * 0.4, streak = gn(vec3(vWW.x * 5.0, vWW.y * 0.35, vWW.z * 5.0));
        float wallness = 1.0 - abs(vWWN.y), dirtG = (1.0 - smoothstep(0.0, 1.1, vAbove + (g1 - 0.5) * 1.1)) * 0.75, dirtS = smoothstep(0.52, 0.85, streak) * wallness * 0.38, dirtT = smoothstep(0.45, 0.75, g1) * max(vWWN.y, 0.0) * 0.4;
        float grime = clamp((dirtG + dirtS + dirtT) * ${grime.toFixed(2)}, 0.0, 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.088, 0.06) * (0.6 + g1), grime) * (0.84 + 0.3 * g1);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + grime * 0.35 + (g1 - 0.5) * 0.12, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - grime;');
  };
  m.customProgramCacheKey = () => `weather${grime}${flutter}`;
}

export async function createStructureMaterials(): Promise<Record<MatName, THREE.MeshStandardMaterial>> {
  const out = {} as Record<MatName, THREE.MeshStandardMaterial>;
  await Promise.all((Object.entries(SPEC) as [MatName, Spec][]).map(async ([name, s]) => {
    const m = new THREE.MeshStandardMaterial({ name, color: s.color ?? 0xffffff, roughness: s.rough ?? 1, metalness: s.metal ?? 0, side: s.double ? THREE.DoubleSide : THREE.FrontSide });
    if (s.tex) {
      const [d, n, a] = await Promise.all([loadTexture(`${s.tex}_diff.webp`, true), loadTexture(`${s.tex}_nor.webp`), loadTexture(`${s.tex}_arm.webp`)]);
      m.map = d; m.normalMap = n; m.normalScale.setScalar(s.normal ?? 1); m.roughnessMap = a; m.aoMap = a; m.aoMapIntensity = 0.9;
    }
    if (s.emissive !== undefined) { m.emissive.setHex(s.emissive); m.emissiveIntensity = s.power ?? 1; }
    if (s.grime || s.flutter) weather(m, s.grime ?? 0.15, !!s.flutter);
    out[name] = m;
  }));
  return out;
}

/** Painted sign / whiteboard textures are drawn at runtime, so no external artwork is involved. */
export function signTexture(lines: string[], style: 'board' | 'stencil' | 'terminal', w: number, h: number) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * h) / w);
  const g = c.getContext('2d')!; g.fillStyle = style === 'board' ? '#38422d' : style === 'terminal' ? '#04150f' : '#20241f'; g.fillRect(0, 0, c.width, c.height);
  if (style === 'board') { g.strokeStyle = '#cfc6a4'; g.lineWidth = 10; g.strokeRect(22, 22, c.width - 44, c.height - 44); }
  const lh = c.height / (lines.length + 0.9); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = style === 'terminal' ? '#7dffc9' : '#ddd4b2';
  lines.forEach((t, i) => { const size = lh * (i === 0 ? 0.72 : 0.46); g.font = `600 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`; const k = Math.min(1, (c.width * 0.88) / g.measureText(t).width); g.font = `600 ${size * k}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.fillText(t, c.width / 2, lh * (i + 0.95)); });
  g.globalCompositeOperation = 'multiply'; if (style !== 'terminal') for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${60 + Math.random() * 60},${50 + Math.random() * 40},40,${Math.random() * 0.22})`; g.fillRect(Math.random() * c.width, Math.random() * c.height, Math.random() * 26, 1 + Math.random() * 4); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
