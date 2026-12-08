# Fahrer-Teile für Pulverline. Aufruf: python blender/rider.py public/models/rider.glb
# Jedes Teil ist ein eigenes Objekt; das Spiel setzt sie per Gelenk-Steuerung (IK) zusammen.
# Achsen (Blender): +Z = Knochenrichtung (im Spiel +Y), Front der Jacke = -Y.
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
from common import *

reset()
JACKET, PANTS, ACCENT, DARK = mat('jacket', (0.1, 0.2, 0.8)), mat('pants', (0.05, 0.06, 0.1)), mat('accent', (1, 0.45, 0.1)), mat('dark', (0.04, 0.045, 0.06))
SOLE, METAL = mat('sole', (0.12, 0.13, 0.16)), mat('metal', (0.7, 0.72, 0.76))

def ring(z0, z1, rx, ry, seg=12, dy=0.0):
    return loft([(z0, rx, ry, 0, dy), (z1, rx, ry, 0, dy)], seg=seg, cap_top=False, cap_bottom=False)

# Freeride-Look: Oversize-Anorak mit Farbblöcken (jacket unten, jacket2 oben), Kängurutasche, Half-Zip,
# grosse Kapuze, Kordeln; Baggy-Pants mit Cargotaschen und weitem Saum über dem Schuh.
JACKET2, PANTS2 = mat('jacket2', (0.95, 0.9, 0.8)), mat('pants2', (0.1, 0.1, 0.12))
LOW = [(-0.335, 0.226, 0.168), (-0.3, 0.234, 0.172), (-0.2, 0.226, 0.165), (-0.08, 0.224, 0.162), (0.06, 0.236, 0.166), (0.13, 0.242, 0.163)]
UP = [(0.13, 0.242, 0.163), (0.16, 0.24, 0.158), (0.2, 0.228, 0.148), (0.245, 0.172, 0.118), (0.272, 0.112, 0.096)]
join('torso', [
    (loft(LOW, seg=14, cap_top=False), JACKET),
    (loft(UP, seg=14, cap_bottom=False), JACKET2),
    (ring(0.12, 0.142, 0.246, 0.168, seg=14), ACCENT),                         # Trennstreifen
    (ring(-0.338, -0.3, 0.238, 0.176, seg=14), JACKET2),                     # Saumbund
    (box(0.2, 0.022, 0.12, at=(0, -0.168, -0.17), bevel=0.01), JACKET2),     # Kängurutasche
    (box(0.17, 0.024, 0.012, at=(0, -0.172, -0.115)), DARK),                 # Taschenkante
    (box(0.016, 0.012, 0.2, at=(0, -0.166, 0.16)), DARK),                   # Half-Zip
    (box(0.05, 0.014, 0.03, at=(0.11, -0.164, 0.06)), JACKET2),              # Brust-Logo
    (box(0.008, 0.008, 0.11, at=(-0.04, -0.168, 0.2)), ACCENT),              # Kordeln
    (box(0.008, 0.008, 0.11, at=(0.04, -0.168, 0.2)), ACCENT),
    (sphere(0.012, at=(-0.04, -0.168, 0.14)), DARK), (sphere(0.012, at=(0.04, -0.168, 0.14)), DARK),
    (loft([(0.24, 0.13, 0.112), (0.3, 0.128, 0.11), (0.335, 0.12, 0.104)], seg=14, cap_top=False), JACKET2),  # Kragen
    (sphere(0.13, at=(0, 0.1, 0.27), scale=(1.2, 0.72, 0.62), sub=2), JACKET2),  # Kapuze
    (sphere(0.1, at=(0, 0.075, 0.32), scale=(1.05, 0.6, 0.45), sub=2), JACKET),
])

# Hüfte (Achse = links-rechts), weit
join('hips', [(loft([(-0.17, 0.06, 0.06), (-0.14, 0.12, 0.13), (0, 0.126, 0.136), (0.14, 0.12, 0.13), (0.17, 0.06, 0.06)], seg=10), PANTS)])

