"""Bakes CC0 Poly Haven fir trees and bushes into light-weight branch cards and distance impostors (headless Blender, Cycles).

  python bake_trees.py <downloads dir> <output dir>      # needs bpy, numpy, scipy

Full models have up to four million triangles. Every main branch of the original keeps its real position, heading and
length in trees.json; its needles are represented by one of a few representative branches rendered from above and from
the side. Whole trees and bushes are rendered as well and used as far impostors and crossed bush cards.
"""
import sys, os, json, math, numpy as np, bpy
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
SRC, OUT = sys.argv[1:3]
ONLY = sys.argv[3:]                                      # optionally limit rendering to: branches impostors plants
CELL_W, CELL_H = 256, 512

def load(asset):
    d = json.load(open(f'{SRC}/{asset}/{asset}.gltf')); B = np.memmap(f'{SRC}/{asset}/{asset}.bin', mode='r', dtype=np.uint8)
    def acc(i):
        c = d['accessors'][i]; v = d['bufferViews'][c['bufferView']]; o = v.get('byteOffset', 0) + c.get('byteOffset', 0)
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[c['type']]; t = {5126: 'f4', 5125: 'u4', 5123: 'u2'}[c['componentType']]
        a = np.frombuffer(B[o:o + c['count'] * n * int(t[1])].tobytes(), dtype=t); return a.reshape(-1, n) if n > 1 else a
    return [[dict(asset=asset, mat=d['materials'][q['material']]['name'], V=acc(q['attributes']['POSITION']).astype(np.float64),
                  T=acc(q['attributes']['TEXCOORD_0']) if 'TEXCOORD_0' in q['attributes'] else None, F=acc(q['indices']).reshape(-1, 3).astype(np.int64)) for q in m['primitives']] for m in d['meshes']]

