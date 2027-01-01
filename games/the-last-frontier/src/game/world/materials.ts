import * as THREE from 'three';
import { mulberry32 } from '../../utils/math';
import { loadTexture } from '../core/assets';
import { SHARED } from './atmosphere';
import type { MatName, SignDef } from './StructureBuilder';

interface Spec { tex?: string; color?: number; /** Brightens dark source scans; applied in linear light. */ gain?: number; rough?: number; metal?: number; normal?: number; grime?: number; emissive?: number; power?: number; double?: boolean; flutter?: boolean }
const SPEC: Record<MatName, Spec> = {
  concrete: { tex: 'concrete_wall_006', color: 0xe4e2dc, grime: 0.6 }, plaster: { tex: 'worn_plaster_wall', color: 0xf2e6d2, grime: 0.9 }, floor: { tex: 'concrete_floor_worn_001', color: 0xb5b0a8, grime: 0.2 },
  olive: { tex: 'green_metal_rust', color: 0x9da282, metal: 0.25, rough: 1.25, grime: 1.1 }, steel: { tex: 'rusty_metal_02', color: 0xb9b7b2, metal: 0.75, grime: 0.4 }, corrugated: { tex: 'worn_corrugated_iron', color: 0xb9bcae, metal: 0.45, grime: 0.9, double: true },
  stone: { tex: 'stone_brick_wall_001', color: 0xd6d6da, gain: 2.3, normal: 1.3, grime: 0.8 }, planks: { tex: 'weathered_brown_planks', color: 0xc9b49c, grime: 0.7 }, slate: { tex: 'roof_slates_02', color: 0x9a979a, normal: 1.4, grime: 0.3 },
  rock: { tex: 'concrete_wall_006', color: 0x857d74, normal: 2.6, rough: 1.1, grime: 0.35 },
  canvas: { tex: 'denim_fabric_05', color: 0xa7a47c, grime: 0.9, double: true }, hesco: { tex: 'denim_fabric_05', color: 0xe0c79c, grime: 1.2, normal: 1.6 }, sandbag: { tex: 'denim_fabric_05', color: 0xe6cfa2, grime: 0.7, normal: 1.5 },
  bark: { tex: 'pine_bark', color: 0xb9aa9c, grime: 0.4 }, rubber: { color: 0x17171a, rough: 0.92, grime: 0.7 }, dark: { color: 0x1c1e1d, rough: 0.7, metal: 0.2, grime: 0.6 }, glass: { color: 0x1a2226, rough: 0.12, metal: 0.55 },
  lamp: { color: 0xfff0d0, emissive: 0xffd9a0, power: 2.6 }, redlamp: { color: 0x7a1208, emissive: 0xff2a12, power: 1.8 }, screen: { color: 0x0c2a22, emissive: 0x4dffc0, power: 0.9 }, white: { color: 0xc9c7bf, rough: 0.75, grime: 0.7 },
  limewash: { tex: 'concrete_wall_006', color: 0xc9d2dc, gain: 6.2, grime: 0.45 }, fieldgreen: { tex: 'concrete_wall_006', color: 0x7f9166, gain: 2, grime: 0.6 }, painted_wood: { tex: 'weathered_brown_planks', color: 0x5f8f9e, gain: 2.4, grime: 0.6 }, weatherboard: { tex: 'weathered_brown_planks', color: 0xe6d9c4, gain: 1.9, grime: 0.55 },
  whitewash: { color: 0xd8d3c4, rough: 0.95 }, net: { color: 0xffffff, rough: 1, double: true }, solar: { color: 0x10182c, rough: 0.18, metal: 0.4 }, hay: { tex: 'denim_fabric_05', color: 0xf0c878, normal: 2, grime: 0.5 }, clay: { color: 0x9c5a38, rough: 0.9, grime: 0.6 },
  water: { color: 0x1b2524, rough: 0.14, metal: 0 }, torrent: { color: 0x5b4a37, rough: 0.42, metal: 0 }, spill: { color: 0x3a4a4e, rough: 0.24, metal: 0 }, flood: { color: 0x141a19, rough: 0.09, metal: 0 }, puddle: { color: 0x26271f, rough: 0.62, metal: 0 }, ice: { color: 0x9fb6c4, rough: 0.22, metal: 0 }, snow: { color: 0xdde4ec, rough: 0.95, grime: 0.22 }, rope: { color: 0x7d7058, rough: 1 }, mapboard: { color: 0xffffff, rough: 0.85 },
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
    const m = new THREE.MeshStandardMaterial({ name, color: s.color ?? 0xffffff, roughness: s.rough ?? 1, metalness: s.metal ?? 0, side: s.double ? THREE.DoubleSide : THREE.FrontSide }); if (s.gain) m.color.multiplyScalar(s.gain);
    if (s.tex) {
      const [d, n, a] = await Promise.all([loadTexture(`${s.tex}_diff.webp`, true), loadTexture(`${s.tex}_nor.webp`), loadTexture(`${s.tex}_arm.webp`)]);
      m.map = d; m.normalMap = n; m.normalScale.setScalar(s.normal ?? 1); m.roughnessMap = a; m.aoMap = a; m.aoMapIntensity = 0.9;
    }
    if (s.emissive !== undefined) { m.emissive.setHex(s.emissive); m.emissiveIntensity = s.power ?? 1; }
    if (name === 'net') { m.map = netTexture(); m.alphaTest = 0.5; m.emissive.setHex(0xffffff); m.emissiveMap = m.map; m.emissiveIntensity = 0.16; } // daylight filtering through
    if (name === 'flood') { m.transparent = true; m.opacity = 0.86; m.envMapIntensity = 0.9; }
    if (name === 'puddle') { m.transparent = true; m.opacity = 0.66; m.envMapIntensity = 0.22; m.depthWrite = false; m.onBeforeCompile = (x) => { // wet ground that thins out unevenly towards its edge
      x.vertexShader = x.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWet; varying vec2 vWhere;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWet = uv * 2.0 - 1.0; vWhere = position.xz;');
      x.fragmentShader = x.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWet; varying vec2 vWhere;').replace('#include <map_fragment>', '#include <map_fragment>\nfloat rag = sin(vWhere.x * 4.1 + sin(vWhere.y * 3.3) * 1.6) * 0.13 + sin(vWhere.y * 7.7 + vWhere.x * 5.3) * 0.07; diffuseColor.a *= 1.0 - smoothstep(0.42 + rag, 0.8 + rag, length(vWet));'); }; }
    if (name === 'torrent' || name === 'spill') { const big = name === 'torrent'; m.envMapIntensity = 0.5; m.onBeforeCompile = (x) => { // thick, fast and uneven: noise that is drawn out along the bed and runs down it, with froth where it breaks
      x.uniforms.uTime = SHARED.time; const N = 'uniform float uTime; varying vec2 vFlow; float th(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); } float tn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(th(i), th(i + vec2(1.0, 0.0)), f.x), mix(th(i + vec2(0.0, 1.0)), th(i + vec2(1.0, 1.0)), f.x), f.y); } float tf(vec2 p){ return tn(p) * 0.52 + tn(p * 2.1 + 7.3) * 0.28 + tn(p * 4.3 + 1.9) * 0.14 + tn(p * 9.1) * 0.06; } float th2(vec2 m){ vec2 q = vec2(m.x * 0.34, m.y * 0.12 - uTime * 1.5); return tf(q + tn(q * 0.7) * 1.6); }';
      x.vertexShader = x.vertexShader.replace('#include <common>', '#include <common>\n' + N).replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = uv / 0.35; transformed.y += (th2(vFlow) - 0.5) * ' + (big ? '2.2' : '0.7') + ';');
      x.fragmentShader = x.fragmentShader.replace('#include <common>', '#include <common>\n' + N)
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat hh = th2(vFlow), fr = tf(vFlow * vec2(1.7, 0.7) - vec2(0.0, uTime * 6.0)); float froth = smoothstep(0.52, 0.74, hh * 0.62 + fr * 0.5); diffuseColor.rgb = mix(diffuseColor.rgb * (0.45 + hh), ' + (big ? 'vec3(0.5, 0.44, 0.36)' : 'vec3(0.66, 0.7, 0.7)') + ', froth * 0.7);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float e = 0.35, a = th2(vFlow) + fr * 0.18, bx = th2(vFlow + vec2(e, 0.0)) + tf((vFlow + vec2(e, 0.0)) * vec2(1.7, 0.7) - vec2(0.0, uTime * 6.0)) * 0.18 - a, by = th2(vFlow + vec2(0.0, e)) + tf((vFlow + vec2(0.0, e)) * vec2(1.7, 0.7) - vec2(0.0, uTime * 6.0)) * 0.18 - a; normal = normalize(normal - (viewMatrix * vec4(bx, 0.0, by, 0.0)).xyz * 3.2); }'); }; }
    if (name === 'water' || name === 'flood') { m.envMapIntensity = 0.55; m.onBeforeCompile = (x) => { // small standing and running waves; there is no refraction, only a dark bed
      x.uniforms.uTime = SHARED.time; x.vertexShader = x.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = uv;');
      x.fragmentShader = x.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFlow; uniform float uTime; float wv(vec2 p){ return sin(p.x * 9.0 + p.y * 3.1 + sin(p.y * 7.3 + uTime * 1.3) * 1.4) * 0.4 + sin(p.y * 23.0 - uTime * 5.0 + sin(p.x * 11.0 + p.y * 1.7) * 2.3) * 0.35 + sin(p.y * 51.0 - uTime * 8.0 + p.x * 17.0) * 0.25; }')
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat calm = 1.0 - smoothstep(0.012, 0.07, length(fwidth(vFlow))); /* waves smaller than a pixel are not drawn: far water would shimmer in stripes */ float foam = mix(0.02, smoothstep(0.72, 0.98, wv(vFlow * vec2(1.7, 0.8) + 3.0) * 0.5 + 0.5) * 0.22, calm) + smoothstep(0.42, 0.5, abs(vFlow.x - 0.5)) * 0.12; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.46, 0.46), foam);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n{ float e = 0.02, a = wv(vFlow), bx = wv(vFlow + vec2(e, 0.0)) - a, by = wv(vFlow + vec2(0.0, e)) - a; normal = normalize(normal + (viewMatrix * vec4(bx, 0.0, by, 0.0)).xyz * 0.16 * calm); }');
    }; }
    if (s.grime || s.flutter) weather(m, s.grime ?? 0.15, !!s.flutter);
    out[name] = m;
  }));
  return out;
}