# Oberschenkel: Hüfte (−Z) bis Knie (+Z); vorne = +Y. Baggy mit Cargotaschen links und rechts.
join('thigh', [
    (loft([(-0.29, 0.07, 0.07), (-0.25, 0.108, 0.11), (-0.05, 0.108, 0.11), (0.15, 0.098, 0.1), (0.25, 0.092, 0.094), (0.29, 0.07, 0.07)], seg=10), PANTS),
    (box(0.03, 0.1, 0.12, at=(0.1, 0.0, 0.02), bevel=0.01), PANTS2),
    (box(0.03, 0.1, 0.12, at=(-0.1, 0.0, 0.02), bevel=0.01), PANTS2),
    (sphere(0.06, at=(0, 0.075, 0.23), scale=(1.1, 0.5, 1.1)), PANTS2),     # Kniebesatz
])
# Unterschenkel: Knie (−Z) bis Knöchel (+Z), weit ausgestellt über dem Schuh
join('shin', [
    (loft([(-0.26, 0.07, 0.07), (-0.2, 0.092, 0.094), (0.0, 0.09, 0.092), (0.12, 0.102, 0.104), (0.2, 0.118, 0.12), (0.245, 0.124, 0.126), (0.255, 0.06, 0.06)], seg=10), PANTS),
    (ring(0.212, 0.248, 0.127, 0.129, seg=10), PANTS2),
])
# Oberarm: Schulter (−Z) bis Ellbogen (+Z), weite Ärmel im oberen Farbblock
join('upper', [(loft([(-0.2, 0.07, 0.07), (-0.15, 0.092, 0.092), (0.0, 0.088, 0.088), (0.12, 0.082, 0.082), (0.2, 0.066, 0.066)], seg=10), JACKET2)])
# Unterarm im unteren Farbblock, mit Bündchen
join('fore', [
    (loft([(-0.17, 0.066, 0.066), (-0.12, 0.08, 0.08), (0.05, 0.076, 0.076), (0.1, 0.08, 0.08), (0.12, 0.064, 0.064)], seg=10), JACKET),
    (loft([(0.1, 0.082, 0.082), (0.17, 0.07, 0.07)], seg=10), ACCENT),
])
# Handschuh (Fäustling mit Daumen)
join('glove', [
    (sphere(0.066, scale=(0.95, 1.15, 1.25), sub=2), DARK),
    (sphere(0.026, at=(0.05, -0.03, 0.0), scale=(1, 1, 1.4), sub=1), DARK),
    (ring(0.045, 0.085, 0.06, 0.064, seg=10), ACCENT),
])
# Skischuh: Schale, Manschette, Sohle, drei Schnallen
join('boot', [
    (box(0.13, 0.29, 0.12, at=(0, -0.01, -0.035), bevel=0.025), DARK),
    (box(0.112, 0.1, 0.07, at=(0, -0.12, -0.05), bevel=0.02), DARK),
    (loft([(-0.04, 0.066, 0.086, 0, 0.02), (0.1, 0.072, 0.09, 0, 0.025), (0.15, 0.074, 0.088, 0, 0.025)], seg=10), DARK),
    (box(0.138, 0.33, 0.035, at=(0, -0.01, -0.105), bevel=0.008), SOLE),
    (box(0.146, 0.03, 0.022, at=(0, -0.07, 0.0)), ACCENT),
    (box(0.152, 0.03, 0.022, at=(0, -0.035, 0.06)), ACCENT),
    (box(0.156, 0.03, 0.022, at=(0, -0.03, 0.12)), ACCENT),
    (box(0.04, 0.03, 0.03, at=(0.0, 0.135, -0.08)), METAL),
])
# ---------------- Kopf: Helm, Brille, Gesicht ----------------
# Kopf-Koordinaten (nicht Knochen): Z oben, vorne = -Y. Ursprung = Mitte der Brille.
HELMET, GOGGLE, SKIN = mat('helmet', (0.95, 0.95, 0.95)), mat('goggle', (1.0, 0.6, 0.2)), mat('skin', (0.85, 0.62, 0.48))
import bmesh as _bm
from mathutils import Matrix as _M

def arc_band(r_out, r_in, h, a0, a1, seg=18, z=0.0):
    """Gebogenes Band um die Z-Achse; Winkel 0 = vorne (-Y)."""
    bm = _bm.new()
    rings = []
    for i in range(seg + 1):
        a = a0 + (a1 - a0) * i / seg
        sx, sy = math.sin(a), -math.cos(a)
        rings.append([bm.verts.new((sx * r, sy * r, z + dz)) for r, dz in ((r_out, -h / 2), (r_out, h / 2), (r_in, h / 2), (r_in, -h / 2))])
    for a, b in zip(rings, rings[1:]):
        for k in range(4):
            bm.faces.new((a[k], b[k], b[(k + 1) % 4], a[(k + 1) % 4]))
    bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
    _bm.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