def components(V, F):
    _, inv = np.unique(np.round(V, 5), axis=0, return_inverse=True); inv = inv.ravel(); f = inv[F]; n = inv.max() + 1
    k, l = connected_components(coo_matrix((np.ones(len(f) * 2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), shape=(n, n)), False); return k, l[inv]

def merge(prims, masks=None):
    return [dict(p, F=p['F'][m]) for p, m in zip(prims, masks or [slice(None)] * len(prims))]

class Tree:
    def __init__(self, prims, scale):
        self.scale = scale; by = lambda k: [p for p in prims if k in p['mat']]
        self.prims = prims; self.twig = by('twig')[0]; trunk = by('trunk'); bark = (by('bark') or [p for p in prims if p['mat'].endswith('branches')])[0]
        k, l = components(bark['V'], bark['F']); size = np.bincount(l, minlength=k)
        if not trunk: # saplings keep trunk and branches in one mesh: the trunk is the tallest part
            h = [np.ptp(bark['V'][l == i][:, 1]) for i in range(k)]; ti = int(np.argmax(h)); TV = bark['V'][l == ti]
        else: ti = -1; TV = trunk[0]['V']
        top = TV[:, 1].max(); ys = np.r_[0, .12, .4, np.linspace(1, top * .995, 11)]; ring = []
        for y in ys:
            w = max(.12, top / 40); s = TV[abs(TV[:, 1] - y) < w]
            c = s[:, [0, 2]].mean(0) if len(s) > 3 else ring[-1][1:3]; r = np.median(np.hypot(*(s[:, [0, 2]] - c).T)) if len(s) > 3 else ring[-1][3] * .7
            ring.append([y, float(c[0]), float(c[1]), float(min(r, ring[-1][3] if len(ring) > 3 else 9))])
        self.trunk = np.array(ring); axis = lambda y: np.stack([np.interp(y, self.trunk[:, 0], self.trunk[:, i]) for i in (1, 2, 3)], -1)
        main = []; self.lab = np.full(k, -1)
        for i in range(k):
            if i == ti: continue
            v = bark['V'][l == i]; a = axis(v[:, 1]); d = np.hypot(v[:, 0] - a[:, 0], v[:, 2] - a[:, 1]) - a[:, 2]; b = d.argmin(); t = d.argmax()
            if d[b] < .12 and d[t] > .3: self.lab[i] = len(main); main.append((v[b], v[t]))
        mainv = np.isin(l, np.where(self.lab >= 0)[0]); kd = cKDTree(bark['V'][mainv]); ml = self.lab[l[mainv]]
        for i in range(k): # side shoots belong to the nearest main branch
            if self.lab[i] < 0 and i != ti: self.lab[i] = ml[kd.query(bark['V'][l == i].mean(0))[1]]
        keep = l != ti; kd = cKDTree(bark['V'][keep]); bl = self.lab[l[keep]]
        c = self.twig['V'][self.twig['F']].mean(1); dist, j = kd.query(c, workers=-1); tl = bl[j]
        self.bark = bark; self.branches = []
        blab = self.lab[l[bark['F'][:, 0]]]
        order = np.argsort(tl, kind='stable'); starts = np.searchsorted(tl[order], np.arange(len(main) + 1))
        for i, (a, b) in enumerate(main):
            tf = order[starts[i]:starts[i + 1]]
            if len(tf) < 60: continue
            q = c[tf]; h = b - a; yaw = math.atan2(h[0], h[2]); D = np.array([math.sin(yaw), 0, math.cos(yaw)]); L = np.percentile((q - a) @ D, 99.9)
            if L < .15: continue
            rise = np.percentile((q - a)[:, 1][(q - a) @ D > L * .8], 50) if ((q - a) @ D > L * .8).any() else 0
            self.branches.append(dict(a=a, yaw=yaw, L=L, pitch=math.atan2(rise, L * .9), tf=tf, bf=np.where(blab == i)[0]))
        print(len(self.branches), 'branches', len(self.trunk), 'rings, height', round(top, 2), flush=True)

    def local(self, b):
        """Branch geometry in its own frame: Y along the branch, X sideways, Z up; unit length."""
        cy, sy = math.cos(b['yaw']), math.sin(b['yaw']); cp, sp = math.cos(b['pitch']), math.sin(b['pitch'])
        f = np.array([sy * cp, sp, cy * cp]); s = np.array([cy, 0, -sy]); u = np.cross(s, -f); u *= np.sign(u[1]); M = np.stack([s, f, u], 1)
        return [dict(p, V=(p['V'] - b['a']) @ M / b['L'], F=p['F'][k]) for p, k in ((self.twig, b['tf']), (self.bark, b['bf']))]

# ---- rendering -----------------------------------------------------------------------------------------------------
def material(p):
    m = bpy.data.materials.get(p['mat'])
    if m: return m
    m = bpy.data.materials.new(p['mat']); m.use_nodes = True; n = m.node_tree; b = n.nodes['Principled BSDF']; d = f"{SRC}/{p['asset']}"; fs = os.listdir(d)
    def tex(f, data): t = n.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(f'{d}/{f}'); t.image.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; return t
    stem = p['mat']; diff = next((f for f in fs if f.startswith(stem) and 'diff' in f), None) or next(f for f in fs if 'diff' in f)
    n.links.new(tex(diff, False).outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = 1
    al = [f for f in fs if 'lpha' in f]
    if al and ('twig' in stem or p['asset'] in ('searsia_lucida', 'shrub_02', 'fern_02', 'grass_medium_01', 'grass_medium_02')): n.links.new(tex(al[0], True).outputs[0], b.inputs['Alpha'])
    return m

def add(p):
    if p['T'] is None or not len(p['F']): return
    used, inv = np.unique(p['F'], return_inverse=True); V = p['V'][used]; F = inv.reshape(-1, 3); me = bpy.data.meshes.new('m')
    me.vertices.add(len(V)); me.vertices.foreach_set('co', V.astype(np.float32).ravel()); me.loops.add(F.size); me.loops.foreach_set('vertex_index', F.ravel().astype(np.int32))
    me.polygons.add(len(F)); me.polygons.foreach_set('loop_start', np.arange(0, F.size, 3, dtype=np.int32)); me.update()
    uv = p['T'][used][F.ravel()].astype(np.float32).copy(); uv[:, 1] = 1 - uv[:, 1]; me.uv_layers.new().data.foreach_set('uv', uv.ravel()); me.materials.append(material(p)); me.validate()
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), bool)); bpy.context.collection.objects.link(bpy.data.objects.new('o', me))

