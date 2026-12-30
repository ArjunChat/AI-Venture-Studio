import * as THREE from 'three';
import { mulberry32 } from '../../utils/math';
import { loadLayerStrip } from '../core/assets';
import type { GroundLook } from './Level';
import type { QualityProfile } from './quality';
import { coverMesh, terrainMesh, type TerrainData } from './terrainData';

// Value noise read from a small lookup texture: far cheaper per pixel than hashing.
const NOISE = /* glsl */ `
  uniform sampler2D tNoise;
  float tn(vec2 p){ vec2 i = floor(p), f = p - i; f = f*f*(3.0-2.0*f); return textureLod(tNoise, (i + f + 0.5) / 256.0, 0.0).r; }
  float tf(vec2 p){ return tn(p)*0.55 + tn(p*2.17+7.3)*0.28 + tn(p*4.7+3.1)*0.17; }`;
function noiseTexture() {
  const rnd = mulberry32(77), d = new Uint8Array(256 * 256); for (let i = 0; i < d.length; i++) d[i] = Math.floor(rnd() * 256);
  const t = new THREE.DataTexture(d, 256, 256, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Six PBR layers blended by slope, altitude, painted masks and noise. Layer order: grass, forest, rock, snow, gravel, dirt. */
const VALLEY: GroundLook = { snow: [150, 330], hollows: [70, 120, 0.75], rock: [190, 420], grass: [0.86, 0.98, 0.72], canopy: [120, 230] };
export async function createTerrainMaterial(quality: QualityProfile, look: GroundLook = VALLEY) {
  const f = (n: number) => n.toFixed(3), [s0, s1] = look.snow.map(f), [h0, h1, hk] = look.hollows.map(f), [r0, r1] = look.rock.map(f), [c0, c1] = look.canopy.map(f);
  const size = quality.terrainTexture;
  const [alb, nr] = await Promise.all([loadLayerStrip('terrain_albedo.webp', 6, size, true), loadLayerStrip('terrain_nr.webp', 6, size, false)]);
  const noise = noiseTexture(), m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, envMapIntensity: 0.8 }); m.addEventListener('dispose', () => { alb.dispose(); nr.dispose(); noise.dispose(); });
  m.defines = { ...m.defines, ...(quality.terrainSimple ? { TERRAIN_LOW: 1 } : {}) };
  m.customProgramCacheKey = () => JSON.stringify(look); m.onBeforeCompile = (s) => {
    s.uniforms.tAlb = { value: alb }; s.uniforms.tNR = { value: nr }; s.uniforms.tNoise = { value: noise };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSplat; varying vec3 vSplat, vWP, vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSplat = aSplat; vWP = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      precision highp sampler2DArray; uniform sampler2DArray tAlb, tNR; varying vec3 vSplat, vWP, vWN; vec3 gWN; float gRough;${NOISE}
      void lay(vec2 uv, float i, float w, inout vec3 c, inout vec3 n){ if (w > 0.004) { c += w * texture(tAlb, vec3(uv, i)).rgb; n += w * texture(tNR, vec3(uv, i)).rgb; } }`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 N = normalize(vWN); float dist = distance(vWP, cameraPosition);
        float n1 = tf(vWP.xz * 0.045), n2 = tf(vWP.xz * 0.35 + 11.0), n3 = tf(vWP.xz * 0.006 + 4.0);
        float steep = 1.0 - N.y;
        float snow = smoothstep(${s0}, ${s1}, vWP.y + (n3 - 0.5) * 190.0 + (n1 - 0.5) * 46.0) * (1.0 - smoothstep(0.34, 0.62, steep + (n1 - 0.5) * 0.24));
        snow = max(snow, smoothstep(0.71, 0.77, n1 + (n2 - 0.5) * 0.25) * ${hk} * smoothstep(${h0}, ${h1}, vWP.y) * (1.0 - smoothstep(0.2, 0.4, steep)));
        float rock = smoothstep(0.17, 0.36, steep + (n1 - 0.5) * 0.16 + (n2 - 0.5) * 0.06);
        rock = max(rock, smoothstep(${r0}, ${r1}, vWP.y + (n3 - 0.5) * 150.0) * 0.85);
        float road = smoothstep(0.22, 0.72, vSplat.x + (n2 - 0.5) * 0.4), dirt = smoothstep(0.25, 0.85, vSplat.y + (n1 - 0.5) * 0.5 + (n2 - 0.5) * 0.3), forest = smoothstep(0.15, 0.6, vSplat.z + (n2 - 0.5) * 0.5);
        dirt = max(dirt, smoothstep(0.60, 0.72, n1) * 0.7);
        float w0 = 1.0, w1 = forest, w5 = dirt, w4 = road, w2 = rock * (1.0 - road * 0.9), w3 = snow * (1.0 - road * 0.75);
        w0 *= 1.0 - w1; w0 *= 1.0 - w5; w1 *= 1.0 - w5; w0 *= 1.0 - w2; w1 *= 1.0 - w2; w5 *= 1.0 - w2;
        float kr = 1.0 - w4; w0 *= kr; w1 *= kr; w5 *= kr; w2 *= kr; float ks = 1.0 - w3; w0 *= ks; w1 *= ks; w2 *= ks; w4 *= ks; w5 *= ks;
        vec3 col = vec3(0.0), nrm = vec3(0.0); vec2 uv = vWP.xz * 0.31; float far = smoothstep(22.0, 95.0, dist);
        vec2 uvF = mat2(0.8, 0.6, -0.6, 0.8) * vWP.xz * 0.047;
        #ifndef TERRAIN_LOW
        if (far < 0.99) {
        #endif
          float q = 1.0 - far;
          #ifdef TERRAIN_LOW
          q = 1.0;
          #endif
          lay(uv, 0.0, w0 * q, col, nrm); lay(uv, 1.0, w1 * q, col, nrm); lay(uv * 0.8, 3.0, w3 * q, col, nrm); lay(uv * 1.1, 4.0, w4 * q, col, nrm); lay(uv, 5.0, w5 * q, col, nrm);
        #ifndef TERRAIN_LOW
        }
        if (far > 0.01) { lay(uvF, 0.0, w0 * far, col, nrm); lay(uvF, 1.0, w1 * far, col, nrm); lay(uvF, 3.0, w3 * far, col, nrm); lay(uvF, 4.0, w4 * far, col, nrm); lay(uvF, 5.0, w5 * far, col, nrm); }
        #endif
        if (w2 > 0.004) { // rock is projected from three axes so cliffs do not stretch
          vec3 bw = pow(abs(N), vec3(5.0)); bw /= bw.x + bw.y + bw.z; float lod = smoothstep(45.0, 200.0, dist); vec3 rc = vec3(0.0), rn = vec3(0.0); // two fixed scales cross-fade; scaling uv by distance would smear
          if (lod < 0.99) { float a = 1.0 - lod; lay(vWP.zy * 0.16, 2.0, bw.x * a, rc, rn); lay(vWP.xz * 0.16, 2.0, bw.y * a, rc, rn); lay(vWP.xy * 0.16, 2.0, bw.z * a, rc, rn); }
          if (lod > 0.01) { lay(vWP.zy * 0.031, 2.0, bw.x * lod, rc, rn); lay(vWP.xz * 0.031, 2.0, bw.y * lod, rc, rn); lay(vWP.xy * 0.031, 2.0, bw.z * lod, rc, rn); }
          rc = mix(rc, vec3(dot(rc, vec3(0.33))) * vec3(1.02, 0.99, 0.95), 0.5) * (0.85 + 0.55 * n3);
          float band = tn(vec2(vWP.y * 0.13 + n1 * 5.0 + n3 * 9.0, 3.0)), crag = tf(vec2(vWP.x + vWP.z, vWP.y * 0.45) * 0.055); // strata and weathering break up tiling
          rc *= mix(0.62, 1.28, band) * mix(0.62, 1.35, crag); rc = mix(rc, rc * vec3(1.12, 0.99, 0.84), band * 0.7); col += rc * w2; nrm += rn * w2;
        }
        float ws = w0 + w1 + w2 + w3 + w4 + w5; col /= ws; nrm /= ws;
        col = mix(col, col * vec3(${look.grass.map(f).join(', ')}), (w0 + w1) * 0.6); // cooler alpine grass
        float canopy = smoothstep(200.0, 330.0, dist) * (1.0 - smoothstep(${c0}, ${c1}, vWP.y + (n3 - 0.5) * 120.0)) * (1.0 - smoothstep(0.42, 0.6, steep)) * smoothstep(0.42, 0.55, tf(vWP.xz * 0.012 + 2.0));
        col = mix(col, vec3(0.035, 0.052, 0.026) * (0.6 + 0.9 * tn(vWP.xz * 0.16)), canopy * 0.85); // unresolvable distant forest
        col *= mix(0.72, 1.2, n1) * mix(0.9, 1.1, n3);
        diffuseColor.rgb = col; gRough = clamp(nrm.z, 0.35, 1.0);
        vec2 nn = (nrm.xy * 2.0 - 1.0) * mix(1.25, 0.8, far); gWN = normalize(vec3(N.x + nn.x, N.y, N.z - nn.y));
        #ifndef TERRAIN_LOW
        { // gullies, ribs and ledges the coarse distant mesh cannot hold, fading in where the close-up textures stop reading
          float amt = smoothstep(45.0, 180.0, dist) * (0.35 + 0.65 * w2 / ws) * (1.0 - 0.6 * w3 / ws);
          if (amt > 0.01) {
            #define RELIEF(p) (abs(tf((p).xz * 0.021 + (p).y * 0.004) - 0.5) * 26.0 + abs(tn((p).xz * 0.085 + (p).y * 0.03) - 0.5) * 4.5)
            float e0 = RELIEF(vWP), ex = RELIEF(vWP + vec3(2.5, 0.0, 0.0)), ez = RELIEF(vWP + vec3(0.0, 0.0, 2.5)); vec2 gr = clamp(vec2(ex - e0, ez - e0) / 2.5, -1.4, 1.4) * amt;
            gWN = normalize(gWN - vec3(gr.x, 0.0, gr.y) * 0.85); diffuseColor.rgb *= mix(1.0, clamp(0.72 + e0 * 0.055, 0.6, 1.25), amt * 0.8);
          }
        }
        #endif`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(gRough, 0.6, 0.0);')
      .replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gWN, 0.0)).xyz);');
  };
  return m;
}