# Helmschale: hinten tiefer als vorne, mit Wandstärke
shell = sphere(0.138, at=(0, 0.008, 0.012), scale=(1.0, 1.15, 1.08), sub=3)
_bm.ops.bisect_plane(shell, geom=list(shell.verts) + list(shell.edges) + list(shell.faces), plane_co=(0, 0, 0.012), plane_no=(0, 0.28, 1), clear_inner=True)
_bm.ops.solidify(shell, geom=list(shell.faces), thickness=0.012)
_bm.ops.recalc_face_normals(shell, faces=shell.faces)
hp = [(shell, HELMET)]
# Mittelstreifen entlang der Schale (Akzentfarbe), folgt der Ellipse der Schale
def stripe(w, a0, a1, seg=16, off=0.005):
    bm = _bm.new(); rows = []
    for i in range(seg + 1):
        a = a0 + (a1 - a0) * i / seg
        ry, rz = 0.138 * 1.15 + off, 0.138 * 1.08 + off
        y, z = math.sin(a) * ry + 0.008, math.cos(a) * rz + 0.012
        ny, nz = math.sin(a) / ry, math.cos(a) / rz; l = math.hypot(ny, nz); ny, nz = ny / l, nz / l
        t = 0.008
        rows.append([bm.verts.new(p) for p in ((-w / 2, y, z), (w / 2, y, z), (w / 2, y + ny * t, z + nz * t), (-w / 2, y + ny * t, z + nz * t))])
    for r0, r1 in zip(rows, rows[1:]):
        for k in range(4): bm.faces.new((r0[k], r1[k], r1[(k + 1) % 4], r0[(k + 1) % 4]))
    bm.faces.new(list(reversed(rows[0]))); bm.faces.new(rows[-1])
    _bm.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm
hp.append((stripe(0.036, -1.15, 1.75), ACCENT))
for sx in (-1, 1):
    hp.append((sphere(0.045, at=(sx * 0.128, 0.02, -0.035), scale=(0.45, 1.0, 1.15), sub=2), DARK))   # Ohrpolster
join('helmet', hp, smooth=True)

# Brille: Rahmen, gewölbtes Glas, Band hinten
gog = [(arc_band(0.15, 0.137, 0.064, -1.15, 1.15), DARK),
       (arc_band(0.1525, 0.148, 0.048, -1.0, 1.0, seg=16), GOGGLE),
       (arc_band(0.147, 0.141, 0.036, 1.2, 2 * math.pi - 1.2, seg=20), ACCENT),
       (box(0.022, 0.012, 0.03, at=(0, -0.156, -0.022)), DARK)]
join('goggles', gog, smooth=True)

# Gesicht mit Nase und Halstuch (verdeckt Mund und Kinn)
face = [(sphere(0.104, at=(0, -0.008, -0.03), scale=(0.95, 1.05, 1.12), sub=3), SKIN),
        (sphere(0.02, at=(0, -0.112, -0.045), scale=(0.75, 1.0, 1.2), sub=2), SKIN),
        (loft([(-0.17, 0.078, 0.078, 0, 0.0), (-0.13, 0.096, 0.1, 0, -0.018), (-0.1, 0.104, 0.112, 0, -0.024), (-0.078, 0.1, 0.108, 0, -0.024)], seg=14, cap_top=False, cap_bottom=False), DARK),
        (loft([(-0.088, 0.103, 0.111, 0, -0.024), (-0.076, 0.1, 0.108, 0, -0.024)], seg=14, cap_top=False, cap_bottom=False), ACCENT)]
join('face', face, smooth=True)

# Slouch-Beanie: Strick mit Rippenbund (Akzent), hinten leicht hängend. Kopf-Koordinaten wie Helm.
bean = [(loft([(-0.035, 0.142, 0.152, 0, 0.006), (0.04, 0.146, 0.158, 0, 0.012), (0.1, 0.136, 0.15, 0, 0.03), (0.15, 0.108, 0.122, 0, 0.05), (0.185, 0.07, 0.08, 0, 0.07), (0.2, 0.03, 0.035, 0, 0.08)], seg=16, cap_bottom=False), HELMET)]
for k in range(3):
    z = -0.045 + k * 0.022
    bean.append((ring(z, z + 0.018, 0.148, 0.158, seg=16, dy=0.006), ACCENT))
bean.append((box(0.05, 0.012, 0.03, at=(0, -0.158, 0.0)), DARK))   # Label vorne
join('beanie', bean, smooth=True)

export(sys.argv[-1])
print('exportiert', sys.argv[-1])
