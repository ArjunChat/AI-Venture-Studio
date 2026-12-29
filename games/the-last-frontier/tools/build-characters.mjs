// Converts Rocketbox FBX avatars + retextured maps into GLB, and packs the shared animation library.
// usage: node tools/build-characters.mjs <rocketbox checkout> <retextured png dir> <FBX2glTF binary>
import { execFileSync } from 'node:child_process';
import { mkdtempSync, existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, resample, meshopt, weld, unpartition } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const [SRC, TEX, FBX, only] = process.argv.slice(2); // pass "anims" last to rebuild just the clips
const OUT = path.resolve(import.meta.dirname, '../public/assets/characters');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'tlf-char-'));
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const AV = `${SRC}/Assets/Avatars`;
const AVATARS = {
  Military_Male_04: ['Professions', 'aditya'], Military_Female_02: ['Professions', 'nandita'], Military_Male_05: ['Professions', 'rohan'],
  Military_Male_02: ['Professions', 'vikram'], Military_Male_03: ['Professions', 'sentry'], Male_Adult_15: ['Adults', 'elder'],
};
const boneName = (n) => n.replace(/^Bip01 ?/, 'b_').replace(/ /g, '') || 'b_root';
const convert = (fbx, name) => { execFileSync(FBX, ['-b', '-i', fbx, '-o', `${tmp}/${name}`], { stdio: 'pipe' }); return io.read(`${tmp}/${name}.glb`); };

for (const [avatar, [group, id]] of only === "anims" ? [] : Object.entries(AVATARS)) {
  const doc = await convert(`${AV}/${group}/${avatar}/Export/${avatar}.fbx`, id);
  const root = doc.getRoot();
  for (const n of root.listNodes()) if (n.getName().startsWith('Bip01')) n.setName(n.getName() === 'Bip01' ? 'b_root' : boneName(n.getName()));
  root.listTextures().forEach((t) => t.dispose());
  for (const m of root.listMaterials()) {
    const part = m.getName().split('_').slice(1).join('_').toLowerCase();
    const f = (k) => `${TEX}/${avatar}_${part}_${k}.png`;
    if (!existsSync(f('color'))) { console.warn('  no texture for', m.getName()); continue; }
    const hair = part.includes('opacity') || part.includes('hair');
    const tex = async (k, size, q) => doc.createTexture(`${id}_${part}_${k}`).setMimeType('image/webp')
      .setImage(new Uint8Array(await sharp(f(k)).resize(size, size).webp({ quality: q }).toBuffer()));
    const big = part === 'body' || part === 'head' ? 1024 : 512;
    m.setBaseColorTexture(await tex('color', big, 84)).setBaseColorFactor([1, 1, 1, 1]).setNormalTexture(await tex('normal', big, 84))
      .setMetallicRoughnessTexture(await tex('rough', 512, 74)).setRoughnessFactor(1).setMetallicFactor(0)
      .setEmissiveFactor([0, 0, 0]).setAlphaMode(hair ? 'MASK' : 'OPAQUE').setName(part);
  }
  doc.createExtension(ALL_EXTENSIONS.find((e) => e.EXTENSION_NAME === 'EXT_texture_webp')).setRequired(true);
  root.listAnimations().forEach((a) => a.dispose());
  await doc.transform(dedup(), weld(), prune({ keepLeaves: true }), unpartition(), meshopt({ encoder: MeshoptEncoder }));
  await io.write(`${OUT}/${id}.glb`, doc);
  console.log(id, root.listMeshes()[0].listPrimitives().map((p) => p.getMaterial()?.getName()).join(','));
}

// clip -> [folder, file suffix, max seconds]
const CLIPS = {
  idle: ['static', 'idle_neutral_01', 8], look: ['static', 'idle_look_around_01', 8], crouch: ['static', 'crouch_idle', 6],
  walk: ['xy', 'walk_neutral_01', 9], run: ['xy', 'run_neutral_01', 9], talk: ['static', 'gestic_talk_neutral_01', 9],
  listen: ['static', 'gestic_listen_neutral_01', 8],
};
const FACE = /^(b_)?(M|LMouth|RMouth|RMass|LMass|RCan|LCan|REye|LEye|RUpperLip|LUpperLip|RCheek|LCheek|RInner|LInner|ROuter|LOuter)|Nub|Footsteps|Helper/;
for (const g of ['m', 'f']) {
  const out = new Document(); const buf = out.createBuffer(); const scene = out.createScene('anims'); const nodes = new Map();
  for (const [clip, [folder, file, maxT]] of Object.entries(CLIPS)) {
    const d = await convert(`${SRC}/Assets/Animations/all_animations_max_motextr_${folder}/${g}_${file}.max.fbx`, `${g}_${clip}`);
    const src = d.getRoot().listAnimations()[0]; const anim = out.createAnimation(clip); let speed = 0;
    for (const ch of src.listChannels()) {
      const raw = ch.getTargetNode().getName(); const isRoot = raw === 'Bip01';
      if (!raw.startsWith('Bip01')) continue;
      const name = isRoot ? 'b_root' : boneName(raw); const p = ch.getTargetPath();
      if (FACE.test(name.slice(2)) || FACE.test(raw)) continue;
      if (p === 'scale' || (p === 'translation' && !isRoot)) continue; // keep each avatar's own proportions
      const times = Array.from(ch.getSampler().getInput().getArray()); const n = Math.max(2, times.filter((t) => t <= maxT).length);
      const size = p === 'rotation' ? 4 : 3; const v = Float32Array.from(ch.getSampler().getOutput().getArray().slice(0, n * size));
      if (isRoot && p === 'translation') { // in-place: remove linear travel, keep sway and bob
        const T = times[n - 1] || 1; const dx = v[(n - 1) * 3] - v[0]; const dz = v[(n - 1) * 3 + 2] - v[2];
        speed = Math.hypot(dx, dz) / T; const x0 = v[0], z0 = v[2];
        for (let i = 0; i < n; i++) { const k = times[i] / T; v[i * 3] -= x0 + dx * k; v[i * 3 + 2] -= z0 + dz * k; }
      }
      if (!nodes.has(name)) { const nn = out.createNode(name); scene.addChild(nn); nodes.set(name, nn); }
      const s = out.createAnimationSampler().setInterpolation('LINEAR')
        .setInput(out.createAccessor().setType('SCALAR').setArray(Float32Array.from(times.slice(0, n))).setBuffer(buf))
        .setOutput(out.createAccessor().setType(size === 4 ? 'VEC4' : 'VEC3').setArray(v).setBuffer(buf));
      anim.addSampler(s).addChannel(out.createAnimationChannel().setTargetNode(nodes.get(name)).setTargetPath(p).setSampler(s));
    }
    anim.setExtras({ speed: +speed.toFixed(3) });
    console.log(g, clip, 'speed', speed.toFixed(2), 'channels', anim.listChannels().length);
  }
  await out.transform(resample({ tolerance: 2e-3 }), dedup(), meshopt({ encoder: MeshoptEncoder }));
  await io.write(`${OUT}/anims_${g}.glb`, out);
}
