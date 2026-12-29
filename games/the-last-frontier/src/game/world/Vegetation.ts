import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../utils/math';
import { loadTexture } from '../core/assets';
import { SHARED } from './atmosphere';
import type { TreeInst } from './structures';
import { naturalHeight, type TerrainData } from './terrainData';

/** Conifer built from a tapered trunk and drooping branch cards. Group 0 = bark, group 1 = foliage. */
function conifer(seed: number, whorls: number, perWhorl: number, spread: number, height: number, segs: number) {
  const rnd = mulberry32(seed), trunk = new THREE.CylinderGeometry(0.03, 0.24, height, segs, 3).translate(0, height / 2, 0), cards: THREE.BufferGeometry[] = [];
  { const uv = trunk.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.5, uv.getY(i) * height * 0.8); }
  for (let w = 0; w < whorls; w++) {
    const f = w / (whorls - 1), y = height * (0.13 + 0.83 * f), len = spread * Math.pow(1 - f * 0.93, 0.85) * (0.85 + rnd() * 0.3), n = Math.max(3, Math.round(perWhorl * (1 - f * 0.4)));
    for (let i = 0; i < n; i++) {
      const L = len * (0.8 + rnd() * 0.35), g = new THREE.PlaneGeometry(L * 0.92, L, 2, segs > 5 ? 2 : 1), p = g.getAttribute('position');
      g.rotateX(-Math.PI / 2).translate(0, 0, -L / 2 + 0.05); // tip points to -Z
      for (let k = 0; k < p.count; k++) { const d = -p.getZ(k) / L, x = p.getX(k) / L; p.setY(k, p.getY(k) - d * d * L * 0.3 - Math.abs(x) * L * 0.28); }
      g.rotateZ((i % 2 ? 1 : -1) * (0.25 + rnd() * 0.5)).rotateX(0.2 - f * 0.3 + (rnd() - 0.5) * 0.24).rotateY((i / n) * Math.PI * 2 + w * 1.9 + rnd() * 0.6).translate(0, y, 0);
      const nr = g.getAttribute('normal'); // normals follow the crown volume, which reads far softer than flat cards
      for (let k = 0; k < p.count; k++) { const nx = p.getX(k), ny = (p.getY(k) - y) * 0.6 + spread * 0.42, nz = p.getZ(k), l = Math.hypot(nx, ny, nz); nr.setXYZ(k, nx / l, ny / l, nz / l); }
      cards.push(g);
    }
  }
  const foliage = mergeGeometries(cards)!, t = trunk;
  const out = mergeGeometries([t, foliage], true)!; cards.forEach((c) => c.dispose()); return out;
}

const SWAY = (amp: string) => `#include <begin_vertex>
  #ifdef USE_INSTANCING
    vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]); float ph = ip.x * 0.13 + ip.z * 0.17;
    float g = sin(uTime * 0.9 + ph) * 0.6 + sin(uTime * 2.3 + ph * 2.0 + position.y) * 0.4;
    transformed.x += g * ${amp}; transformed.z += cos(uTime * 1.1 + ph) * ${amp} * 0.6;
  #endif`;

export class Vegetation {
  readonly group = new THREE.Group();
  private cells: { near: THREE.InstancedMesh[]; far: THREE.InstancedMesh[]; c: THREE.Vector3 }[] = [];
  private grass: { mesh: THREE.InstancedMesh; c: THREE.Vector3 }[] = [];
  private timer = 0;

