// Reine Weltdaten ohne Rendering: Höhe, Normalen, Strecke, Kicker, Tore, Bäume.
// Wird vom Spiel und vom Headless-Test (scripts/sim.ts) gleich benutzt.
import * as THREE from 'three';

export const X_MIN = -270, X_MAX = 270, Z_MIN = -90, Z_MAX = 1640;
export const START_Z = 0;
export const FINISH_Z = 1470;
export const PISTE_HALF = 24; // halbe Breite der präparierten Piste

// ---------- Zufall & Noise ----------
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x: number, y: number) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function vnoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// ---------- Hangprofil ----------
// (z, Neigung in Grad). Wechsel aus steilen und flachen Stücken gibt Rhythmus.
const SLOPE: [number, number][] = [
  [-90, 4], [-20, 6], [30, 15], [140, 21], [240, 26], [320, 19], [400, 14], [470, 20],
  [560, 26], [650, 22], [720, 15], [800, 19], [880, 27], [960, 24], [1040, 16], [1120, 20],
  [1220, 25], [1320, 21], [1400, 13], [1470, 6], [1540, 3], [1640, 2],
];
function slopeDeg(z: number) {
  if (z <= SLOPE[0][0]) return SLOPE[0][1];
  for (let i = 1; i < SLOPE.length; i++) {
    const [z1, d1] = SLOPE[i];
    if (z <= z1) {
      const [z0, d0] = SLOPE[i - 1];
      return d0 + (d1 - d0) * smooth(z0, z1, z);
    }
  }
  return SLOPE[SLOPE.length - 1][1];
}
// Kumulierte Höhe entlang z, 0.5-m-Raster
const STEP = 0.5;
const N_TABLE = Math.ceil((Z_MAX - Z_MIN) / STEP) + 2;
const baseTable = new Float32Array(N_TABLE);
{
  let h = 0;
  for (let i = 0; i < N_TABLE; i++) {
    baseTable[i] = h;
    h -= Math.tan((slopeDeg(Z_MIN + i * STEP) * Math.PI) / 180) * STEP;
  }
}
function baseZ(z: number) {
  const f = (Math.min(Math.max(z, Z_MIN), Z_MAX) - Z_MIN) / STEP;
  const i = Math.floor(f), t = f - i;
  return baseTable[i] + (baseTable[i + 1] - baseTable[i]) * t;
}

// ---------- Strecke ----------
export function pathX(z: number) {
  return 34 * Math.sin(z * 0.0062 + 0.4) + 17 * Math.sin(z * 0.0151 + 1.3) - 25;
}
export function pathDX(z: number) {
  return 34 * 0.0062 * Math.cos(z * 0.0062 + 0.4) + 17 * 0.0151 * Math.cos(z * 0.0151 + 1.3);
}
export function pathYaw(z: number) {
  return Math.atan2(pathDX(z), 1);
}

/** Höhe ohne Kicker (das ist das Gelände-Mesh). */
export function baseHeight(x: number, z: number) {
  const d = x - pathX(z);
  const e = Math.max(0, Math.abs(d) - PISTE_HALF);
  const valley = 0.0012 * d * d + 72 * (1 - Math.exp(-((e / 52) ** 2))) + 0.14 * e;
  const offPiste = smooth(0, 14, e);
  const n1 = vnoise(x * 0.018, z * 0.018) * 1.6;
  const n2 = vnoise(x * 0.06 + 7, z * 0.06 + 3) * 0.35;
  const n3 = vnoise(x * 0.2 + 11, z * 0.2) * 0.12 * offPiste;
  const rolls = Math.sin(z * 0.041 + Math.sin(x * 0.03)) * 0.5;
  const bumps = (n1 + rolls) * (0.55 + 0.6 * offPiste) + n2 + n3;
  return baseZ(z) + valley + bumps;
}

// ---------- Kicker ----------
export interface Kicker {
  z: number; off: number; H: number; L: number; W: number;
  x: number; y: number; yaw: number; cos: number; sin: number;
}
const KDEF: [number, number, number, number, number][] = [
  // z, Versatz zur Streckenmitte, Höhe, Länge, Breite
  [190, 0, 1.5, 9, 8],
  [430, -9, 1.3, 8, 7],
  [430, 9, 2.2, 11, 8],
  [600, 0, 2.0, 10, 10],
  [900, -7, 2.6, 12, 9],
  [1000, 8, 1.8, 9, 8],
  [1150, 0, 2.3, 11, 10],
  [1250, -10, 1.6, 9, 7],
  [1350, 4, 2.4, 11, 10],
];
export const kickers: Kicker[] = KDEF.map(([z, off, H, L, W]) => {
  const yaw = pathYaw(z);
  // Kicker liegt quer zur Fahrtrichtung, Lippe bei z
  const x = pathX(z) + off * Math.cos(yaw);
  return { z, off, H, L, W, x, y: 0, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) };
});
const LIP_DROP = 0.7;
/** Höhe des Kickers an (x,z) relativ zum Grundgelände. */
export function kickerHeight(x: number, z: number) {
  let best = 0;
  for (const k of kickers) {
    const dx = x - k.x, dz = z - k.z;
    if (Math.abs(dz) > k.L + 4 || Math.abs(dx) > k.L + k.W) continue;
    // lokale Achsen: u entlang Fahrtrichtung (0 = Lippe), w quer
    const u = dx * k.sin + dz * k.cos;
    const w = dx * k.cos - dz * k.sin;
    const s = u + k.L; // 0 am Rampenanfang, L an der Lippe
    if (s < 0 || s > k.L + LIP_DROP) continue;
    let prof: number;
    if (s <= k.L) { const t = s / k.L; prof = k.H * t * t; }
    else prof = k.H * (1 - (s - k.L) / LIP_DROP);
    const lat = 1 - smooth(k.W / 2, k.W / 2 + 2, Math.abs(w));
    const h = prof * lat;
    if (h > best) best = h;
  }
  return best;
}

