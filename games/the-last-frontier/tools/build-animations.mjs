// Packs the shared motion library from Microsoft Rocketbox (MIT) motion capture.
// usage: node tools/build-animations.mjs <rocketbox checkout> <FBX2glTF binary> [m|f]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, resample, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const [SRC, FBX, ONLY] = process.argv.slice(2), OUT = path.resolve(import.meta.dirname, '../public/assets/characters'), tmp = mkdtempSync(path.join(os.tmpdir(), 'tlf-anim-'));
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
// clip -> [folder, file suffix, max seconds, start]
const MOVE = { idle: ['static', 'idle_neutral_01', 8], crouch: ['static', 'crouch_idle', 5], stroll: ['xy', 'walk_slow_01', 9], walk: ['xy', 'walk_neutral_01', 9], walkFast: ['xy', 'walk_fast_01', 9], run: ['xy', 'run_neutral_01', 9], sprint: ['xy', 'run_fast_01', 9], turnL: ['xyz', 'turn_left_90', 3], turnR: ['xyz', 'turn_right_90', 3], breathe: ['static', 'idle_breathe_01', 8], talk: ['static', 'gestic_talk_neutral_01', 9], listen: ['static', 'gestic_listen_neutral_01', 8] };
const EMOTE = { idle2: ['static', 'idle_neutral_02', 9], idle3: ['static', 'idle_neutral_03', 9], look: ['static', 'idle_look_around_01', 9], look2: ['static', 'idle_look_around_02', 9], waiting: ['static', 'idle_waiting_01', 9], dust: ['static', 'idle_dust_01', 8], stretch: ['static', 'idle_stretch_arms_01', 8], rollHead: ['static', 'idle_roll_head_01', 8], touchFace: ['static', 'idle_touch_face_01', 7],
  talkRelaxed: ['static', 'gestic_talk_relaxed_01', 8], talkFirm: ['xyz', 'gestic_talk_self_assured_01', 8], talkAngry: ['xyz', 'gestic_talk_angry_01', 7], talkSad: ['static', 'gestic_talk_sad_01', 8], talkNervous: ['static', 'gestic_talk_nervous_01', 8], talk2: ['static', 'gestic_talk_neutral_02', 8],
  listenAccept: ['static', 'gestic_listen_accept_01', 6], listenDeny: ['static', 'gestic_listen_deny_01', 6], listenNervous: ['static', 'gestic_listen_nervous_01', 7], listenSad: ['static', 'gestic_listen_sad_01', 7], thoughtful: ['static', 'gestic_thoughtful_01', 7], shrug: ['static', 'gestic_shrug_01', 4], present: ['static', 'gestic_presentation_left_01', 6] };
