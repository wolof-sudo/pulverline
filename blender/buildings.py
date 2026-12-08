# Häuser für Pulverline. Aufruf: python blender/buildings.py public/models/buildings.glb
# Objekte: 'restaurant' (Bergrestaurant mit Sonnenterrasse) und 'hut' (Blockhütte).
# Achsen (Blender): Z oben, Vorderseite (Tür, Terrasse) = -Y (im Spiel +Z).
# Der Steinsockel reicht 6 m unter den Boden, damit das Haus auch am Hang nicht schwebt.
import sys, os, math
sys.path.insert(0, os.path.dirname(__file__))
from common import *
import bmesh
from mathutils import Matrix

reset()
STONE, STONE2 = mat('stone', (0.5, 0.5, 0.53)), mat('stone2', (0.36, 0.37, 0.41))
WOOD, WOOD_D, WOOD_L = mat('wood', (0.5, 0.29, 0.15)), mat('wood_dark', (0.27, 0.16, 0.09)), mat('wood_light', (0.68, 0.45, 0.25))
ROOF, SNOW = mat('roof', (0.26, 0.18, 0.15)), mat('snow', (0.95, 0.97, 1.0))
SHUTTER, FRAME, GLASS = mat('shutter', (0.72, 0.1, 0.08)), mat('frame', (0.93, 0.91, 0.86)), mat('window', (1.0, 0.8, 0.45))
SIGN, RED, WHITE, METAL = mat('sign', (0.95, 0.95, 0.95)), mat('red', (0.83, 0.16, 0.12)), mat('white', (0.95, 0.95, 0.95)), mat('metal', (0.3, 0.32, 0.36))


def rot(bm, ang, axis):
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(ang, 3, axis))
    return bm

def move(bm, v):
    bmesh.ops.translate(bm, vec=v, verts=bm.verts)
    return bm

