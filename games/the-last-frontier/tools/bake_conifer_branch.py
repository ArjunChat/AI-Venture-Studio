"""Composites the CC0 Poly Haven `fir_sapling_medium` twig atlas into one branch frond used by the conifer cards.

usage: python3 bake_conifer_branch.py <twigs_diff.png> <twigs_alpha.png> <out.webp>
"""
import sys, random
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

d = Image.open(sys.argv[1]).convert('RGB').resize((1024, 1024))
d.putalpha(Image.open(sys.argv[2]).convert('L').resize((1024, 1024)))
W = 1024 / 500
big = d.crop([int(v * W) for v in (152, 196, 322, 390)])
fork = d.crop([int(v * W) for v in (316, 224, 480, 416)])
SIZE = 1024
frond = Image.new('RGBA', (SIZE, SIZE))


def put(t, x, y, scale, ang):
    w = int(340 * scale)
    s = t.resize((w, int(w * t.size[1] / t.size[0])), Image.LANCZOS)
    c = Image.new('RGBA', (s.size[0] * 2, s.size[1] * 2))
    c.paste(s, (s.size[0] // 2, 0))  # pivot at the twig's base
    layer = Image.new('RGBA', (SIZE, SIZE))
    c = c.rotate(ang, Image.BICUBIC)
    layer.paste(c, (int(x - c.size[0] / 2), int(y - c.size[1] / 2)))
    frond.alpha_composite(layer)


random.seed(3)
for i in range(9):
    y, k = 960 - i * 92, 1.25 - i * .075
    put(big if i % 2 else fork, 505, y, k, 58 + random.uniform(-8, 8))
    put(fork if i % 2 else big, 519, y - 30, k, -58 + random.uniform(-8, 8))
    put(big, 512, y, k * .8, random.uniform(-6, 6))
a = np.asarray(frond).astype(np.float32)
al = a[..., 3] / 255
w = gaussian_filter(al, 10)[..., None]
# spread colour under transparent texels so mip-mapping does not create dark halos
fill = np.stack([gaussian_filter(a[..., c] * al, 10) for c in range(3)], -1) / np.maximum(w, .02)
fill = np.where(w > .02, fill, [70, 80, 45])
rgb = a[..., :3] * al[..., None] + fill * (1 - al[..., None])
out = np.dstack([np.clip(rgb, 0, 255), a[..., 3]]).astype(np.uint8)
Image.fromarray(out).resize((512, 512), Image.LANCZOS).save(sys.argv[3], quality=88, exact=True)
