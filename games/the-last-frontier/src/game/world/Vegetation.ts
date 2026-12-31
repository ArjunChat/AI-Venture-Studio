import * as THREE from 'three';
import { mulberry32 } from '../../utils/math';
import { ASSET_BASE, loadAssetTexture } from '../core/assets';
import { SHARED } from './atmosphere';
import type { PlantLook } from './Level';
import type { QualityProfile } from './quality';
import type { TreeInst } from './structures';
import type { TerrainData } from './terrainData';
import { crossedQuads, treeGeometry, type TreeData } from './treeGeometry';

const loadPlant = async (name: string, srgb: boolean) => { const t = await loadAssetTexture(`vegetation/${name}.webp`, srgb); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; };

interface FoliageOptions { /** Cells of the atlas; plants pick theirs per instance through `aCell`. */ grid?: [number, number]; billboard?: boolean; sway: string; fade?: number; detail: number; alpha: number; size: [number, number]; mip?: number }
/** Shared foliage shading: atlas lookup per instance, wind, needle-level normals, light shining through, crisp alpha at distance. */
function foliage(map: THREE.Texture, normals: THREE.Texture, o: FoliageOptions) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: o.alpha, side: THREE.DoubleSide, roughness: 0.82, envMapIntensity: 0.75, alphaToCoverage: true }), G = o.grid ?? [1, 1];
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = SHARED.time; s.uniforms.tNeedle = { value: normals };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; varying float vShade; attribute float aShade; ${o.grid ? 'attribute float aCell;' : ''}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n${o.grid ? `vMapUv = (vec2(mod(aCell, ${G[0]}.0), ${G[1] - 1}.0 - floor(aCell / ${G[0]}.0)) + vec2(0.004) + uv * 0.992) / vec2(${G[0]}.0, ${G[1]}.0);` : ''}`)
      .replace('#include <beginnormal_vertex>', o.billboard ? `vec3 iw = instanceMatrix[3].xyz, toCam = normalize(vec3(cameraPosition.x - iw.x, 0.0, cameraPosition.z - iw.z)), rgt = vec3(toCam.z, 0.0, -toCam.x); vec3 objectNormal = normalize(toCam * 0.6 + rgt * position.x * 1.3 + vec3(0.0, 0.45, 0.0));` : '#include <beginnormal_vertex>')
      .replace('#include <begin_vertex>', `${o.billboard ? 'vec3 transformed = rgt * position.x + vec3(0.0, position.y, 0.0);' : '#include <begin_vertex>'}
        vShade = aShade; vec3 ip = instanceMatrix[3].xyz; float ph = ip.x * 0.13 + ip.z * 0.17;
        float g = sin(uTime * 0.9 + ph) * 0.6 + sin(uTime * 2.3 + ph * 2.0 + position.y) * 0.4 + sin(uTime * 0.21 + ip.x * 0.02) * 0.5;
        transformed.x += g * ${o.sway}; transformed.z += cos(uTime * 1.1 + ph) * ${o.sway} * 0.6;
        ${o.fade ? `transformed *= 1.0 - smoothstep(${(o.fade * 0.72).toFixed(1)}, ${o.fade.toFixed(1)}, distance(ip.xz, cameraPosition.xz));` : ''}`);
    if (o.billboard) s.vertexShader = s.vertexShader.replace('#include <defaultnormal_vertex>', 'vec3 transformedNormal = (viewMatrix * vec4(objectNormal, 0.0)).xyz;').replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(iw + transformed * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[0].xyz)), 1.0); gl_Position = projectionMatrix * mvPosition;')
      .replace('#include <worldpos_vertex>', '#if defined(USE_SHADOWMAP) || defined(USE_ENVMAP)\nvec4 worldPosition = vec4(iw + transformed * vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[0].xyz)), 1.0);\n#endif');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade; uniform sampler2D tNeedle;')
      .replace('#include <map_fragment>', `#include <map_fragment>\n{ vec2 t = vMapUv * vec2(${o.size[0]}.0, ${o.size[1]}.0); float mip = max(0.0, 0.5 * log2(max(dot(dFdx(t), dFdx(t)), dot(dFdy(t), dFdy(t))))); diffuseColor.a = min(1.0, diffuseColor.a * (1.0 + mip * ${o.mip ?? 0.16})); }\ndiffuseColor.rgb *= vShade; diffuseColor.a *= smoothstep(0.7, 2.8, length(vViewPosition)); // needles right in front of the lens dissolve instead of blocking the view`)
      .replace('#include <normal_fragment_begin>', `float faceDirection = 1.0; vec3 normal = normalize(vNormal); { vec3 nt = texture2D(tNeedle, vMapUv).xyz * 2.0 - 1.0; normal = normalize(normal + vec3(nt.xy, 0.0) * ${o.detail.toFixed(2)}); } vec3 nonPerturbedNormal = normal;`)
      // Thin foliage lit from behind glows; the shadow term of the front light already covers self-shadowed crowns.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\nreflectedLight.directSpecular *= 0.12; reflectedLight.indirectSpecular *= 0.3; reflectedLight.indirectDiffuse *= vec3(0.92, 0.96, 0.72);\n#if NUM_DIR_LIGHTS > 0\n{ float back = pow(max(dot(-geometryViewDir, directionalLights[0].direction), 0.0), 4.0); reflectedLight.directDiffuse += directionalLights[0].color * diffuseColor.rgb * vec3(0.95, 1.0, 0.45) * back * 0.10 * vShade; }\n#endif`);
  };
  m.customProgramCacheKey = () => JSON.stringify(o); return m;
}