  async build(t: TerrainData, trees: TreeInst[], quality: 'low' | 'medium' | 'high', renderer: THREE.WebGLRenderer) {
    const [branch, bd, bn] = await Promise.all([loadTexture('conifer_branch.webp', true), loadTexture('pine_bark_diff.webp', true), loadTexture('pine_bark_nor.webp')]);
    branch.wrapS = branch.wrapT = THREE.ClampToEdgeWrapping;
    const bark = new THREE.MeshStandardMaterial({ map: bd, normalMap: bn, roughness: 0.95, color: 0xa89a8e });
    const leaf = new THREE.MeshStandardMaterial({ map: branch, alphaTest: 0.36, side: THREE.DoubleSide, roughness: 0.86, color: 0xc2cba4, envMapIntensity: 0.7 });
    leaf.onBeforeCompile = (s) => {
      s.uniforms.uTime = SHARED.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vCrown;').replace('#include <begin_vertex>', `${SWAY('0.012 * position.y')}\nvCrown = clamp(length(position.xz) / 2.2, 0.0, 1.0);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCrown;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <map_fragment>', '#include <map_fragment>\n{ vec2 t = vMapUv * 512.0; float mip = max(0.0, 0.5 * log2(max(dot(dFdx(t), dFdx(t)), dot(dFdy(t), dFdy(t))))); diffuseColor.a *= 1.0 + mip * 0.42; }\ndiffuseColor.rgb *= 0.34 + 0.86 * vCrown;'); // interior of the crown is self-shadowed
    };
    const mats = [bark, leaf];
    const near = [conifer(1, 20, 7, 2.5, 11, 6), conifer(2, 24, 6, 1.95, 13, 6), conifer(3, 17, 7, 2.9, 9.5, 6)], imp = this.bakeImpostors(renderer, near, mats);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    const S = new THREE.Vector3(), P = new THREE.Vector3();
    const inst = (kind: number, list: TreeInst[], isNear: boolean) => {
      const im = new THREE.InstancedMesh(isNear ? near[kind] : imp.geo[kind], isNear ? mats : imp.mat, list.length); im.castShadow = im.receiveShadow = isNear;
      list.forEach((tr, i) => { im.setMatrixAt(i, m4.compose(P.set(tr.x, tr.y, tr.z), isNear ? q.setFromAxisAngle(Y, tr.yaw) : q.identity(), S.set(tr.s, tr.s * (0.92 + ((i * 7) % 5) * 0.05), tr.s))); const v = 0.78 + ((i * 13) % 11) * 0.035; im.setColorAt(i, col.setRGB(v * 1.02, v, v * 0.9)); });
      im.computeBoundingSphere(); im.boundingSphere!.radius += 6; this.group.add(im); return im;
    };
    const CELL = 50, cells = new Map<string, TreeInst[]>();
    for (const tr of trees) { const k = `${Math.floor(tr.x / CELL)},${Math.floor(tr.z / CELL)}`; (cells.get(k) ?? cells.set(k, []).get(k)!).push(tr); }
    for (const list of cells.values()) {
      const c = new THREE.Vector3(); list.forEach((l) => c.add(new THREE.Vector3(l.x, l.y, l.z))); c.divideScalar(list.length);
      const by = [0, 1, 2].map((k) => list.filter((l) => l.kind === k)).filter((l) => l.length);
      this.cells.push({ c, near: by.map((l) => inst(l[0].kind, l, true)), far: by.map((l) => inst(l[0].kind, l, false)) });
    }
    // Forested slopes beyond the playable area
    const rnd = mulberry32(99), outer: TreeInst[] = [], target = quality === 'low' ? 2600 : 5200;
    for (let i = 0; i < 60000 && outer.length < target; i++) {
      const a = rnd() * Math.PI * 2, r = 215 + rnd() ** 1.5 * 430, x = Math.cos(a) * r, z = Math.sin(a) * r, s = rnd(); if (Math.abs(x) < 204 && Math.abs(z) < 204) continue;
      const y = naturalHeight(x, z), e = 3, sl = Math.hypot(naturalHeight(x + e, z) - y, naturalHeight(x, z + e) - y) / e; if (y > 190 || sl > 1.15 || Math.sin(x * 0.021 + 1) * Math.cos(z * 0.017) < -0.25) continue;
      outer.push({ x, y: y - 0.4, z, s: 0.95 + s * 0.8, yaw: a * 40, kind: i % 3 });
    }
    for (const qx of [-1, 1]) for (const qz of [-1, 1]) for (const k of [0, 1, 2]) { const l = outer.filter((o) => (o.x < 0 ? -1 : 1) === qx && (o.z < 0 ? -1 : 1) === qz && o.kind === k); if (l.length) inst(k, l, false); }
    this.buildGrass(t, quality === 'low' ? 7000 : quality === 'medium' ? 22000 : 40000);
  }

