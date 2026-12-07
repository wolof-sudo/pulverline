"""Bereitet die CC0-Texturen fürs Web vor: verkleinern, packen, WebP.
Quelle: Mirrors von ambientCG und Poly Haven (alle CC0). Siehe CREDITS.md.
Aufruf: python3 -I scripts/assets.py <quellordner zuujis-cc0> <ziel public/tex>"""
import sys, os, numpy as np
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)

def load(p, size=None, mode='RGB'):
    im = Image.open(os.path.join(src, p)).convert(mode)
    if size: im = im.resize((size, size), Image.LANCZOS)
    return im

def pack_nr(nrm, rough, size, out):
    """R,G = Normal xy (OpenGL), B = Rauheit. z rechnet der Shader zurück."""
    n = np.asarray(load(nrm, size)).astype(np.uint8)
    r = np.asarray(load(rough, size, 'L')).astype(np.uint8)
    o = np.dstack([n[..., 0], n[..., 1], r])
    Image.fromarray(o, 'RGB').save(os.path.join(dst, out), 'WEBP', quality=88, method=6)

def col(p, size, out, q=86):
    load(p, size).save(os.path.join(dst, out), 'WEBP', quality=q, method=6)

S = 'ambientcg-materials-snow/'
col(S + 'Snow005/1K-JPG/Snow005_1K-JPG_Color.jpg', 1024, 'snow_a_col.webp')
pack_nr(S + 'Snow005/1K-JPG/Snow005_1K-JPG_NormalGL.jpg', S + 'Snow005/1K-JPG/Snow005_1K-JPG_Roughness.jpg', 1024, 'snow_a_nr.webp')
col(S + 'Snow010A/1K-JPG/Snow010A_1K-JPG_Color.jpg', 1024, 'snow_b_col.webp')
pack_nr(S + 'Snow010A/1K-JPG/Snow010A_1K-JPG_NormalGL.jpg', S + 'Snow010A/1K-JPG/Snow010A_1K-JPG_Roughness.jpg', 1024, 'snow_b_nr.webp')
R = 'polyhaven-textures-stone/dark_rock/1k/'
col(R + 'dark_rock_diff_1k.jpg', 1024, 'rock_col.webp')
pack_nr(R + 'dark_rock_nor_gl_1k.jpg', R + 'dark_rock_rough_1k.jpg', 1024, 'rock_nr.webp')

# Himmel: HDR (RGBE) lesen, für den Hintergrund tonemappen, Licht-HDR 1k kopieren
def read_hdr(path):
    with open(path, 'rb') as f:
        data = f.read()
    hdr_end = data.index(b'\n\n') + 2
    head = data[:hdr_end].decode('latin1')
    rest = data[hdr_end:]
    line_end = rest.index(b'\n')
    dims = rest[:line_end].decode().split()
    h, w = int(dims[1]), int(dims[3])
    buf = np.frombuffer(rest[line_end + 1:], dtype=np.uint8)
    img = np.zeros((h, w, 4), np.uint8)
    pos = 0
    for y in range(h):
        assert buf[pos] == 2 and buf[pos + 1] == 2, 'nur RLE-HDR unterstützt'
        pos += 4
        for c in range(4):
            x = 0
            row = img[y, :, c]
            while x < w:
                n = int(buf[pos]); pos += 1
                if n > 128:
                    n -= 128; row[x:x + n] = buf[pos]; pos += 1
                else:
                    row[x:x + n] = buf[pos:pos + n]; pos += n
                x += n
    e = img[..., 3].astype(np.float32)
    scale = np.where(e > 0, np.ldexp(1.0, (e - 136).astype(np.int32)), 0)
    return img[..., :3].astype(np.float32) * scale[..., None]

H = 'polyhaven-hdris-pure-skies/kloofendal_48d_partly_cloudy_puresky/'
rgb = read_hdr(os.path.join(src, H + 'kloofendal_48d_partly_cloudy_puresky_2k.hdr'))
# ACES-ähnliches Tonemapping, Sonne darf ausbrennen
x = rgb * 0.55
a, b, c, d, e = 2.51, 0.03, 2.43, 0.59, 0.14
t = np.clip((x * (a * x + b)) / (x * (c * x + d) + e), 0, 1)
srgb = np.where(t <= 0.0031308, 12.92 * t, 1.055 * np.power(t, 1 / 2.4) - 0.055)
Image.fromarray((srgb * 255 + 0.5).astype(np.uint8), 'RGB').save(os.path.join(dst, 'sky.webp'), 'WEBP', quality=90, method=6)
import shutil
shutil.copy(os.path.join(src, H + 'kloofendal_48d_partly_cloudy_puresky_1k.hdr'), os.path.join(dst, 'sky_1k.hdr'))
# Sonnenrichtung aus dem hellsten Punkt bestimmen
lum = rgb.sum(-1)
yy, xx = np.unravel_index(np.argmax(lum), lum.shape)
hh, ww = lum.shape
print('sun pixel', xx, yy, 'u', xx / ww, 'v', yy / hh, 'elev deg', 90 - yy / hh * 180)
for f in sorted(os.listdir(dst)):
    print(f, os.path.getsize(os.path.join(dst, f)) // 1024, 'KB')