/** Shadow pass for plants that share an atlas: without this every bush would cast the shadow of the whole sheet. */
function plantShadow(map: THREE.Texture) {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.4, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCell;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (vec2(mod(aCell, 8.0), 1.0 - floor(aCell / 8.0)) + uv) / vec2(8.0, 2.0);'); };
  return m;
}

export class Vegetation {
  readonly group = new THREE.Group();
  private cells: { near: THREE.Object3D[]; far: THREE.Object3D; x: number; z: number }[] = [];
  private patches: { mesh: THREE.Mesh; x: number; z: number; range: number }[] = [];
  private timer = 0; private near = 60;

  async build(t: TerrainData, trees: TreeInst[], Q: QualityProfile, look: PlantLook = { treeline: [245, 235] }) {
    this.near = Q.treeNear; this.group.name = 'vegetation';
    const [data, br, brN, imp, impN, pl, plN] = await Promise.all([fetch(`${ASSET_BASE}vegetation/trees.json`).then((r) => r.json() as Promise<TreeData>), loadPlant('branches', true), loadPlant('branches_n', false), loadPlant('impostors', true), loadPlant('impostors_n', false), loadPlant('plants', true), loadPlant('plants_n', false)]);
    const geos = data.kinds.map((_, k) => treeGeometry(data, k, Q.treeNear > 40)), mat = foliage(br, brN, { sway: '0.0045 * position.y', detail: 0.42, alpha: 0.4, size: [2048, 1024] }); mat.color.setRGB(0.95, 0.86, 0.56);
    const farMat = foliage(imp, impN, { grid: [8, 1], billboard: true, sway: '0.003 * position.y', detail: 0.6, alpha: 0.42, size: [2048, 512] }); farMat.color.copy(mat.color).multiplyScalar(0.95);
    const quad = crossedQuads([{ yaw: 0 }]); { const s = quad.getAttribute('aShade'); for (let i = 0; i < 4; i++) s.setX(i, 0.95); }
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color(), S = new THREE.Vector3(), P = new THREE.Vector3();
    const tint = (tr: TreeInst) => { const v = 0.84 + ((tr.yaw * 13.7) % 1) * 0.34, dry = (tr.yaw * 5.3) % 1; return col.setRGB(v * (0.94 + dry * 0.2), v, v * (0.96 - dry * 0.14)); }, stretch = (tr: TreeInst) => 0.93 + ((tr.yaw * 3.1) % 1) * 0.16;
    const nearMesh = (kind: number, list: TreeInst[]) => {
      const im = new THREE.InstancedMesh(geos[kind], mat, list.length); im.castShadow = im.receiveShadow = true;
      list.forEach((tr, i) => { im.setMatrixAt(i, m4.compose(P.set(tr.x, tr.y, tr.z), q.setFromAxisAngle(Y, tr.yaw), S.set(tr.s, tr.s * stretch(tr), tr.s))); im.setColorAt(i, tint(tr)); });
      im.computeBoundingSphere(); im.visible = false; this.group.add(im); return im;
    };
    const farMesh = (list: TreeInst[]) => {
      const g = quad.clone(), cell = new Float32Array(list.length), im = new THREE.InstancedMesh(g, farMat, list.length);
      list.forEach((tr, i) => { const K = data.kinds[tr.kind], h = K.height * K.scale * tr.s * stretch(tr), w = K.width * K.scale * tr.s; cell[i] = tr.kind * 2 + (Math.floor(tr.yaw * 7) & 1); im.setMatrixAt(i, m4.compose(P.set(tr.x, tr.y, tr.z), q.identity(), S.set(w, h, w))); im.setColorAt(i, tint(tr)); });
      g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1)); im.computeBoundingSphere(); this.group.add(im); return im;
    };
    const CELL = 34, cells = new Map<string, TreeInst[]>();
    for (const tr of trees) { const k = `${Math.floor(tr.x / CELL)},${Math.floor(tr.z / CELL)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(tr); }
    for (const list of cells.values()) this.cells.push({ x: list.reduce((a, l) => a + l.x, 0) / list.length, z: list.reduce((a, l) => a + l.z, 0) / list.length, near: data.kinds.map((_, k) => list.filter((l) => l.kind === k)).filter((l) => l.length).map((l) => nearMesh(l[0].kind, l)), far: farMesh(list) });

    // Forested slopes beyond the playable area: clustered stands that thin out towards the tree line and on cliffs.
    const rnd = mulberry32(99), outer = new Map<string, TreeInst[]>(); let n = 0;
    for (let i = 0; i < 90000 && n < Q.outerTrees; i++) {
      const a = rnd() * Math.PI * 2, r = t.half + 5 + rnd() ** 1.35 * 560, x = Math.cos(a) * r, z = Math.sin(a) * r, s = rnd(), d = rnd(); if (Math.abs(x) < t.half - 2 && Math.abs(z) < t.half - 2) continue;
      const y = t.natural(x, z), e = 4, sl = Math.hypot(t.natural(x + e, z) - y, t.natural(x, z + e) - y) / e, stand = 0.5 + 0.5 * Math.sin(x * 0.021 + 1 + Math.sin(z * 0.013) * 1.7) * Math.cos(z * 0.019 + Math.sin(x * 0.009) * 2);
      if (y > look.treeline[1] || sl > 1.25 || look.open?.(x, z) || d > (0.12 + stand * 1.1) * (1 - Math.max(0, (y - (look.treeline[0] - 125)) / 125)) * (1.25 - sl * 0.75)) continue;
      const k = `${Math.floor(x / 190)},${Math.floor(z / 190)}`; (outer.get(k) ?? outer.set(k, []).get(k)!).push({ x, y: y - 0.4, z, s: 0.8 + s * 0.75, yaw: a * 40, kind: Math.floor(d * 97) % 4 }); n++;
    }
    for (const l of outer.values()) farMesh(l);
    this.undergrowth(t, data, pl, plN, Q, look);
  }

  /** Bushes, ferns and grass tufts, denser at forest edges and gullies, absent from roads, yards and steep rock. */
  private undergrowth(t: TerrainData, data: TreeData, map: THREE.Texture, normals: THREE.Texture, Q: QualityProfile, look: PlantLook) {
    const tint = look.tint ?? [1, 1, 1], nBush = Math.round(Q.bushes * (look.bushes ?? 1)), nGrass = Math.round(Q.grass * (look.grass ?? 1)), rnd = mulberry32(5), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3(), c = new THREE.Color();
    const at = (a: Float32Array, x: number, z: number) => a[Math.round((z + t.half) / t.cell) * t.n + Math.round((x + t.half) / t.cell)];
    const patchy = (x: number, z: number) => 0.5 + 0.25 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) + 0.25 * Math.cos(z * 0.13 + Math.sin(x * 0.05) * 2.4);
    interface Plant { x: number; z: number; cell: number; w: number; h: number; yaw: number; c: number[] }
    const place = (list: Plant[], geo: THREE.BufferGeometry, mat: THREE.Material, CELL: number, range: number, shadow: boolean, sink: number) => {
      const cells = new Map<string, Plant[]>(); for (const p of list) { const k = `${Math.floor(p.x / CELL)},${Math.floor(p.z / CELL)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(p); }
      for (const l of cells.values()) {
        const g = geo.clone(), cell = new Float32Array(l.length), im = new THREE.InstancedMesh(g, mat, l.length); im.receiveShadow = true; im.castShadow = shadow; if (shadow) im.customDepthMaterial = depth;
        l.forEach((p, i) => { cell[i] = p.cell; im.setMatrixAt(i, m4.compose(P.set(p.x, t.surface(p.x, p.z) - sink * p.h, p.z), q.setFromAxisAngle(Y, p.yaw), S.set(p.w, p.h, p.w))); im.setColorAt(i, c.setRGB(p.c[0] * tint[0], p.c[1] * tint[1], p.c[2] * tint[2])); });
        g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1)); im.computeBoundingSphere(); im.visible = false; this.group.add(im); this.patches.push({ mesh: im, x: im.boundingSphere!.center.x, z: im.boundingSphere!.center.z, range: range + CELL * 0.5 });
      }
    };
    const depth = plantShadow(map), dim = (i: number) => data.plants[i], bushes: Plant[] = [], grass: Plant[] = [], L = t.limit;
    for (let i = 0; i < nBush * 14 && bushes.length < nBush; i++) {
      const x = (rnd() * 2 - 1) * L, z = (rnd() * 2 - 1) * L, r = rnd(), s = rnd(), y = rnd() * 6.28, f = at(t.forest, x, z); if (at(t.dirt, x, z) > 0.3 || t.roadDistance(x, z) < 3.6 || t.padWeight(x, z) > 0.1 || t.normalAt(x, z)[1] < 0.72 || r > 0.1 + patchy(x, z) ** 2 * 0.75 + f * 0.5 || look.bare?.(x, z)) continue;
      const k = f > 0.45 && s < 0.6 ? 4 + (i % 2) : s > 0.86 ? 6 + (i % 2) : i % 4, D = dim(k), z0 = (k < 4 ? 0.5 + s * 0.62 : 0.8 + s * 0.6), v = 0.5 + r * 0.45; bushes.push({ x, z, cell: k, w: D.w * z0, h: D.h * z0, yaw: y, c: k < 4 ? [v * (0.95 + s * 0.3), v, v * 0.8] : k < 6 ? [v * 0.95, v * 0.8, v * 0.7] : [v * 1.1, v, v * 0.85] });
    }
    for (let i = 0; i < nGrass * 5 && grass.length < nGrass; i++) {
      const x = (rnd() * 2 - 1) * L, z = (rnd() * 2 - 1) * L, r = rnd(), s = rnd(), y = rnd() * 6.28, p = patchy(x, z); if (at(t.road, x, z) > 0.12 + r * 0.2 || at(t.dirt, x, z) > 0.2 + r * 0.6 || at(t.forest, x, z) > r * 1.5 || r > 0.35 + p * 0.9 || t.normalAt(x, z)[1] < 0.8 || look.bare?.(x, z)) continue;
      const dry = s < 0.34 + p * 0.3 + (look.dry ?? 0), k = dry ? 8 + (i % 4) : 12 + (i % 4), D = dim(k), z0 = 1.25 + r * 0.95; grass.push({ x, z, cell: k, w: D.w * z0 * 1.35, h: D.h * z0 * (dry ? 1 : 1.35), yaw: y, c: dry ? [0.8 + s * 0.5, 0.68 + s * 0.4, 0.46] : [0.85 + r * 0.4, 0.8 + r * 0.2, 0.5] });
    }
    const big = foliage(map, normals, { grid: [8, 2], sway: '0.035 * uv.y * uv.y', detail: 0.5, alpha: 0.36, size: [2048, 1024], fade: Q.bushRange }), small = foliage(map, normals, { grid: [8, 2], sway: '0.16 * uv.y * uv.y', detail: 0.25, alpha: 0.28, mip: 0.3, size: [2048, 1024], fade: Q.grassRange }); small.alphaToCoverage = true;
    place(bushes, crossedQuads([{ yaw: 0 }, { yaw: 1.05 }, { yaw: 2.09 }]), big, 40, Q.bushRange, Q.msaa > 0, 0.04);
    place(grass, crossedQuads([{ yaw: 0.2, lean: 0.12 }, { yaw: 1.7, lean: -0.1 }, { yaw: 0.9, x: 1.1, z: 0.5, k: 0.85, lean: 0.2 }, { yaw: 2.4, x: 0.95, z: 0.6, k: 0.8 }, { yaw: 2.0, x: -0.6, z: 1.15, k: 0.9, lean: 0.15 }, { yaw: 0.5, x: -0.7, z: 1.0, k: 0.95, lean: -0.1 }, { yaw: 1.2, x: 0.2, z: -1.2, k: 0.7, lean: 0.1 }]), small, 22, Q.grassRange, false, 0.06);
  }

  update(cam: THREE.Vector3, dt: number, force = false) {
    this.timer -= dt; if (this.timer > 0 && !force) return; this.timer = 0.2;
    for (const c of this.cells) { const near = Math.hypot(c.x - cam.x, c.z - cam.z) < this.near; if (near === c.far.visible) { c.far.visible = !near; for (const m of c.near) m.visible = near; } }
    for (const p of this.patches) p.mesh.visible = Math.hypot(p.x - cam.x, p.z - cam.z) < p.range;
  }
}