  /** Distant trees: each species is rendered once into an atlas, then drawn as a camera-facing quad with volumetric normals. */
  private bakeImpostors(renderer: THREE.WebGLRenderer, geos: THREE.BufferGeometry[], [bark, leaf]: THREE.MeshStandardMaterial[]) {
    const W = 6.8, H = 13.6, rt = new THREE.WebGLRenderTarget(768, 512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, samples: 4 });
    const flatBark = new THREE.MeshBasicMaterial({ map: bark.map, color: bark.color }), flatLeaf = new THREE.MeshBasicMaterial({ map: leaf.map, color: leaf.color, alphaTest: 0.3, side: THREE.DoubleSide });
    flatLeaf.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCrown;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCrown = clamp(length(position.xz) / 2.2, 0.0, 1.0);'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCrown;').replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.34 + 0.86 * vCrown;'); };
    const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H, 0, 0, 40), scene = new THREE.Scene(), old = { color: renderer.getClearColor(new THREE.Color()), a: renderer.getClearAlpha(), auto: renderer.autoClear }; cam.position.z = 20;
    renderer.setRenderTarget(rt); renderer.setClearColor(0x1c2712, 0); renderer.autoClear = false; renderer.clear(); rt.scissorTest = true;
    geos.forEach((g, i) => { const m = new THREE.Mesh(g, [flatBark, flatLeaf]); scene.add(m); rt.viewport.set(i * 256, 0, 256, 512); rt.scissor.copy(rt.viewport); renderer.setRenderTarget(rt); renderer.render(scene, cam); scene.remove(m); });
    rt.scissorTest = false; rt.viewport.set(0, 0, 768, 512); renderer.setRenderTarget(null); renderer.setClearColor(old.color, old.a); renderer.autoClear = old.auto; flatBark.dispose(); flatLeaf.dispose();
    const mat = new THREE.MeshStandardMaterial({ map: rt.texture, alphaTest: 0.4, roughness: 0.9, envMapIntensity: 0.7, side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `vec3 iw = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec3 toCam = normalize(vec3(cameraPosition.x - iw.x, 0.0, cameraPosition.z - iw.z)); vec3 rgt = vec3(toCam.z, 0.0, -toCam.x);
        vec3 objectNormal = normalize(toCam * 0.55 + rgt * position.x * 0.42 + vec3(0.0, 0.4, 0.0));`).replace('#include <begin_vertex>', 'vec3 transformed = rgt * position.x + vec3(0.0, position.y, 0.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n{ vec2 t = vMapUv * vec2(768.0, 512.0); float mip = max(0.0, 0.5 * log2(max(dot(dFdx(t), dFdx(t)), dot(dFdy(t), dFdy(t))))); diffuseColor.a *= 1.0 + mip * 0.3; }').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    const geo = geos.map((_, i) => { const g = new THREE.PlaneGeometry(W, H, 2, 1).translate(0, H / 2, 0), uv = g.getAttribute('uv'); for (let k = 0; k < uv.count; k++) uv.setX(k, (i + 0.01 + uv.getX(k) * 0.98) / 3); return g; });
    return { geo, mat };
  }

  private buildGrass(t: TerrainData, count: number) {
    const blades: number[] = [], nor: number[] = [], tip: number[] = [], rnd = mulberry32(5);
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.28, r = rnd() * 0.24, h = 0.2 + rnd() * 0.3, w = 0.013 + rnd() * 0.012, bx = Math.cos(a) * r, bz = Math.sin(a) * r, l = rnd() * 6.28, lean = 0.08 + rnd() * 0.17, cx = Math.cos(l), cz = Math.sin(l), mx = bx + cx * lean * 0.35, mz = bz + cz * lean * 0.35;
      const A = [bx - cz * w, 0, bz + cx * w], B = [bx + cz * w, 0, bz - cx * w], C = [mx - cz * w * 0.7, h * 0.6, mz + cx * w * 0.7], D = [mx + cz * w * 0.7, h * 0.6, mz - cx * w * 0.7], E = [bx + cx * lean, h, bz + cz * lean];
      blades.push(...A, ...B, ...C, ...B, ...D, ...C, ...C, ...D, ...E); tip.push(0, 0, 0.6, 0, 0.6, 0.6, 0.6, 0.6, 1); for (let k = 0; k < 9; k++) nor.push(cx * 0.25, 0.95, cz * 0.25);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.6 });
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTime = SHARED.time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aTip; varying float vTip; uniform float uTime;').replace('#include <begin_vertex>', `${SWAY('0.055 * aTip * aTip')}\nvTip = aTip;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTip;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(0.45, 1.25, vTip);').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    const CELL = 25, cells = new Map<string, number[][]>();
    for (let i = 0, n = 0; i < count * 4 && n < count; i++) {
      const x = (rnd() * 2 - 1) * 185, z = (rnd() * 2 - 1) * 185, r = rnd(), s = rnd();
      const k = Math.round((z + t.half) / t.cell) * t.n + Math.round((x + t.half) / t.cell); if (t.road[k] > 0.1 || t.dirt[k] > 0.25 + r * 0.5 || t.forest[k] > r * 1.4 || t.normalAt(x, z)[1] < 0.84) continue;
      const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`; (cells.get(key) ?? cells.set(key, []).get(key)!).push([x, z, r, s]); n++;
    }
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
    for (const l of cells.values()) {
      const im = new THREE.InstancedMesh(geo, mat, l.length); im.receiveShadow = true;
      l.forEach(([x, z, r, s], i) => { const k = 0.75 + s * 0.9; im.setMatrixAt(i, m.compose(new THREE.Vector3(x, t.heightAt(x, z) - 0.03, z), q.setFromAxisAngle(Y, r * 90), new THREE.Vector3(k, k * (0.8 + r * 0.5), k))); im.setColorAt(i, r > 0.5 ? c.setRGB(0.3 + s * 0.12, 0.25 + s * 0.09, 0.1) : c.setRGB(0.15 + s * 0.09, 0.18 + s * 0.09, 0.055)); });
      im.computeBoundingSphere(); im.visible = false; this.group.add(im); this.grass.push({ mesh: im, c: im.boundingSphere!.center.clone() });
    }
  }

  update(cam: THREE.Vector3, dt: number, force = false) {
    this.timer -= dt; if (this.timer > 0 && !force) return; this.timer = 0.25;
    for (const c of this.cells) { const near = Math.hypot(c.c.x - cam.x, c.c.z - cam.z) < 80; c.near.forEach((m) => { m.visible = near; }); c.far.forEach((m) => { m.visible = !near; }); }
    for (const g of this.grass) g.mesh.visible = Math.hypot(g.c.x - cam.x, g.c.z - cam.z) < 62;
  }
}
