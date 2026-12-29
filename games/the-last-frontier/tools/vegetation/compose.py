"""Turns the EXR passes from bake_trees.py into web textures: <name>.webp (albedo x occlusion, alpha) and <name>_n.webp (normal xy)."""
import sys, numpy as np, OpenEXR
from scipy.ndimage import distance_transform_edt
from PIL import Image
SRC, OUT = sys.argv[1:3]
for name in sys.argv[3:] or ['branches', 'impostors', 'plants']:
    ch = {}
    for p in OpenEXR.File(f'{SRC}/{name}.exr').parts:
        for k, c in p.channels.items(): ch[k.replace('ViewLayer.', '')] = c.pixels
    rgba = ch['Combined']; a = rgba[..., 3]; d = ch['Diffuse Color'][..., :3]; ao = ch['Ambient Occlusion'][..., :1]; n = np.stack([ch['Normal.X'], ch['Normal.Y'], ch['Normal.Z']], -1)
    k = np.maximum(a, 1e-3)[..., None]; ok = a > .35
    col = np.clip(d / k, 0, 1) * (.30 + .70 * np.clip(ao / k, 0, 1)); n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-4)
    i = distance_transform_edt(~ok, return_distances=False, return_indices=True); col, n = col[i[0], i[1]], n[i[0], i[1]]  # bleed colour outwards so mip-maps stay clean
    s = np.where(col <= .0031308, col * 12.92, 1.055 * np.maximum(col, 1e-6) ** (1 / 2.4) - .055)
    if name == 'branches': # the last top cell carries bark, so trunk and needles draw in one call
        bark = lambda f: np.asarray(Image.open(f'{OUT}/../textures/pine_bark_{f}.webp').convert('RGB').resize((256, 512))) / 255.
        s[:512, 1792:] = bark('diff') * .8; n[:512, 1792:] = bark('nor') * 2 - 1; a = a.copy(); a[:512, 1792:] = 1
    Image.fromarray((np.dstack([s, np.clip(a, 0, 1)]) * 255 + .5).clip(0, 255).astype(np.uint8), 'RGBA').save(f'{OUT}/{name}.webp', quality=82, alpha_quality=90, method=6, exact=True)
    Image.fromarray(((np.dstack([n[..., 0], n[..., 1], n[..., 2]]) * .5 + .5) * 255).clip(0, 255).astype(np.uint8)).save(f'{OUT}/{name}_n.webp', quality=80, method=6)
    print(name, a.shape, 'cover', round(float(ok.mean()), 3), 'mean colour', s[ok].mean(0).round(3))