export function groundHeight(x: number, z: number) {
  return baseHeight(x, z) + kickerHeight(x, z);
}

const _n = new THREE.Vector3();
export function groundNormal(x: number, z: number, out = _n) {
  const e = 0.2;
  const hx = groundHeight(x + e, z) - groundHeight(x - e, z);
  const hz = groundHeight(x, z + e) - groundHeight(x, z - e);
  return out.set(-hx, 2 * e, -hz).normalize();
}
export function baseNormal(x: number, z: number, out = _n) {
  const e = 0.5;
  const hx = baseHeight(x + e, z) - baseHeight(x - e, z);
  const hz = baseHeight(x, z + e) - baseHeight(x, z - e);
  return out.set(-hx, 2 * e, -hz).normalize();
}

// ---------- Tore ----------
export interface Gate { z: number; x: number; half: number; color: number; }
export const gates: Gate[] = [];
{
  let i = 0;
  for (let z = 70; z < FINISH_Z - 40; z += 68) {
    // nicht direkt auf einen Kicker setzen
    if (kickers.some(k => Math.abs(k.z - z) < 16)) z += 20;
    const side = i % 2 === 0 ? -1 : 1;
    gates.push({ z, x: pathX(z) + side * 7, half: 5.5, color: side < 0 ? 0xe5383b : 0x2f6fe4 });
    i++;
  }
}

// ---------- Bäume, Felsen ----------
export interface Tree { x: number; z: number; y: number; s: number; r: number; }
export interface Rock { x: number; z: number; y: number; s: number; ry: number; }
export const trees: Tree[] = [];
export const rocks: Rock[] = [];
{
  const R = rng(7);
  for (let i = 0; i < 5200 && trees.length < 2300; i++) {
    const z = Z_MIN + R() * (Z_MAX - Z_MIN);
    const x = X_MIN + R() * (X_MAX - X_MIN);
    const d = Math.abs(x - pathX(z));
    const e = d - PISTE_HALF;
    if (e < 5) continue;
    const n = baseNormal(x, z);
    if (n.y < 0.62) continue; // zu steil: dort sind Felsen
    const dens = smooth(5, 40, e) * (0.55 + 0.45 * vnoise(x * 0.03, z * 0.03));
    if (R() > dens) continue;
    const s = 0.75 + R() * 0.75;
    trees.push({ x, z, y: baseHeight(x, z), s, r: 0.55 * s });
  }
  // ein paar Baum-Inseln auf breiten Stellen, damit man Linien wählen muss
  const islands = [[520, 15], [760, -14], [1080, 13]];
  for (const [zc, off] of islands) {
    for (let j = 0; j < 6; j++) {
      const z = zc + (R() - 0.5) * 16;
      const x = pathX(z) + off + (R() - 0.5) * 6;
      const s = 0.8 + R() * 0.5;
      trees.push({ x, z, y: baseHeight(x, z), s, r: 0.55 * s });
    }
  }
  // Versteck für den alten Stollen (Easter Egg, siehe tunnel.ts): dichter Baumriegel mit einer schmalen Lücke
  {
    const ez = 648, e0 = PISTE_HALF + 6;
    const ex = pathX(ez) - e0;
    // Richtung, aus der man kommt (von der Piste her)
    const ax = (pathX(ez - 12) - (PISTE_HALF + 0)) - ex, az = -12;
    const al = Math.hypot(ax, az);
    const ux = ax / al, uz = az / al;
    for (let j = 0; j < 70; j++) {
      const a = R() * Math.PI * 2, r = 3.5 + R() * 13;
      const x = ex + Math.cos(a) * r, z = ez + Math.sin(a) * r;
      if (Math.abs(x - pathX(z)) < PISTE_HALF + 1.5) continue;
      // Gasse frei lassen
      const px = x - ex, pz = z - ez;
      const along = px * ux + pz * uz, side = Math.abs(px * uz - pz * ux);
      if (along > -2 && side < 2.6) continue;
      const s = 0.8 + R() * 0.6;
      trees.push({ x, z, y: baseHeight(x, z), s, r: 0.55 * s });
    }
  }
  for (let i = 0; i < 4000 && rocks.length < 520; i++) {
    const z = Z_MIN + R() * (Z_MAX - Z_MIN);
    const x = X_MIN + R() * (X_MAX - X_MIN);
    const e = Math.abs(x - pathX(z)) - PISTE_HALF;
    if (e < 10) continue;
    const n = baseNormal(x, z);
    if (n.y > 0.75 && R() > 0.06) continue;
    rocks.push({ x, z, y: baseHeight(x, z) - 0.4, s: 0.8 + R() * 2.8, ry: R() * 6.28 });
  }
}

// Raster für schnelle Kollisionsabfrage
const CELL = 8;
const grid = new Map<number, Tree[]>();
const key = (cx: number, cz: number) => cx * 100000 + cz;
for (const t of trees) {
  const k = key(Math.floor(t.x / CELL), Math.floor(t.z / CELL));
  let a = grid.get(k);
  if (!a) grid.set(k, (a = []));
  a.push(t);
}
export function hitTree(x: number, z: number, y: number, radius = 0.35): Tree | null {
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const a = grid.get(key(cx + i, cz + j));
    if (!a) continue;
    for (const t of a) {
      const dx = x - t.x, dz = z - t.z;
      const rr = t.r + radius;
      if (dx * dx + dz * dz < rr * rr && y < t.y + 7 * t.s) return t;
    }
  }
  return null;
}