def prism(w, y0, y1, z0, z1):
    """Giebeldreieck: Breite w (X), Tiefe y0..y1, von z0 bis Spitze z1."""
    bm = bmesh.new()
    a = [bm.verts.new(p) for p in [(-w / 2, y0, z0), (w / 2, y0, z0), (0, y0, z1)]]
    b = [bm.verts.new(p) for p in [(-w / 2, y1, z0), (w / 2, y1, z0), (0, y1, z1)]]
    bm.faces.new(a); bm.faces.new(list(reversed(b)))
    for i in range(3):
        j = (i + 1) % 3
        bm.faces.new((a[i], b[i], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def roof(half_w, depth, z_eave, z_ridge, y_c=0.0, t=0.32, snow=0.28, along='Y'):
    """Satteldach. along='Y': First läuft entlang Y (Giebel vorne), sonst entlang X."""
    out = []
    run = half_w
    rise = z_ridge - z_eave
    L = math.hypot(run, rise) + 0.15
    ang = math.atan2(rise, run)
    for sd in (-1, 1):
        cx, cz = sd * run / 2, (z_eave + z_ridge) / 2
        slab = box(L, depth, t)
        rot(slab, sd * ang, 'Y')
        cap = box(L - 0.25, depth - 0.3, snow)
        rot(cap, sd * ang, 'Y')
        nx, nz = sd * math.sin(ang), math.cos(ang)   # Normale der Dachfläche (nach aussen-oben)
        move(slab, (cx, y_c, cz))
        move(cap, (cx + nx * (t + snow) / 2, y_c, cz + nz * (t + snow) / 2))
        if along == 'X':
            for b in (slab, cap):
                rot(b, math.pi / 2, 'Z')
        out += [(slab, ROOF), (cap, SNOW)]
    return out

def window(x, y, z, w=1.0, h=1.2, face='-Y', shutters=True):
    """Fenster mit Rahmen, Glas und Fensterläden an einer Wand (face = Wandrichtung)."""
    parts = [(box(w + 0.24, 0.1, h + 0.24), FRAME), (box(w, 0.14, h), GLASS), (box(w + 0.4, 0.2, 0.1, at=(0, 0, -h / 2 - 0.15)), WOOD_D)]
    if shutters:
        for sd in (-1, 1):
            parts.append((box(w * 0.52, 0.08, h + 0.1, at=(sd * (w / 2 + 0.14 + w * 0.26), 0, 0)), SHUTTER))
            for k in (-1, 0, 1):   # Querleisten
                parts.append((box(w * 0.46, 0.11, 0.05, at=(sd * (w / 2 + 0.14 + w * 0.26), 0, k * h * 0.3)), WOOD_D))
    ang = {'-Y': 0, '+Y': math.pi, '-X': -math.pi / 2, '+X': math.pi / 2}[face]
    for bm, _ in parts:
        rot(bm, ang, 'Z'); move(bm, (x, y, z))
    return parts

def planks(w, z0, z1, y, step=0.42, face='-Y'):
    """Waagrechte Bretterfugen auf einer Wand."""
    out = []
    z = z0 + step
    while z < z1 - 0.1:
        b = box(w, 0.05, 0.045)
        ang = {'-Y': 0, '+Y': 0, '-X': math.pi / 2, '+X': math.pi / 2}[face]
        rot(b, ang, 'Z')
        move(b, (0, y, z) if face in ('-Y', '+Y') else (y, 0, z))
        out.append((b, WOOD_D))
        z += step
    return out

def railing(x0, x1, y, z, h=1.0, slat=0.22, axis='X'):
    out = []
    L = abs(x1 - x0)
    n = max(1, int(L / slat))
    for i in range(n + 1):
        p = x0 + (x1 - x0) * i / n
        out.append((box(0.07, 0.05, h, at=(p, y, z + h / 2) if axis == 'X' else (y, p, z + h / 2)), WOOD_D))
    top = box(L + 0.1, 0.12, 0.1) if axis == 'X' else box(0.12, L + 0.1, 0.1)
    move(top, ((x0 + x1) / 2, y, z + h) if axis == 'X' else (y, (x0 + x1) / 2, z + h))
    out.append((top, WOOD))
    for p in (x0, x1):
        out.append((box(0.16, 0.16, h + 0.1, at=(p, y, z + h / 2) if axis == 'X' else (y, p, z + h / 2)), WOOD))
    return out


# ---------------- Bergrestaurant ----------------
P = []
W, D = 12.0, 11.0          # Haus: X-Breite, Y-Tiefe
G = 1.2                    # Sockelhöhe über Boden
TY = -D / 2 - 5.2          # Vorderkante der Terrasse
# Sockel inkl. Terrasse, Abschlusskante
P.append((box(W + 1.2, D + 6.4, 7.2, at=(0, (D / 2 + 0.6 + TY) / 2, G - 3.6)), STONE))
P.append((box(W + 1.5, D + 6.7, 0.25, at=(0, (D / 2 + 0.6 + TY) / 2, G + 0.02)), STONE2))
for i in range(9):   # ein paar vorstehende Steine im Sockel
    x = -W / 2 + 0.6 + i * (W - 1.2) / 8
    P.append((box(1.0 + (i % 3) * 0.3, 0.2, 0.45, at=(x, TY - 0.05, G - 0.55 - (i % 2) * 0.55)), STONE2))
# Erdgeschoss
E0, E1 = G + 0.12, G + 3.4
P.append((box(W, D, E1 - E0, at=(0, 0, (E0 + E1) / 2)), WOOD))
P += planks(W + 0.02, E0, E1, -D / 2 - 0.01)
# Obergeschoss (heller) + Giebel vorne/hinten
O1 = E1 + 2.6
P.append((box(W + 0.2, D + 0.2, 0.22, at=(0, 0, E1 + 0.05)), WOOD_D))
P.append((box(W, D, O1 - E1, at=(0, 0, (E1 + O1) / 2)), WOOD_L))
RIDGE = O1 + 3.6
P.append((prism(W, -D / 2, D / 2, O1, RIDGE), WOOD_L))
# Dach mit Schnee, First entlang Y, grosser Vorsprung vorne
P += roof(W / 2 + 1.3, D + 3.2, O1 - 0.66, RIDGE + 0.3, y_c=-0.9)
# Fenster EG vorne (links/rechts der Tür), OG vorne, Giebel, Seiten
for x in (-4.2, -2.2, 2.2, 4.2):
    P += window(x, -D / 2 - 0.02, G + 1.85, 1.1, 1.3)
for x in (-4.0, -1.4, 1.4, 4.0):
    P += window(x, -D / 2 - 0.02, E1 + 1.25, 1.0, 1.2)
P += window(0, -D / 2 - 0.02, O1 + 1.45, 1.6, 0.9, shutters=False)
for sd, face in ((-1, '-X'), (1, '+X')):
    for y in (-2.8, 0.2, 3.2):
        P += window(sd * (W / 2 + 0.02), y, G + 1.85, 1.0, 1.2, face=face)
        P += window(sd * (W / 2 + 0.02), y, E1 + 1.25, 1.0, 1.1, face=face)
for x in (-3.2, 0, 3.2):
    P += window(x, D / 2 + 0.02, G + 1.85, 1.0, 1.2, face='+Y')
# Tür mit Vordach
P.append((box(1.8, 0.16, 2.55, at=(0, -D / 2 - 0.05, G + 1.4)), FRAME))
P.append((box(1.5, 0.22, 2.35, at=(0, -D / 2 - 0.08, G + 1.3)), WOOD_D))
P.append((box(0.12, 0.3, 0.12, at=(0.5, -D / 2 - 0.2, G + 1.3)), METAL))
# Balkon OG vorne (unter dem Dachvorsprung)
BY = -D / 2 - 1.5
P.append((box(W + 0.6, 3.0, 0.22, at=(0, -D / 2 - 1.5 + 0.0, E1 + 0.12)), WOOD))
for x in (-W / 2, -W / 4, 0.0001, W / 4, W / 2):   # Konsolen
    P.append((box(0.22, 3.0, 0.3, at=(x, BY, E1 - 0.12)), WOOD_D))
P += railing(-W / 2 - 0.25, W / 2 + 0.25, -D / 2 - 2.9, E1 + 0.23, 1.05)
P += railing(-D / 2 - 2.9, -D / 2, -W / 2 - 0.25, E1 + 0.23, 1.05, axis='Y')
P += railing(-D / 2 - 2.9, -D / 2, W / 2 + 0.25, E1 + 0.23, 1.05, axis='Y')
# Firstbalken und Giebelzier
P.append((box(0.3, D + 3.4, 0.3, at=(0, -0.9, RIDGE + 0.5)), WOOD_D))
# Schild am Giebel
P.append((box(5.2, 0.12, 1.0, at=(0, -D / 2 - 0.12, O1 + 0.35)), WOOD_D))
P.append((box(4.9, 0.16, 0.8, at=(0, -D / 2 - 0.14, O1 + 0.35)), SIGN))
# Kamin
P.append((box(1.0, 1.0, 3.4, at=(3.0, 2.2, RIDGE - 0.6)), STONE))
P.append((box(1.25, 1.25, 0.25, at=(3.0, 2.2, RIDGE + 1.2)), STONE2))
P.append((box(1.0, 1.0, 0.2, at=(3.0, 2.2, RIDGE + 1.4)), SNOW))
# Sonnenterrasse: Bretterboden, Geländer, Tische mit Schirmen, Bänke
P.append((box(W + 0.8, 5.0, 0.16, at=(0, -D / 2 - 2.6, G + 0.2)), WOOD_L))
for i in range(12):
    P.append((box(W + 0.8, 0.03, 0.02, at=(0, -D / 2 - 0.3 - i * 0.42, G + 0.29)), WOOD_D))
P += railing(-W / 2 - 0.4, -1.2, TY + 0.15, G + 0.28, 0.9, slat=0.5)
P += railing(1.2, W / 2 + 0.4, TY + 0.15, G + 0.28, 0.9, slat=0.5)
P += railing(TY + 0.15, -D / 2, -W / 2 - 0.4, G + 0.28, 0.9, slat=0.5, axis='Y')
P += railing(TY + 0.15, -D / 2, W / 2 + 0.4, G + 0.28, 0.9, slat=0.5, axis='Y')
for k in range(3):   # Treppe zur Terrasse (vorne Mitte)
    P.append((box(2.2, 0.45, 0.4, at=(0, TY - 0.2 - k * 0.45, G - 0.2 - k * 0.4)), STONE2))
for i, x in enumerate((-4.0, 0.0, 4.0)):
    y = -D / 2 - 2.9
    P.append((cyl(0.55, 0.55, 0.08, seg=10, at=(x, y, G + 1.05)), WOOD_L))
    P.append((cyl(0.07, 0.07, 0.8, seg=6, at=(x, y, G + 0.65)), METAL))
    P.append((cyl(0.04, 0.04, 2.0, seg=5, at=(x, y, G + 1.9)), METAL))
    P.append((cyl(1.5, 0.05, 0.55, seg=8, at=(x, y, G + 2.85)), RED if i != 1 else WHITE))
    for sd in (-1, 1):
        P.append((box(1.5, 0.32, 0.08, at=(x, y + sd * 0.95, G + 0.72)), WOOD))
        P.append((box(1.4, 0.08, 0.45, at=(x, y + sd * 1.1, G + 0.42)), WOOD_D))
join('restaurant', P, smooth=False)


# ---------------- Blockhütte ----------------
H = []
W2, D2, G2 = 7.0, 6.0, 0.7
H.append((box(W2 + 0.8, D2 + 0.8, 6.7, at=(0, 0, G2 - 3.35)), STONE))
H.append((box(W2 + 1.0, D2 + 1.0, 0.2, at=(0, 0, G2)), STONE2))
R0, NL = 0.17, 9
for i in range(NL):   # gestapelte Rundhölzer, an den Ecken überstehend
    z = G2 + 0.1 + R0 + i * (2 * R0 * 0.95)
    off = (i % 2) * 0.0
    for sd in (-1, 1):
        H.append((cyl(R0, R0, W2 + 0.7, seg=7, at=(0, sd * D2 / 2, z + (0 if sd < 0 else R0 * 0.0)), axis='X'), WOOD if i % 2 else WOOD_L))
        H.append((cyl(R0, R0, D2 + 0.7, seg=7, at=(sd * W2 / 2, 0, z + R0 * 0.95), axis='Y'), WOOD_L if i % 2 else WOOD))
TOP = G2 + 0.1 + NL * 2 * R0 * 0.95
H.append((box(W2 - 0.1, D2 - 0.1, TOP - G2, at=(0, 0, (TOP + G2) / 2)), WOOD_D))   # Innenwand (füllt Lücken)
RID2 = TOP + 2.4
# Giebel an den Seiten (First entlang X): Bretter
g = prism(D2, -W2 / 2, W2 / 2, TOP, RID2); rot(g, math.pi / 2, 'Z'); H.append((g, WOOD))
H += roof(D2 / 2 + 0.9, W2 + 1.6, TOP - 0.5, RID2 + 0.25, along='X')
H.append((box(W2 + 1.8, 0.26, 0.26, at=(0, 0, RID2 + 0.42)), WOOD_D))
H += window(-1.8, -D2 / 2 - R0 - 0.02, G2 + 1.6, 0.9, 0.9)
H += window(1.9, -D2 / 2 - R0 - 0.02, G2 + 1.6, 0.9, 0.9)
H += window(W2 / 2 + R0 + 0.02, 0, G2 + 1.6, 0.8, 0.8, face='+X')
H.append((box(1.3, 0.16, 2.2, at=(0, -D2 / 2 - R0 - 0.04, G2 + 1.2)), FRAME))
H.append((box(1.05, 0.22, 2.0, at=(0, -D2 / 2 - R0 - 0.07, G2 + 1.1)), WOOD_D))
for k in range(4):    # Diagonalbretter auf der Tür
    H.append((box(0.9, 0.25, 0.08, at=(0, -D2 / 2 - R0 - 0.08, G2 + 0.4 + k * 0.5)), WOOD))
# Kamin
H.append((box(0.7, 0.7, 2.6, at=(-2.0, 1.2, RID2 - 0.5)), STONE))
H.append((box(0.85, 0.85, 0.15, at=(-2.0, 1.2, RID2 + 0.85)), SNOW))
# Holzbeige an der Seite und Bank vorne
for r in range(4):
    for c in range(5 - (r % 2)):
        H.append((cyl(0.16, 0.16, 0.9, seg=6, at=(-W2 / 2 - 0.9, -1.5 + c * 0.34 + (r % 2) * 0.17, G2 + 0.25 + r * 0.29), axis='X'), WOOD_L))
H.append((box(0.5, 2.0, 0.1, at=(-W2 / 2 - 0.9, -0.85, G2 + 1.45)), SNOW))
H.append((box(2.2, 0.4, 0.09, at=(2.4, -D2 / 2 - 0.9, G2 + 0.55)), WOOD))
for sd in (-1, 1):
    H.append((box(0.09, 0.36, 0.5, at=(2.4 + sd * 0.95, -D2 / 2 - 0.9, G2 + 0.27)), WOOD_D))
join('hut', H, smooth=False)

# ---------------- Liftstation (Haus neben dem Umlenkrad) ----------------
S = []
W3, D3, G3 = 9.0, 8.0, 0.4
S.append((box(W3 + 0.6, D3 + 0.6, 7.4, at=(0, 0, G3 - 3.7)), STONE))
S.append((box(W3 + 0.8, D3 + 0.8, 0.2, at=(0, 0, G3)), STONE2))
TOP3 = G3 + 3.8
S.append((box(W3, D3, TOP3 - G3, at=(0, 0, (TOP3 + G3) / 2)), WOOD_L))
S += planks(W3 + 0.02, G3, TOP3, D3 / 2 + 0.01, face='+Y')
for sd in (-1, 1):
    for z in [G3 + 0.4 + k * 0.42 for k in range(8)]:
        b_ = box(0.05, D3 + 0.02, 0.045); move(b_, (sd * (W3 / 2 + 0.01), 0, z)); S.append((b_, WOOD_D))
# Fensterband zur Bahn, Kassenfenster, Tür
S.append((box(6.4, 0.14, 1.5, at=(-0.9, -D3 / 2 - 0.02, G3 + 2.25)), FRAME))
S.append((box(6.1, 0.2, 1.25, at=(-0.9, -D3 / 2 - 0.04, G3 + 2.25)), GLASS))
for x in (-3.5, -1.9, -0.3, 1.3):
    S.append((box(0.1, 0.24, 1.3, at=(x + 0.8 - 0.8, -D3 / 2 - 0.05, G3 + 2.25)), FRAME))
S.append((box(1.5, 0.12, 2.4, at=(3.4, -D3 / 2 - 0.03, G3 + 1.25)), FRAME))
S.append((box(1.2, 0.18, 2.2, at=(3.4, -D3 / 2 - 0.05, G3 + 1.15)), WOOD_D))
S.append((box(3.4, 0.9, 0.12, at=(3.4 - 1.0, -D3 / 2 - 0.45, G3 + 2.8)), ROOF))   # Vordach
S += window(-W3 / 2 - 0.02, 1.5, G3 + 2.2, 1.1, 1.1, face='-X')
S += window(W3 / 2 + 0.02, 1.5, G3 + 2.2, 1.1, 1.1, face='+X')
S += window(0, D3 / 2 + 0.02, G3 + 2.2, 1.4, 1.1, face='+Y')
# Schild über dem Fensterband
S.append((box(4.6, 0.12, 0.78, at=(-0.9, -D3 / 2 - 0.08, TOP3 - 0.55)), WOOD_D))
# flaches Satteldach (First quer), Schnee
S += roof(D3 / 2 + 1.2, W3 + 1.4, TOP3 - 0.25, TOP3 + 1.3, along='X')
r_ = prism(D3, -W3 / 2, W3 / 2, TOP3, TOP3 + 1.2); rot(r_, math.pi / 2, 'Z'); S.append((r_, WOOD))
S.append((cyl(0.15, 0.15, 1.6, seg=6, at=(2.6, 2.0, TOP3 + 1.3)), METAL))
# Skiständer neben der Tür mit ein paar Ski
S.append((box(2.6, 0.08, 0.08, at=(-W3 / 2 + 1.2 - 3.6 + 3.6, -D3 / 2 - 1.3, G3 + 0.9)), METAL))
for sd in (-1, 1):
    S.append((box(0.08, 0.08, 0.9, at=(-W3 / 2 + 1.2 + sd * 1.25, -D3 / 2 - 1.3, G3 + 0.45)), METAL))
for k, m_ in enumerate((RED, SHUTTER, WHITE, RED, WOOD_L, WHITE)):
    b_ = box(0.09, 0.03, 1.65); rot(b_, 0.18, 'X'); move(b_, (-W3 / 2 + 0.2 + k * 0.38, -D3 / 2 - 1.15, G3 + 0.85)); S.append((b_, m_))
join('station', S, smooth=False)

export(sys.argv[-1])
