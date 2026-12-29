"""Repaints Microsoft Rocketbox (MIT) uniform textures with an original camouflage and removes all real-world insignia.

usage: python3 retexture_characters.py <rocketbox checkout> <output dir>
Emits <avatar>_<part>_{color,normal,rough}.png for tools/build-characters.mjs.
"""
import sys, glob, os
from multiprocessing import Pool
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SRC, OUT = sys.argv[1], sys.argv[2]
# Insignia / name-tape rectangles, in 1/900 texture units.
PATCHES = {
    'Military_Female_02': [(108, 468, 192, 596), (714, 464, 788, 582), (420, 314, 476, 342), (498, 826, 536, 862)],
    'Military_Male_02': [(112, 464, 188, 582), (706, 462, 790, 580), (364, 486, 402, 514), (438, 528, 470, 560), (478, 486, 540, 512)],
    'Military_Male_04': [(114, 464, 192, 580), (712, 462, 790, 580), (425, 314, 480, 342), (540, 544, 600, 624), (494, 826, 532, 860)],
    'Military_Male_03': [(114, 444, 196, 544), (712, 444, 780, 544), (420, 312, 480, 342), (494, 834, 534, 874)],
    'Military_Male_05': [(114, 450, 190, 554), (714, 448, 790, 552), (356, 486, 412, 514), (476, 482, 550, 514), (434, 522, 474, 564)],
}
SKIN = {'Military_Female_02': (.98, .90, .84), 'Military_Male_02': (.80, .72, .66), 'Military_Male_04': (.92, .86, .80),
        'Military_Male_03': (.78, .68, .60), 'Military_Male_05': (.86, .74, .64), 'Male_Adult_15': (1, 1, 1)}


def blur(a, r):
    return gaussian_filter(a.astype(np.float32), r, truncate=2.5)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(n, cells_x, cells_y, seed):
    g = np.random.default_rng(seed).random((cells_y, cells_x)).astype(np.float32)
    return np.asarray(Image.fromarray(g, 'F').resize((n, n), Image.BICUBIC))


def camo(n):
    """Original four-colour highland pattern: horizontally drawn blobs with torn edges."""
    k = n / 1024
    c = lambda v: max(4, int(v * k))
    f = lambda s: noise(n, c(20), c(34), s) + .38 * noise(n, c(60), c(100), s + 1) + .16 * noise(n, c(180), c(260), s + 2)
    img = np.ones((n, n, 3), np.float32) * np.array([104, 102, 70])
    for seed, th, col in ((1, .86, (128, 117, 84)), (11, .84, (82, 66, 47)), (21, .86, (52, 60, 41)), (31, 1.02, (36, 38, 30))):
        m = step(th - .02, th + .02, f(seed))[..., None]
        img = img * (1 - m) + np.array(col) * m
    return img