const FEMALE = { talkFirm: ['static', 'gestic_talk_self-assured_01', 8], talkAngry: ['static', 'gestic_talk_angry_01', 7] }; // named differently in the source
const boneName = (n) => n === 'Bip01' ? 'b_root' : n.replace(/^Bip01 ?/, 'b_').replace(/ /g, ''), KEEP = JSON.parse(readFileSync(path.join(import.meta.dirname, 'characters/bones.json'), 'utf8'));
const mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const rot = (q, v) => { const r = mul(mul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]); return [r[0], r[1], r[2]]; };
/** Phase at which the left foot passes the right going forward. The source loops hold one cycle each; the game lines them all up on this. */
function gait(doc, anim) {
  const node = (n) => doc.getRoot().listNodes().find((x) => x.getName() === n), R = new Map(); let times = [];
  for (const c of anim.listChannels()) if (c.getTargetPath() === 'rotation') { R.set(c.getTargetNode().getName(), c.getSampler().getOutput()); const t = c.getSampler().getInput(); if (t.getCount() > times.length) times = Array.from(t.getArray()); }
  const fk = (name, i) => { let n = node(name), p = [0, 0, 0]; while (n && n.getName() !== 'Bip01') { const a = R.get(n.getName()), q = a ? a.getElement(Math.min(i, a.getCount() - 1), []) : n.getRotation(), r = rot(q, p), t = n.getTranslation(); p = [r[0] + t[0], r[1] + t[1], r[2] + t[2]]; n = n.getParentNode(); } const a = R.get('Bip01'); return rot(a.getElement(Math.min(i, a.getCount() - 1), []), p); };
  const s = times.map((_, i) => fk('Bip01 L Foot', i)[2] - fk('Bip01 R Foot', i)[2]), n = s.length, i = s.findIndex((v, k) => s[(k + n - 1) % n] < 0 && v >= 0);
  return Math.max(0, i) / (n - 1);
}
/** Heading of a rotation relative to the first key, from the swing-twist split about Y. */
const twist = (q) => 2 * Math.atan2(q[1], q[3]);
for (const g of ONLY ? [ONLY] : ['m', 'f']) for (const [pack, CLIPS] of [['anims', MOVE], ['emotes', EMOTE]]) {
  const out = new Document(), buf = out.createBuffer(), scene = out.createScene('anims'), nodes = new Map(), log = [];
  for (const [clip, def] of Object.entries(CLIPS)) { const [folder, file, maxT] = (g === 'f' && FEMALE[clip]) || def;
    const name0 = `${g}_${clip}`; execFileSync(FBX, ['-b', '-i', `${SRC}/Assets/Animations/all_animations_max_motextr_${folder}/${g}_${file}.max.fbx`, '-o', `${tmp}/${name0}`], { stdio: 'pipe' });
    const sdoc = await io.read(`${tmp}/${name0}.glb`), src = sdoc.getRoot().listAnimations()[0], anim = out.createAnimation(clip), extras = {}, cyc = folder === 'xy' ? gait(sdoc, src) : null; if (cyc !== null) extras.phase = +cyc.toFixed(4);
    for (const ch of src.listChannels()) {
      const raw = ch.getTargetNode().getName(), p = ch.getTargetPath(); if (!raw.startsWith('Bip01')) continue;
      const name = boneName(raw), isRoot = name === 'b_root';
      if (!KEEP.includes(name) || p === 'scale' || (p === 'translation' && !isRoot)) continue; // rotations only: each body keeps its own proportions
      const all = Array.from(ch.getSampler().getInput().getArray()), n = Math.max(2, all.filter((t) => t <= maxT).length), times = all.slice(0, n), size = p === 'rotation' ? 4 : 3, v = Float32Array.from(ch.getSampler().getOutput().getArray().slice(0, n * size)), T = times[n - 1] || 1;
      if (isRoot && p === 'translation') { // in place: remove linear travel, keep sway and bob
        const dx = v[(n - 1) * 3] - v[0], dz = v[(n - 1) * 3 + 2] - v[2]; if (folder === 'xy') extras.speed = +(Math.hypot(dx, dz) / T).toFixed(3); const x0 = v[0], z0 = v[2];
        for (let i = 0; i < n; i++) { const k = times[i] / T; v[i * 3] -= x0 + dx * k; v[i * 3 + 2] -= z0 + dz * k; }
      }
      if (isRoot && p === 'rotation' && clip.startsWith('turn')) { // gameplay owns the heading; the clip supplies the footwork
        const q0 = [v[0], v[1], v[2], v[3]], inv0 = [-q0[0], -q0[1], -q0[2], q0[3]]; let last = 0, off = 0; const turned = [];
        for (let i = 0; i < n; i++) { const q = [v[i * 4], v[i * 4 + 1], v[i * 4 + 2], v[i * 4 + 3]]; let a = twist(mul(q, inv0)) + off; while (a - last > Math.PI) { a -= 2 * Math.PI; off -= 2 * Math.PI; } while (a - last < -Math.PI) { a += 2 * Math.PI; off += 2 * Math.PI; } last = a; turned.push(a); const r = mul([0, Math.sin(-a / 2), 0, Math.cos(-a / 2)], q); v.set(r, i * 4); }
        extras.turn = +last.toFixed(3); extras.duration = +T.toFixed(2);
      }
      if (!nodes.has(name)) { const nn = out.createNode(name); scene.addChild(nn); nodes.set(name, nn); }
      const s = out.createAnimationSampler().setInterpolation('LINEAR').setInput(out.createAccessor().setType('SCALAR').setArray(Float32Array.from(times.slice(0, n))).setBuffer(buf)).setOutput(out.createAccessor().setType(size === 4 ? 'VEC4' : 'VEC3').setArray(v).setBuffer(buf));
      anim.addSampler(s).addChannel(out.createAnimationChannel().setTargetNode(nodes.get(name)).setTargetPath(p).setSampler(s)); extras.length = Math.max(extras.length ?? 0, +T.toFixed(4));
    }
    anim.setExtras(extras); log.push(`${clip}${extras.speed ? '@' + extras.speed : ''}${extras.turn ? '~' + extras.turn : ''}/${extras.length}s${extras.phase !== undefined ? '+' + extras.phase : ''}`);
  }
  await out.transform(resample({ tolerance: 2.5e-3 }), dedup(), meshopt({ encoder: MeshoptEncoder }));
  await io.write(`${OUT}/${pack}_${g}.glb`, out); console.log(pack, g, Math.round(readFileSync(`${OUT}/${pack}_${g}.glb`).length / 1024), 'KB', log.join(' '));
}