/** Camouflage net: garnish strips scattered over an open mesh, drawn at runtime. */
function netTexture() {
  const N = 512, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d')!, rnd = mulberry32(12), tones = ['#4c5433', '#5f6340', '#3c4429', '#6d6243', '#51492f'];
  g.strokeStyle = '#3a3d28'; g.lineWidth = 3; for (let i = 0; i <= N; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, N); g.moveTo(0, i); g.lineTo(N, i); g.stroke(); }
  for (let i = 0; i < 620; i++) { const x = rnd() * N, y = rnd() * N, a = rnd() * 6.3, w = 26 + rnd() * 34, h = 9 + rnd() * 13; g.fillStyle = tones[Math.floor(rnd() * tones.length)]; for (const ox of [0, -N, N]) for (const oy of [0, -N, N]) { if (Math.abs(x + ox - N / 2) > N / 2 + 50 || Math.abs(y + oy - N / 2) > N / 2 + 50) continue; g.save(); g.translate(x + ox, y + oy); g.rotate(a); g.beginPath(); g.ellipse(0, 0, w / 2, h / 2, 0, 0, 6.3); g.fill(); g.restore(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

/** Painted sign / whiteboard textures are drawn at runtime, so no external artwork is involved. */
/** Small things that are meant to be read from close by: an enamel sign half painted over, a stamped steel tag, a ruled register. */
function foundTexture(lines: string[], style: 'enamel' | 'tag' | 'register' | 'gauge', w: number, h: number) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * h) / w); const g = c.getContext('2d')!, W = c.width, H = c.height; let n = 7; const r = () => (n = (n * 16807) % 2147483647) / 2147483647; g.textBaseline = 'middle';
  if (style === 'gauge') { // painted by hand, renewed where the water usually stands, and stained up to where it stood until lately
    c.width = 256; c.height = Math.round((256 * h) / w); const W = c.width, H = c.height; g.fillStyle = '#d6d2c2'; g.fillRect(0, 0, W, H); g.textBaseline = 'middle'; const n = lines.length; g.font = `600 ${W * 0.46}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    lines.forEach((l, i) => { const y = ((i + 0.5) / n) * H; g.fillStyle = i ? '#1d2a33' : '#8c2f22'; g.fillText(l, W * 0.56, y); for (let k = 0; k < 5; k++) { g.fillRect(0, ((i + k / 5) / n) * H, W * (k ? 0.22 : 0.46), H / n / 11); } });
    const s = g.createLinearGradient(0, H * 0.3, 0, H); s.addColorStop(0, 'rgba(70,62,44,0)'); s.addColorStop(0.06, 'rgba(70,62,44,.62)'); s.addColorStop(1, 'rgba(52,58,40,.7)'); g.fillStyle = s; g.fillRect(0, H * 0.3, W, H); for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(60,50,30,${r() * 0.3})`; g.fillRect(r() * W, r() * H, 3 + r() * 14, 4 + r() * 40); }
  } else if (style === 'enamel') {
    g.fillStyle = '#d9d5c4'; g.fillRect(0, 0, W, H); g.strokeStyle = '#233a55'; g.lineWidth = 14; g.strokeRect(26, 26, W - 52, H - 52); g.fillStyle = '#233a55'; g.font = `600 ${H * 0.36}px "Barlow Condensed", "Arial Narrow", sans-serif`;
    const [a, b] = [lines[0].slice(0, 7), lines[0].slice(8)]; g.fillText(a, W * 0.09, H * 0.32); const top = W * 0.09 + g.measureText(a).width + 34; g.fillText(b + 'OT', W * 0.09, H * 0.66, W * 1.16);
    const edge = W * 0.09 + Math.min(1, (W * 1.16) / g.measureText(b + 'OT').width) * g.measureText(b).width + 5; g.fillStyle = '#4d5743'; g.beginPath(); g.moveTo(W, 0); g.lineTo(top, 0); for (let y = 0; y <= H; y += H / 26) g.lineTo((y < H * 0.44 ? top : edge) + (y < H * 0.44 || y > H * 0.84 ? r() * 26 : r() * 6), y); g.lineTo(W, H); g.fill();
    for (let i = 0; i < 130; i++) { g.fillStyle = `rgba(${60 + r() * 20},${70 + r() * 20},55,.35)`; g.fillRect(edge + 30 + r() * (W - edge), r() * H, 30 + r() * 160, 2 + r() * 3); }
    for (const [x, y] of [[62, 62], [62, H - 62], [330, 34], [500, H - 32]]) { g.fillStyle = '#6b3a20'; g.beginPath(); g.ellipse(x, y, 10 + r() * 14, 8 + r() * 10, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(107,58,32,.3)'; g.fillRect(x - 4, y, 7, 40 + r() * 50); }
  } else if (style === 'tag') {
    g.fillStyle = '#8b8d8a'; g.fillRect(0, 0, W, H); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '255,255,255' : '20,20,20'},${r() * 0.07})`; g.fillRect(r() * W, r() * H, 40 + r() * 200, 1.5); }
    for (const y of [0.2, 0.36]) { g.save(); g.translate(W / 2, H * y); g.fillStyle = '#b3b5b0'; g.fillRect(-W * 0.36, -H * 0.06, W * 0.72, H * 0.12); for (let i = 0; i < 170; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '235,236,230' : '70,72,70'},.4)`; g.save(); g.translate((r() - 0.5) * W * 0.72, (r() - 0.5) * H * 0.12); g.rotate(-0.5 + r() * 0.16); g.fillRect(-28, -1, 56, 2.5); g.restore(); } g.restore(); }
    g.textAlign = 'center'; g.font = `600 ${H * 0.46}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.fillStyle = 'rgba(240,240,232,.75)'; g.fillText(lines[0], W / 2 + 4, H * 0.7 + 5); g.fillStyle = '#1c1d1c'; g.fillText(lines[0], W / 2, H * 0.7); for (const x of [0.07, 0.93]) { g.beginPath(); g.arc(W * x, H * 0.14, 18, 0, 7); g.fill(); }
  } else {
    g.fillStyle = '#cfc6a8'; g.fillRect(0, 0, W, H); g.fillStyle = 'rgba(60,45,25,.28)'; g.fillRect(W / 2 - 7, 0, 14, H); g.fillStyle = '#4a4638'; g.font = `600 30px "Barlow Condensed", "Arial Narrow", sans-serif`; for (const x of [0.04, 0.54]) g.fillText('VEHICLE     IN     OUT     SIGNED', W * x, 38);
    const script = (x: number, y: number, wide: number, seed: number, ink: string) => { g.strokeStyle = ink; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); for (let i = 1; i < 16; i++) g.lineTo(x + (wide * i) / 16, y + Math.sin(i * (1.7 + seed)) * 9 * Math.cos(i * seed)); g.stroke(); };
    for (let i = 0; i < 12; i++) { const y = 82 + i * ((H - 100) / 12); g.fillStyle = 'rgba(70,90,120,.35)'; g.fillRect(20, y + 18, W - 40, 1.5); for (const [k, x] of [[0, 0.04], [1, 0.54]]) { const car = k === 1 && i === 7, lorry = !car && (i + k) % 3 === 1, ink = car ? '#1b2a5a' : '#33312c'; script(W * x, y, 90, 0.4 + i * 0.13, ink); script(W * x + 125, y, 45, 0.9, ink); script(W * x + 205, y, 45, 0.9, ink); if (lorry) { g.save(); g.translate(W * x + 345, y); g.rotate(-0.06 + r() * 0.12); g.strokeStyle = '#7d2f2a'; g.lineWidth = 3; g.strokeRect(-55, -14, 110, 28); g.fillStyle = '#7d2f2a'; g.fillRect(-42, -5, 84, 3); g.fillRect(-42, 4, 60, 3); g.restore(); } else for (const s of car ? [0, 70] : [0]) script(W * x + 295 + s, y, car ? 60 : 110, car ? 0.77 : 0.3 + r(), ink); } }
  }
  return c;
}
export function signCanvas(lines: string[], style: SignDef['style'], w: number, h: number): HTMLCanvasElement {
  if (style === 'enamel' || style === 'tag' || style === 'register' || style === 'gauge') return foundTexture(lines, style, w, h);
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * h) / w);
  const g = c.getContext('2d')!; g.fillStyle = style === 'board' ? '#38422d' : style === 'terminal' ? '#04150f' : style === 'stone' ? '#ece6d4' : style === 'burnt' ? '#a07a55' : '#20241f'; g.fillRect(0, 0, c.width, c.height);
  if (style === 'burnt') for (let i = 0; i < 150; i++) { const y = Math.random() * c.height; g.strokeStyle = `rgba(${70 + Math.random() * 50},45,25,${0.08 + Math.random() * 0.2})`; g.lineWidth = 1 + Math.random() * 4; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(c.width * 0.3, y + 14 * Math.random(), c.width * 0.6, y - 14 * Math.random(), c.width, y + 6); g.stroke(); } // planed wood, with its grain
  if (style === 'board') { g.strokeStyle = '#cfc6a4'; g.lineWidth = 10; g.strokeRect(22, 22, c.width - 44, c.height - 44); }
  const lh = c.height / (lines.length + 0.9); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = style === 'terminal' ? '#7dffc9' : style === 'stone' ? '#1d1c1a' : style === 'burnt' ? '#1a0f08' : '#ddd4b2';
  lines.forEach((t, i) => { const size = lh * (style === 'burnt' ? 0.62 : i === 0 ? 0.72 : 0.46); g.font = `600 ${size}px "Barlow Condensed", "Arial Narrow", sans-serif`; const k = Math.min(1, (c.width * 0.88) / g.measureText(t).width); g.font = `600 ${size * k}px "Barlow Condensed", "Arial Narrow", sans-serif`; g.fillText(t, c.width / 2, lh * (i + 0.95)); });
  g.globalCompositeOperation = 'multiply'; if (style !== 'terminal') for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${60 + Math.random() * 60},${50 + Math.random() * 40},40,${Math.random() * 0.22})`; g.fillRect(Math.random() * c.width, Math.random() * c.height, Math.random() * 26, 1 + Math.random() * 4); }
  return c;
}
