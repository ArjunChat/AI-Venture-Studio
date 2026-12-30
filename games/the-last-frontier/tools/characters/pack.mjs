// Packs the arrays written by export.py into GLB: one shared skeleton, modular parts, face morph targets and a reduced index per part.
// usage: node tools/characters/pack.mjs <work dir> [ids...]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [WORK, ...ids] = process.argv.slice(2);
const OUT = path.resolve(import.meta.dirname, '../../public/assets/characters');
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const CARDS = /^(hair_crop|hair_line|beard|mous)/, NEAR = { teeth: 0.3, hands: 0.85, gloves_full: 0.85, gloves_half: 0.85, vest_command: 0.8, vest_assault: 0.75, vest_rig: 0.8, uniform: 0.8 }, NO_LOD = new Set(['brows', 'lashes', 'eyes', 'teeth', 'patch']);
for (const id of ids.length ? ids : ['aditya', 'nandita', 'rohan', 'vikram', 'sentry', 'elder', 'signaller', 'dar', 'karan', 'pema', 'gonbo', 'pant', 'sarita', 'joshi', 'sanyal', 'suri', 'meher', 'arvind', 'lepcha', 'tara', 'padma', 'balbir', 'karim']) {
  const meta = JSON.parse(readFileSync(`${WORK}/${id}.json`, 'utf8')), raw = readFileSync(`${WORK}/${id}.bin`), ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  const f32 = ([o, n]) => new Float32Array(ab, o, n), u16 = ([o, n]) => new Uint16Array(ab, o, n), u32 = ([o, n]) => new Uint32Array(ab, o, n);
  const doc = new Document(), buf = doc.createBuffer(), root = doc.createNode('person').setExtras(meta.info), nodes = new Map();
  doc.createScene('scene').addChild(root);
  for (const b of meta.bones) { const n = doc.createNode(b.name).setTranslation(b.t).setRotation(b.r); nodes.set(b.name, n); (b.parent ? nodes.get(b.parent) : root).addChild(n); }
  const skin = doc.createSkin('rig'), inv = [];
  for (const j of meta.joints) { const n = nodes.get(j); skin.addJoint(n); const m = n.getWorldMatrix(); inv.push(...invert(m)); }
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(inv)).setBuffer(buf)).setSkeleton(nodes.get('b_root'));
  const mats = new Map(), mat = (n) => { if (!mats.has(n)) mats.set(n, doc.createMaterial(n)); return mats.get(n); };
  const acc = (type, a) => doc.createAccessor().setType(type).setArray(a).setBuffer(buf);
  let faces = 0;
  for (const [name, p] of Object.entries(meta.parts)) { // equipment UVs are in metres; stored as uv / 4 + 0.5 so every part quantises alike
    const m = mat(name === 'hands' ? 'head' : name), pos = f32(p.pos), full = u32(p.idx), idx = NEAR[name] ? MeshoptSimplifier.simplify(full, pos, 3, Math.floor((full.length * NEAR[name]) / 3) * 3, 0.004, [])[0] : full, count = pos.length / 3; faces += idx.length / 3;
    const attrs = { POSITION: acc('VEC3', pos), NORMAL: acc('VEC3', f32(p.nor)), TEXCOORD_0: acc('VEC2', p.col && name !== 'patch' ? f32(p.uv).map((x) => x / 4 + 0.5) : f32(p.uv)), JOINTS_0: acc('VEC4', Uint8Array.from(u16(p.joi))), WEIGHTS_0: acc('VEC4', f32(p.wei)) };
    if (p.col) attrs.COLOR_0 = acc('VEC3', f32(p.col));
    const ix = (a) => acc('SCALAR', count < 65535 ? Uint16Array.from(a) : Uint32Array.from(a));
    const add = (n, indices, morph) => {
      const prim = doc.createPrimitive().setIndices(ix(indices)).setMaterial(m); for (const [k, a] of Object.entries(attrs)) prim.setAttribute(k, a);
      const mesh = doc.createMesh(n).addPrimitive(prim);
      if (morph) { for (const [un, o, len] of morph) prim.addTarget(doc.createPrimitiveTarget(un).setAttribute('POSITION', acc('VEC3', f32([o, len])))); mesh.setExtras({ targetNames: morph.map((x) => x[0]) }).setWeights(morph.map(() => 0)); }
      root.addChild(doc.createNode(n).setMesh(mesh).setSkin(skin));
    };
    add(name, idx, p.morph);
    if (NO_LOD.has(name)) continue;
    let low;
    if (CARDS.test(name) || (name.startsWith('hair_a') && !meta.parts.hair_line)) low = idx.filter((_, i) => Math.floor(i / 12) % 3 === 0); // every third strand card
    else [low] = MeshoptSimplifier.simplify(idx, pos, 3, Math.floor(idx.length * (name === 'uniform' ? 0.22 : 0.28) / 3) * 3, 0.03, []);
    add(`${name}_lod1`, low);
  }
  const tex = async (f, size, q) => new Uint8Array(await sharp(`${WORK}/${id}_${f}.png`).resize(size, size).webp({ quality: q }).toBuffer());
  mat('head').setBaseColorTexture(doc.createTexture('skin').setMimeType('image/webp').setImage(await tex('skin', 2048, 82))).setNormalTexture(doc.createTexture('skin_n').setMimeType('image/webp').setImage(await tex('skin_n', 1024, 80)));
  doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizationVolume: 'scene', quantizeTexcoord: 16 }), dedup());
  await io.write(`${OUT}/${id}.glb`, doc);
  console.log(id, 'skins', doc.getRoot().listSkins().length, 'triangles in all parts', faces, 'KB', Math.round(readFileSync(`${OUT}/${id}.glb`).length / 1024));
}
/** Inverse of a rigid column-major matrix. */
function invert(m) { const o = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0, 0, 0, 0, 1]; for (let i = 0; i < 3; i++) o[12 + i] = -(o[i] * m[12] + o[4 + i] * m[13] + o[8 + i] * m[14]); return o; }
