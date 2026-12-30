// Downloads CC0 assets from polyhaven.com and converts them into web-ready files under public/assets.
// Textures: 1k WebP (diff / nor_gl / arm). Models: simplified, meshopt-compressed GLB with 512px WebP textures.
// Usage: npm run assets:fetch   (safe to re-run; existing outputs are skipped)
import { mkdir, writeFile, access, rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, meshopt, join as joinPrims, flatten, center } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';

const OUT = path.resolve(import.meta.dirname, '../public/assets');
const UA = { 'User-Agent': 'asset-fetch' };
const exists = (f) => access(f).then(() => true, () => false);
const json = async (u) => (await fetch(u, { headers: UA })).json();
async function bin(u) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(u, { headers: UA });
      if (r.ok) return Buffer.from(await r.arrayBuffer());
    } catch { /* retry */ }
  }
  throw new Error('download failed ' + u);
}

const TEXTURES = ['concrete_wall_006', 'worn_plaster_wall', 'green_metal_rust', 'worn_corrugated_iron', 'stone_brick_wall_001',
  'weathered_brown_planks', 'roof_slates_02', 'denim_fabric_05', 'pine_bark', 'concrete_floor_worn_001', 'rusty_metal_02'];
// Order matters: it is the layer index used by the terrain shader.
const TERRAIN = ['aerial_grass_rock', 'forest_ground_04', 'rock_face_04', 'snow_02', 'rocky_trail', 'grass_path_3'];
const MODELS = { old_military_crate: 1, wooden_military_crate: 0.5, portable_generator: 0.35, vintage_radio_transceiver: 0.3, covered_car: 0.8,
  concrete_road_barrier_02: 0.05, rock_07: 0.12, rock_09: 0.12, rock_face_01: 0.2, namaqualand_boulder_04: 0.03,
  Barrel_01: 1, metal_jerrycan_green: 0.5, metal_office_desk: 0.6, classic_laptop: 0.4, vintage_binocular: 0.4, old_tyre: 1,
  steel_frame_shelves_01: 1, wooden_crate_02: 1, metal_stool_01: 0.4,
  old_military_compressor: 0.05, metal_toolbox: 0.15, utility_box_01: 0.5, barrel_stove: 0.15, hand_truck: 0.2, wooden_ladder: 0.3, worn_metal_rack: 0.5,
  tool_cart: 0.1, plastic_crate_02: 0.6, tree_stump_01: 0.06, dead_tree_trunk: 0.02,
  // Mission 02
  ammo_box: 0.5, medical_box: 0.4, old_bed_frame: 0.08, wooden_lantern_01: 0.3, plastic_jerrycan: 0.4, russian_food_cans_01: 0.3, cardboard_box_01: 0.12, modified_thermos: 0.4, brass_pot_01: 0.4,
  pot_enamel_01: 0.4, clipboard: 0.5, binder_notebook: 0.15, portable_cassette_player: 0.4, retro_multimeter: 0.3, vintage_flashlight: 0.4, vintage_crutches_01: 0.4, wooden_stool_01: 0.5, small_wooden_table_01: 0.5,
  painted_wooden_bench: 0.5, painted_wooden_cabinet: 0.5, stone_fire_pit: 0.1, rock_moss_set_01: 0.05, namaqualand_boulder_02: 0.03, namaqualand_boulder_05: 0.03, power_box_01: 0.4, picke_dirty_01: 0.3, metal_jug: 0.3 };

const SKIES = ['klippad_sunrise_1', 'qwantani_dawn'];

const maps = async (id) => {
  const f = await json(`https://api.polyhaven.com/files/${id}`);
  const u = (k) => f[k]['1k'].jpg.url;
  return Promise.all([bin(u('Diffuse')), bin(u('nor_gl')), bin(u('arm'))]);
};

async function texture(id) {
  const o = `${OUT}/textures/${id}`;
  if (await exists(`${o}_arm.webp`)) return;
  const [d, n, a] = await maps(id);
  await Promise.all([[d, 'diff', 80], [n, 'nor', 88], [a, 'arm', 78]].map(([b, s, q]) => sharp(b).resize(1024, 1024).webp({ quality: q }).toFile(`${o}_${s}.webp`)));
  console.log('texture', id);
}

// Terrain layers are stacked vertically: albedo strip, and a packed strip (R,G = normal xy, B = roughness).
async function terrain() {
  if (await exists(`${OUT}/textures/terrain_nr.webp`)) return;
  const S = 1024, all = await Promise.all(TERRAIN.map(maps));
  const alb = [], nr = [];
  for (const [d, n, a] of all) {
    const raw = (b) => sharp(b).resize(S, S).removeAlpha().toColourspace('srgb').raw().toBuffer();
    const [D, N, A] = await Promise.all([raw(d), raw(n), raw(a)]);
    for (let i = 0; i < N.length; i += 3) {
      const ao = 0.45 + 0.55 * (A[i] / 255);
      D[i] *= ao; D[i + 1] *= ao; D[i + 2] *= ao;
      N[i + 2] = A[i + 1];
    }
    alb.push(D); nr.push(N);
  }
  const raw = { raw: { width: S, height: S * TERRAIN.length, channels: 3 } };
  await sharp(Buffer.concat(alb), raw).webp({ quality: 80 }).toFile(`${OUT}/textures/terrain_albedo.webp`);
  await sharp(Buffer.concat(nr), raw).webp({ quality: 88 }).toFile(`${OUT}/textures/terrain_nr.webp`);
  console.log('terrain strips');
}

async function model(id, ratio) {
  const out = `${OUT}/models/${id}.glb`;
  if (await exists(out)) return;
  const g = (await json(`https://api.polyhaven.com/files/${id}`)).gltf['1k'].gltf;
  const dir = path.join(os.tmpdir(), 'tlf-ph', id);
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}/m.gltf`, await bin(g.url));
  await Promise.all(Object.entries(g.include).map(async ([p, v]) => {
    const f = path.resolve(dir, p);
    if (!f.startsWith(dir + path.sep)) throw new Error('unsafe path ' + p);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, await bin(v.url));
  }));
  await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  const doc = await io.read(`${dir}/m.gltf`);
  const steps = [dedup(), flatten(), joinPrims(), weld()];
  if (id === 'old_military_compressor') steps.push(center({ pivot: 'below' })); // modelled away from its origin
  if (ratio < 1) steps.push(simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.02 }));
  steps.push(prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 82 }), meshopt({ encoder: MeshoptEncoder }));
  await doc.transform(...steps);
  await io.write(out, doc);
  await rm(dir, { recursive: true });
  let tris = 0;
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
  console.log('model', id, Math.round(tris), 'tris');
}

for (const d of ['textures', 'models', 'env']) await mkdir(`${OUT}/${d}`, { recursive: true });
const jobs = [...TEXTURES.map((t) => () => texture(t)), terrain, ...Object.entries(MODELS).map(([k, r]) => () => model(k, r)), async () => {
  for (const id of SKIES) {
    if (await exists(`${OUT}/env/${id}_1k.hdr`)) continue;
    const f = await json(`https://api.polyhaven.com/files/${id}`);
    await writeFile(`${OUT}/env/${id}_1k.hdr`, await bin(f.hdri['1k'].hdr.url));
  }
}];
await Promise.all(Array.from({ length: 4 }, async () => { for (let j; (j = jobs.shift());) await j(); }));
