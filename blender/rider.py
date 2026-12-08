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

# Oberkörper: wattierte Jacke mit Kammern, Brust-Streifen, Saum, Reissverschluss, Taschen, Kragen
T = [(-0.255, 0.17, 0.12), (-0.235, 0.198, 0.14), (-0.19, 0.192, 0.136), (-0.15, 0.178, 0.128), (-0.1, 0.188, 0.134),
     (-0.05, 0.18, 0.13), (0.0, 0.195, 0.14), (0.06, 0.207, 0.146), (0.13, 0.208, 0.142), (0.19, 0.19, 0.128),
     (0.235, 0.14, 0.105), (0.26, 0.095, 0.088)]
join('torso', [
    (loft(T, seg=12), JACKET),
    (ring(0.035, 0.095, 0.212, 0.151), ACCENT),
    (ring(-0.258, -0.215, 0.203, 0.145), ACCENT),
    (box(0.018, 0.012, 0.44, at=(0, -0.146, 0.0)), DARK),
    (box(0.075, 0.014, 0.022, at=(-0.105, -0.135, -0.085)), ACCENT),
    (box(0.075, 0.014, 0.022, at=(0.105, -0.135, -0.085)), ACCENT),
    (loft([(0.22, 0.106, 0.1), (0.29, 0.104, 0.098), (0.33, 0.1, 0.094)], seg=12, cap_top=False), JACKET),
    (sphere(0.1, at=(0, 0.075, 0.25), scale=(1.1, 0.55, 0.7)), JACKET),   # Kapuze hinten
])

# Hüfte (Achse = links-rechts)
join('hips', [(loft([(-0.15, 0.05, 0.055), (-0.125, 0.1, 0.112), (0, 0.108, 0.12), (0.125, 0.1, 0.112), (0.15, 0.05, 0.055)], seg=10), PANTS)])

# Oberschenkel: Hüfte (−Z) bis Knie (+Z); vorne = +Y
join('thigh', [
    (loft([(-0.29, 0.06, 0.06), (-0.25, 0.088, 0.092), (-0.05, 0.086, 0.088), (0.15, 0.074, 0.076), (0.24, 0.068, 0.07), (0.28, 0.055, 0.055)], seg=9), PANTS),
    (sphere(0.05, at=(0, 0.058, 0.21), scale=(1.0, 0.55, 1.1)), DARK),  # Kniebesatz
    (box(0.012, 0.02, 0.3, at=(0.085, 0, -0.06)), ACCENT),              # Seitennaht
])
# Unterschenkel: Knie (−Z) bis Knöchel (+Z), Hosenbein weit über dem Schuh
join('shin', [
    (loft([(-0.26, 0.056, 0.056), (-0.22, 0.068, 0.07), (0.0, 0.064, 0.066), (0.1, 0.072, 0.074), (0.19, 0.088, 0.092), (0.245, 0.09, 0.094), (0.25, 0.05, 0.05)], seg=9), PANTS),
    (ring(0.2, 0.24, 0.092, 0.096, seg=9), DARK),
])
# Oberarm: Schulter (−Z) bis Ellbogen (+Z), gepolstert
join('upper', [(loft([(-0.2, 0.05, 0.05), (-0.16, 0.074, 0.074), (-0.06, 0.07, 0.07), (0.02, 0.074, 0.074), (0.12, 0.066, 0.066), (0.19, 0.05, 0.05)], seg=9), JACKET)])
# Unterarm mit Bündchen
join('fore', [
    (loft([(-0.17, 0.05, 0.05), (-0.13, 0.064, 0.064), (0.04, 0.06, 0.06), (0.11, 0.064, 0.064), (0.12, 0.05, 0.05)], seg=9), JACKET),
    (loft([(0.1, 0.067, 0.067), (0.17, 0.064, 0.064)], seg=9), ACCENT),
])
# Handschuh (Fäustling mit Daumen)
join('glove', [
    (sphere(0.058, scale=(0.95, 1.15, 1.25), sub=2), DARK),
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
export(sys.argv[-1])
print('exportiert', sys.argv[-1])