def render(cells, cols, rows, name, ao_dist):
    """cells: list of primitive lists already mapped to the 1 x 2 cell space (x -.5..5, y 0..2, z towards the viewer)."""
    if ONLY and name not in ONLY: return
    bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene
    for i, prims in enumerate(cells):
        for p in prims:
            c = p['V'][p['F']].mean(1); p = dict(p, F=p['F'][(abs(c[:, 0]) < .49) & (c[:, 1] > -.01) & (c[:, 1] < 1.985)]); add(dict(p, V=p['V'] + [i % cols + .5, -(i // cols + 1) * 2, 0]))
    cam = bpy.data.cameras.new('c'); cam.type = 'ORTHO'; cam.ortho_scale = max(cols, rows * 2); cam.clip_end = 200; o = bpy.data.objects.new('c', cam); o.location = (cols / 2, -rows, 90); s.collection.objects.link(o); s.camera = o
    w = bpy.data.worlds.new('w'); w.light_settings.distance = ao_dist; s.world = w
    s.render.engine = 'CYCLES'; s.cycles.samples = 24; s.cycles.use_denoising = False; s.cycles.transparent_max_bounces = 40; s.cycles.max_bounces = 1; s.cycles.filter_width = 1.1; s.render.film_transparent = True; s.render.threads_mode = 'AUTO'
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = cols * CELL_W, rows * CELL_H, 100
    v = s.view_layers[0]; v.use_pass_normal = v.use_pass_diffuse_color = v.use_pass_ambient_occlusion = True
    s.render.image_settings.media_type = 'MULTI_LAYER_IMAGE'; s.render.filepath = f'{SRC}/{name}.exr'; bpy.ops.render.render(write_still=True); print('rendered', name, flush=True)

def fit(prims, view, H, W):
    """Orthographic side view of a whole plant, turned by `view` radians, fitted to a cell."""
    c, s = math.cos(view), math.sin(view); out = []
    for p in prims:
        v = p['V']; out.append(dict(p, V=np.stack([(v[:, 0] * c - v[:, 2] * s) / W, v[:, 1] / H * 2, (v[:, 0] * s + v[:, 2] * c) / W], 1)))
    return out

if __name__ == '__main__':
    fir, sap = load('fir_tree_01'), load('fir_sapling_medium')
    kinds = [Tree(sap[0], 1.32), Tree(fir[0], .84), Tree(sap[2], 1.62), Tree(fir[1], .92)]
    reps, cells, side = [], [], []
    for t, picks in ((kinds[0], (.97, .7, .4, .12)), (kinds[1], (.95, .7, .45, .15))): # representatives across the length range, preferring well-filled ones
        o = sorted(t.branches, key=lambda b: b['L'])
        for q in picks:
            i = int(q * (len(o) - 1)); b = max(o[max(0, i - 4):i + 5], key=lambda b: len(b['tf']) / b['L'] ** 2); g = t.local(b); v = g[0]['V'][np.unique(g[0]['F'])]
            w = float(np.percentile(abs(v[:, 0]), 99.3)) * 2.05; zc = float(np.median(v[:, 2])); h = float(np.percentile(abs(v[:, 2] - zc), 99.3)) * 2.05
            prof = [[float(np.median(v[(abs(v[:, 0]) / w * 2 - a) ** 2 + (v[:, 1] - y) ** 2 * 4 < .08][:, 2])) if ((abs(v[:, 0]) / w * 2 - a) ** 2 + (v[:, 1] - y) ** 2 * 4 < .08).any() else 0. for a in (0, 1)] for y in (0, .33, .67, 1)]
            reps.append(dict(w=w, h=h, zc=zc, L=float(b['L']), profile=prof))
            cells.append([dict(p, V=p['V'] * [1 / w, 1.94, 1 / w] + [0, .04, 0]) for p in g])
            side.append([dict(p, V=np.stack([(p['V'][:, 2] - zc) / h, p['V'][:, 1] * 1.94 + .04, p['V'][:, 0] / h], 1)) for p in g])
    render(cells + side, 8, 2, 'branches', .35)
    imp, meta = [], []
    for t in kinds:
        v = np.concatenate([p['V'] for p in t.prims]); H = v[:, 1].max() * 1.01; W = np.percentile(np.hypot(v[:, 0], v[:, 2]), 99.9) * 2.04
        for a in (0, 1.9): imp.append(fit(t.prims, a, H, W))
        group = 0 if t in (kinds[0], kinds[2]) else 4; br = []
        for b in t.branches:
            r = group + int(np.argmin([abs(math.log(reps[group + k]['L'] / b['L'])) + .25 * ((len(br) + k) % 2) for k in range(4 if not group else 3)]))
            br.append([*(round(float(x), 3) for x in b['a']), round(b['yaw'], 3), round(b['pitch'], 3), round(float(b['L']), 3), r])
        meta.append(dict(scale=t.scale, height=float(H), width=float(W), trunk=np.round(t.trunk, 3).tolist(), branches=br))
    render(imp, 8, 1, 'impostors', .6)
    plants = [('searsia_lucida', 4), ('fern_02', 2), ('shrub_02', 2), ('grass_medium_02', 4), ('grass_medium_01', 4)]; cells, bm = [], []
    for asset, n in plants: # bushes, ferns and grass tufts share one atlas, the best-filled variants of each
        found = []
        for m in load(asset):
            v = np.concatenate([p['V'] for p in m]); c = (v.max(0) + v.min(0)) / 2; prims = [dict(p, V=p['V'] - [c[0], v[:, 1].min(), c[2]]) for p in m]; v = np.concatenate([p['V'] for p in prims])
            H = v[:, 1].max() * 1.02; W = np.percentile(np.hypot(v[:, 0], v[:, 2]), 99.8) * 2.04; found.append((-H * W * (len(v) > 400), len(found), prims, W, H))
        for _, _, prims, W, H in sorted(found, key=lambda f: f[:2])[:n]: cells.append(fit(prims, .4, H, W)); bm.append(dict(asset=asset, w=round(float(W), 3), h=round(float(H), 3)))
    render(cells, 8, 2, 'plants', .25)
    json.dump(dict(reps=[{k: (np.round(v, 4).tolist()) for k, v in r.items()} for r in reps], kinds=meta, plants=bm), open(f'{OUT}/trees.json', 'w'), separators=(',', ':')); print([len(k['branches']) for k in meta], bm)