function withSkirt(t: TerrainData) {
  const { positions, indices } = terrainMesh(t), n = t.n, ring: number[] = [];
  for (let i = 0; i < n; i++) ring.push(i); for (let j = 1; j < n; j++) ring.push(j * n + n - 1); for (let i = n - 2; i >= 0; i--) ring.push((n - 1) * n + i); for (let j = n - 2; j >= 0; j--) ring.push(j * n);
  const base = n * n, pos = new Float32Array(positions.length + ring.length * 3), idx = new Uint32Array(indices.length + (ring.length - 1) * 6), splat = new Float32Array((base + ring.length) * 3);
  pos.set(positions); idx.set(indices);
  for (let k = 0; k < base; k++) { splat[k * 3] = t.road[k]; splat[k * 3 + 1] = t.dirt[k]; splat[k * 3 + 2] = t.forest[k]; }
  ring.forEach((v, k) => { pos.set([positions[v * 3], positions[v * 3 + 1] - 9, positions[v * 3 + 2]], (base + k) * 3); });
  for (let k = 0, q = indices.length; k < ring.length - 1; k++) { idx.set([ring[k], ring[k + 1], base + k, ring[k + 1], base + k + 1, base + k], q); q += 6; }
  return { pos, idx, splat, base };
}

export function createTerrainMeshes(t: TerrainData, material: THREE.Material) {
  const group = new THREE.Group(); group.name = 'terrain';
  const { pos, idx, splat, base } = withSkirt(t), CH = 50, nor = new Float32Array(pos.length); // near ground, split into cullable chunks
  const full = new THREE.BufferGeometry(); full.setAttribute('position', new THREE.BufferAttribute(pos, 3)); full.setIndex(new THREE.BufferAttribute(idx, 1));
  const surf = new THREE.BufferGeometry(); surf.setAttribute('position', new THREE.BufferAttribute(pos, 3)); surf.setIndex(new THREE.BufferAttribute(idx.subarray(0, (t.n - 1) ** 2 * 6), 1)); surf.computeVertexNormals();
  nor.set(surf.getAttribute('normal').array); for (let k = base; k < pos.length / 3; k++) nor[k * 3 + 1] = 1;
  const attrs = { position: full.getAttribute('position'), normal: new THREE.BufferAttribute(nor, 3), aSplat: new THREE.BufferAttribute(splat, 3) };
  const add = (list: number[] | Uint32Array, shadow: boolean) => {
    const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(attrs)) g.setAttribute(k, a);
    g.setIndex(new THREE.BufferAttribute(list instanceof Uint32Array ? list : new Uint32Array(list), 1));
    const box = new THREE.Box3(), v = new THREE.Vector3(); for (const i of list) box.expandByPoint(v.fromArray(pos, i * 3));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const m = new THREE.Mesh(g, material); m.receiveShadow = true; m.castShadow = shadow; group.add(m);
  };
  for (let cj = 0; cj < t.n - 1; cj += CH) for (let ci = 0; ci < t.n - 1; ci += CH) {
    const list: number[] = [];
    for (let j = cj; j < Math.min(cj + CH, t.n - 1); j++) for (let i = ci; i < Math.min(ci + CH, t.n - 1); i++) { const o = (j * (t.n - 1) + i) * 6; for (let k = 0; k < 6; k++) list.push(idx[o + k]); }
    add(list, true);
  }
  add(idx.slice((t.n - 1) ** 2 * 6), false);

  if (t.cover.length) { // both sides cast, so no sunlight finds its way into the rooms below
    const c = coverMesh(t), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(c.positions, 3)); g.setAttribute('aSplat', new THREE.BufferAttribute(c.splat, 3)); g.setIndex(new THREE.BufferAttribute(c.indices, 1)); g.computeVertexNormals(); const m = new THREE.Mesh(g, material); m.name = 'cover'; m.receiveShadow = m.castShadow = true; group.add(m);
  }

  // Mountain ranges outside the playable square: progressively coarser grid with a hole in the middle.
  const hole = t.half - 10, axis: number[] = []; for (let a = 0; a <= t.half; a += 10) axis.push(a); for (let a = t.half, s = 9; a < 3400; s = Math.min(s * 1.05, 52)) axis.push((a += s));
  const full1 = [...axis.slice(1).reverse().map((a) => -a), ...axis], M = full1.length, fp = new Float32Array(M * M * 3), fi: number[] = [];
  full1.forEach((z, j) => full1.forEach((x, i) => { fp.set([x, t.natural(x, z) - (Math.max(Math.abs(x), Math.abs(z)) < t.half - 5 ? 9 : 0), z], (j * M + i) * 3); }));
  for (let j = 0; j < M - 1; j++) for (let i = 0; i < M - 1; i++) {
    if (full1[i] >= -hole && full1[i + 1] <= hole && full1[j] >= -hole && full1[j + 1] <= hole) continue; // the last ten metres dip under the near mesh and close the seam
    const a = j * M + i; fi.push(a, a + M, a + 1, a + 1, a + M, a + M + 1);
  }
  const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(fp, 3)); fg.setIndex(fi); fg.computeVertexNormals(); fg.setAttribute('aSplat', new THREE.BufferAttribute(new Float32Array(M * M * 3), 3));
  const range = new THREE.Mesh(fg, material); range.name = 'ranges'; group.add(range);
  return group;
}