def convert(job):
    avatar, folder = job
    for src in sorted(glob.glob(f'{folder}/Textures/*_color*.tga')):
        base = os.path.basename(src)
        part = base.split('_color')[0].split('_', 1)[1]
        im = Image.open(src).convert('RGB')
        size = 1024 if part in ('body', 'head') else 512
        a = np.asarray(im.resize((size, size), Image.LANCZOS)).astype(np.float32)
        nrm = Image.open(src.split('_color')[0] + '_normal.tga').convert('RGB').resize((size, size), Image.LANCZOS)
        spec = np.asarray(Image.open(src.split('_color')[0] + '_specular.tga').convert('L').resize((size, size), Image.LANCZOS)).astype(np.float32) / 255
        lum = a @ np.array([.3, .59, .11], np.float32)
        out = a.copy()
        if avatar.startswith('Military'):
            chroma = blur(a[..., 0] - a[..., 2], 3 * size / 1024)
            cloth = 1 - step(26, 40, chroma)
            yy = np.arange(size)[:, None] / size
            if part == 'head':
                cloth = cloth * step(.50, .54, yy) * step(50, 75, blur(lum, 4)) * (avatar in ('Military_Male_02', 'Military_Male_05'))
            else:
                cloth = cloth * step(34, 58, blur(lum, 6 * size / 1024))
            xn = np.broadcast_to(np.arange(size)[None, :] / size, (size, size))
            yn = np.broadcast_to(yy, (size, size))
            if part == 'head':  # keep the eyeball texture
                cloth = cloth * (1 - ((xn < .335) & (yn > .84)))
            boot_area = np.zeros((size, size), np.float32)
            if part == 'body':
                mx = np.minimum(xn, 1 - xn)
                foot = (yn > .855) & (np.abs(mx - .305) < (yn - .845) * 1.15 + .012)
                shaft = (yn > .70) & (yn < .875) & (mx > .24) & (mx < .318)
                tongue = (yn > .385) & (yn < .50) & (mx > .04) & (mx < .25) | (yn < .055) & (mx > .04) & (mx < .23)
                boot_area = np.clip(blur((foot | shaft | tongue) * step(8, 15, chroma), 2), 0, 1)
                cloth = cloth * (1 - boot_area)
            patch = np.zeros((size, size), np.float32)
            if part == 'body':
                for x0, y0, x1, y1 in PATCHES[avatar]:
                    s = size / 900
                    patch[int(y0 * s):int(y1 * s), int(x0 * s):int(x1 * s)] = 1
                patch = np.clip(blur(patch, 2) * 1.6, 0, 1)
                cloth = np.maximum(cloth, patch)
            if part == 'head' and avatar in ('Military_Male_02', 'Military_Male_05'):  # printed name tape on the cap
                patch[int(.56 * size):int(.63 * size), int(.8 * size):] = 1
                cloth = np.maximum(cloth, patch * step(20, 40, lum))
            wide = blur(lum, 40 * size / 1024) + 8
            fold = np.clip(blur(lum, 4.5 * size / 1024) / wide, .35, 1.5)
            detail = np.clip(lum / (blur(lum, 4.5 * size / 1024) + 6), .5, 1.5)
            shade = (fold ** 1.15) * (1 + (detail - 1) * .22)
            shade = shade * (1 - patch) + patch * np.clip(blur(lum, 30) / wide, .8, 1.1)
            pat = camo(size) * shade[..., None]
            # Webbing and plate carrier read warmer than the uniform cloth: solid ranger-olive instead of camouflage.
            if part == 'body' and avatar not in ('Military_Male_05',):
                gr = blur(a[..., 1] - a[..., 0], 9)
                vest = (1 - step(-1.5, 3.0, gr))
                xx = np.arange(size)[None, :] / size
                vest = vest * step(.28, .33, xx) * (1 - step(.67, .72, xx))
                sol = np.array([86, 84, 62]) * np.clip(lum / wide, .25, 1.6)[..., None]
                sol = sol * (1 - patch[..., None]) + np.array([80, 79, 58]) * patch[..., None]
                pat = pat * (1 - vest[..., None]) + sol * vest[..., None]
            out = a * (1 - cloth[..., None]) + pat * cloth[..., None]
            warm = (1 - cloth)
            if part == 'body':  # tan boots become dark brown, skin gets the character's tone
                xx = np.arange(size)[None, :] / size
                boots = warm * step(30, 45, chroma) * (1 - step(62, 78, chroma)) * step(60, 90, lum)
                boots = np.maximum(np.clip(blur(boots, 3) * 1.3, 0, 1), boot_area)
                out = out * (1 - boots[..., None]) + (lum[..., None] / 170 * np.array([82, 62, 46])) * boots[..., None]
                skin = warm * step(55, 75, chroma)
            else:
                skin = warm * step(12, 35, chroma) if part == 'head' else 0 * warm
            tone = 1 + (np.array(SKIN[avatar]) - 1) * (np.asarray(skin)[..., None])
            out = out * tone
            nn = np.asarray(nrm).astype(np.float32)
            nn = nn * (1 - patch[..., None]) + np.array([128, 128, 255]) * patch[..., None]
            nrm = Image.fromarray(nn.astype(np.uint8))
        if avatar == 'Military_Male_02' and part == 'head':  # greying moustache for the senior NCO
            y, x = np.mgrid[0:size, 0:size] / size
            dx = np.abs(x - .5)
            m = np.exp(-((y - (.373 + dx * .16)) / .0095) ** 2) * (1 - step(.045, .068, dx))
            strands = .65 + .5 * noise(size, 300, 60, 5)
            m = np.clip(m * strands * 1.15, 0, .92)[..., None]
            out = out * (1 - m) + np.array([46, 37, 31]) * m
        rough = np.clip(.95 - .55 * spec, .3, .97)
        o = f'{OUT}/{avatar}_{part}'
        Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).save(o + '_color.png', compress_level=1)
        nrm.save(o + '_normal.png', compress_level=1)
        r = (rough * 255).astype(np.uint8)
        Image.merge('RGB', [Image.fromarray(v) for v in (np.full_like(r, 255), r, np.zeros_like(r))]).save(o + '_rough.png', compress_level=1)
    return avatar


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    jobs = [(n, f'{SRC}/Assets/Avatars/Professions/{n}') for n in PATCHES] + [('Male_Adult_15', f'{SRC}/Assets/Avatars/Adults/Male_Adult_15')]
    with Pool(4) as p:
        for n in p.imap_unordered(convert, jobs):
            print(n)
