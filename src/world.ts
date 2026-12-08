// Reine Weltdaten ohne Rendering: Höhe, Normalen, Strecke, Kicker, Tore, Bäume.
// Wird vom Spiel und vom Headless-Test (scripts/sim.ts) gleich benutzt.
import * as THREE from 'three';

// Welt ist vollständig deterministisch: alle Zufallswerte kommen aus rng(WORLD_SEED + k).
// Clients im Multiplayer bekommen so dieselbe Welt; WORLD_VERSION bei Änderungen erhöhen.
export const WORLD_SEED = 7;
export const WORLD_VERSION = 3;
export const X_MIN = -1850, X_MAX = 1850, Z_MIN = -90, Z_MAX = 1640;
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

// ---------- Zweite Piste: Waldabfahrt ----------
// Zweigt oben rechts ab, läuft in einem eigenen Tal und kommt unten beim Lift wieder zurück.
export const SEP_MAX = 250;
export function sep2(z: number) {
  return SEP_MAX * smooth(20, 330, z) * (1 - smooth(1290, 1560, z));
}
export function path2X(z: number) {
  const s = sep2(z);
  return pathX(z) + s + 16 * Math.sin(z * 0.011 + 2.0) * (s / SEP_MAX);
}

// ---------- Alle Pisten ----------
// Jede Piste läuft bergab in +z und hat ihr eigenes Tal. Die beiden ersten sind das alte Gebiet in der Mitte,
// die übrigen liegen in Nachbartälern links und rechts (Welt seit v3 rund 5x so gross).
export type Level = 'blue' | 'red' | 'black' | 'park';
export interface Piste { id: string; name: string; level: Level; half: number; z0: number; z1: number; x: (z: number) => number; lift: number; }
const wig = (c: number, a1: number, f1: number, p1: number, a2: number, f2: number, p2: number) =>
  (z: number) => c + a1 * Math.sin(z * f1 + p1) + a2 * Math.sin(z * f2 + p2);
export const pistes: Piste[] = [
  { id: 'pulverline', name: 'Pulverline', level: 'red', half: PISTE_HALF, z0: -60, z1: 1620, x: pathX, lift: 0 },
  { id: 'wald', name: 'Waldabfahrt', level: 'blue', half: PISTE_HALF, z0: 20, z1: 1560, x: path2X, lift: 0 },
  { id: 'nordwand', name: 'Nordwand', level: 'black', half: 18, z0: -50, z1: 1610, x: wig(-640, 42, 0.0071, 1.0, 22, 0.019, 0.3), lift: 1 },
  { id: 'panorama', name: 'Panorama', level: 'blue', half: 28, z0: -50, z1: 1610, x: wig(-1240, 55, 0.0045, 2.2, 15, 0.013, 0), lift: 2 },
  { id: 'park', name: 'Snowpark', level: 'park', half: 32, z0: -50, z1: 1610, x: wig(780, 22, 0.005, 0.7, 9, 0.017, 2.0), lift: 3 },
  { id: 'ostgrat', name: 'Ostgrat', level: 'red', half: 22, z0: -50, z1: 1610, x: wig(1340, 46, 0.0068, 3.0, 20, 0.021, 1.0), lift: 4 },
];
export const LEVEL_COLOR: Record<Level, string> = { blue: '#2f6fe4', red: '#d52b1e', black: '#1a1f2b', park: '#ff7a1a' };
// Pisten-x pro z zwischenspeichern: Gelände wird zeilenweise (gleiches z) abgefragt
let _cz = NaN; const _cx = new Float64Array(pistes.length);
function pisteXs(z: number) {
  if (z !== _cz) { _cz = z; for (let i = 0; i < pistes.length; i++) _cx[i] = pistes[i].x(z); }
  return _cx;
}
/** Abstand zum Rand der nächsten Piste (negativ = auf der Piste), mit der Piste und dem seitlichen Versatz. */
export function nearestPiste(x: number, z: number) {
  const xs = pisteXs(z);
  let best = Infinity, bi = 0, across = 0;
  for (let i = 0; i < pistes.length; i++) {
    const p = pistes[i], d = x - xs[i];
    const e = Math.max(Math.abs(d) - p.half, p.z0 - z, z - p.z1);
    if (e < best) { best = e; bi = i; across = d; }
  }
  return { edge: best, piste: pistes[bi], index: bi, across };
}
/** Abstand zur nächsten Piste, umgerechnet auf die alte Standardbreite (Mitte bei 0). */
export function pisteDist(x: number, z: number) {
  return nearestPiste(x, z).edge + PISTE_HALF;
}
// Grate zwischen den Tälern sind oben am Gipfel und unten im Tal flacher: dort ist das Gebiet offen
function ridgeFade(z: number) {
  return (0.35 + 0.65 * smooth(-90, 80, z)) * (1 - 0.6 * smooth(1440, 1630, z));
}
function valleyProfile(d: number, half = PISTE_HALF, fade = 1) {
  const e = Math.max(0, Math.abs(d) - half);
  return 0.0012 * d * d + (72 * (1 - Math.exp(-((e / 52) ** 2))) + 0.14 * e) * fade;
}
function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

// ---------- Natürliche Hügel ----------
// Weiche Wellen auf den Pisten: Mulden und Kuppen, über die man springen kann.
// (z, Versatz zur Mitte, Höhe, Länge entlang der Piste, Breite, Piste 1/2)
const HILLS: [number, number, number, number, number, 1 | 2][] = [
  [300, -8, 2.2, 15, 11, 1], [362, 10, 1.6, 12, 9, 1], [520, -4, 2.5, 16, 12, 1], [705, 2, 3.0, 18, 14, 1],
  [790, 8, 2.0, 13, 10, 1], [1080, -10, 2.2, 14, 10, 1], [1200, 0, 2.6, 16, 13, 1],
  [380, 0, 2.4, 15, 12, 2], [560, -5, 2.0, 13, 10, 2], [820, 4, 2.8, 17, 13, 2], [1020, 0, 2.2, 14, 11, 2], [1220, -6, 2.0, 13, 10, 2],
];
export const hills = HILLS.map(([z, off, h, rz, rx, p]) => ({ z, x: (p === 1 ? pathX(z) : path2X(z)) + off, h, rz, rx }));
function hillHeight(x: number, z: number) {
  let sum = 0;
  for (const H of hills) {
    const dz = (z - H.z) / H.rz;
    if (dz < -1 || dz > 1) continue;
    const dx = (x - H.x) / H.rx;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d < 1) sum += H.h * (0.5 + 0.5 * Math.cos(Math.PI * d));
  }
  return sum;
}

/** Höhe ohne Kicker (das ist das Gelände-Mesh). */
function rawHeight(x: number, z: number) {
  const xs = pisteXs(z), f = ridgeFade(z);
  // weiches Minimum aller Täler: dazwischen entstehen Grate
  let valley = Infinity, e = Infinity;
  for (let i = 0; i < pistes.length; i++) {
    const p = pistes[i], d = x - xs[i];
    if (Math.abs(d) > 1400) continue;
    const v = valleyProfile(d, p.half, f);
    valley = valley === Infinity ? v : smin(valley, v, 12);
    e = Math.min(e, Math.max(0, Math.abs(d) - p.half));
  }
  if (valley === Infinity) valley = valleyProfile(1400, PISTE_HALF, f);
  const offPiste = smooth(0, 14, e);
  const n1 = vnoise(x * 0.018, z * 0.018) * 1.6;
  const n2 = vnoise(x * 0.06 + 7, z * 0.06 + 3) * 0.35;
  const n3 = vnoise(x * 0.2 + 11, z * 0.2) * 0.12 * offPiste;
  const rolls = Math.sin(z * 0.041 + Math.sin(x * 0.03)) * 0.5;
  const bumps = (n1 + rolls) * (0.55 + 0.6 * offPiste) + n2 + n3;
  // Kuppen und Mulden weit weg von den Pisten: die breiten Grate sollen nicht wie Kuppeln aussehen
  const far = smooth(50, 260, e);
  const relief = far > 0 ? (vnoise(x * 0.0048 + 11, z * 0.0048 + 5) * 42 + vnoise(x * 0.013 + 2, z * 0.013) * 13) * far : 0;
  return baseZ(z) + valley + bumps + relief + hillHeight(x, z);
}

// ---------- Häuser ----------
// Jedes Haus steht auf einer eingeebneten Fläche (Pad), damit es am steilen Hang nicht schwebt.
export interface Building { kind: 'restaurant' | 'hut'; x: number; z: number; yaw: number; y: number; x0: number; x1: number; z0: number; z1: number; top: number; padR: number; }
// Grundriss im Modell (Vorderseite = +z): x ±hx, z von zb bis zf
const BKIND = { restaurant: { hx: 6.6, zb: -6.1, zf: 11.2, top: 13.5 }, hut: { hx: 4.6, zb: -3.6, zf: 4.4, top: 6.5 } };
function makeBuilding(kind: Building['kind'], cx: number, z: number, facePlusX: boolean): Building {
  const k = BKIND[kind], s = facePlusX ? 1 : -1;
  // Mitte des Grundrisses liegt bei cx; Ursprung des Modells entsprechend verschoben
  const mid = (k.zb + k.zf) / 2, x = cx - s * mid;
  const xa = x + s * k.zb, xb = x + s * k.zf;
  const half = Math.max(k.hx, (k.zf - k.zb) / 2);
  const y = rawHeight(cx, z);
  return { kind, x, z, yaw: s * Math.PI / 2, y, x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0: z - k.hx, z1: z + k.hx, top: y + k.top, padR: half * 1.25 + 1 };
}
export const buildings: Building[] = [
  makeBuilding('restaurant', pathX(-58) - 36, -58, true),   // Bergrestaurant links vom Start, Terrasse zur Piste
  makeBuilding('hut', path2X(420) - 34, 420, true),           // Waldhütte an der Waldabfahrt
  makeBuilding('hut', pathX(1525) - 33, 1525, true),          // Talhütte beim Ziel
];
// Nachbartäler: je zwei Hütten auf der Seite gegenüber der Sesselbahn, Eingang zur Piste
for (const p of pistes) {
  if (p.lift === 0) continue;
  const side = p.x(800) > 0 ? 1 : -1; // gegenüber vom Lift
  for (const z of [460, 1180]) buildings.push(makeBuilding('hut', p.x(z) + side * (p.half + 12), z, side < 0));
}
// eingeebnete Plätze für die Stationshäuser der Sesselbahn (werden weiter unten gefüllt)
const stationPads: { x: number; z: number; y: number; r: number }[] = [];
export function baseHeight(x: number, z: number) {
  const h = rawHeight(x, z);
  let out = h;
  for (const p of stationPads) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d > p.r + 12) continue;
    out = p.y + (out - p.y) * smooth(p.r, p.r + 12, d);
  }
  for (const b of buildings) {
    const d = Math.hypot(x - (b.x0 + b.x1) / 2, z - b.z);
    if (d > b.padR + 14) continue;
    const t = smooth(b.padR, b.padR + 14, d);
    out = b.y - 0.05 + (out - b.y + 0.05) * t;
  }
  return out;
}
export function inBuilding(x: number, z: number, margin: number) {
  for (const b of buildings) if (x > b.x0 - margin && x < b.x1 + margin && z > b.z0 - margin && z < b.z1 + margin) return true;
  return false;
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
// Waldabfahrt: weniger, dafür verspielte Kicker
const KDEF2: [number, number, number, number, number][] = [
  [470, 0, 1.4, 8, 8],
  [700, 6, 2.0, 10, 8],
  [940, -5, 1.7, 9, 8],
  [1120, 0, 2.4, 11, 9],
];
// Snowpark-Kicker: gross bis sehr gross ("extreme Schanzen"), dazu kleine Einsteiger-Kicker an der Seite
const PARK = { x: (z: number) => pistes[4].x(z) };
const PARK_KICKERS: [number, number, number, number, number][] = [
  [300, -16, 1.6, 9, 8], [300, 0, 3.2, 14, 12], [300, 16, 1.6, 9, 8],
  [400, 0, 4.2, 17, 13],
  [500, -12, 2.4, 11, 9], [500, 8, 5.2, 20, 14],
  [1090, 0, 6.2, 23, 16],
];
export function path2Yaw(z: number) {
  return Math.atan2(path2X(z + 0.5) - path2X(z - 0.5), 1);
}
export const kickers: Kicker[] = [
  ...KDEF.map(([z, off, H, L, W]) => {
    const yaw = pathYaw(z);
    // Kicker liegt quer zur Fahrtrichtung, Lippe bei z
    const x = pathX(z) + off * Math.cos(yaw);
    return { z, off, H, L, W, x, y: 0, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) };
  }),
  ...KDEF2.map(([z, off, H, L, W]) => {
    const yaw = path2Yaw(z);
    const x = path2X(z) + off * Math.cos(yaw);
    return { z, off, H, L, W, x, y: 0, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) };
  }),
  ...PARK_KICKERS.map(([z, off, H, L, W]) => {
    const yaw = Math.atan2(PARK.x(z + 0.5) - PARK.x(z - 0.5), 1);
    const x = PARK.x(z) + off * Math.cos(yaw);
    return { z, off, H, L, W, x, y: 0, yaw, cos: Math.cos(yaw), sin: Math.sin(yaw) };
  }),
];

// ---------- Snowpark: Rails und Boxen ----------
// Gerade Stangen (rail) und breitere Boxen (box) in Falllinie. Boxen fängt man flach an, auf Rails muss man springen.
export interface Rail { kind: 'rail' | 'box'; a: THREE.Vector3; b: THREE.Vector3; len: number; half: number; dir: THREE.Vector3; yaw: number; }
// z, Versatz, Länge, Höhe über Boden, Art
const RDEF: [number, number, number, number, 'rail' | 'box'][] = [
  [610, -13, 12, 0.25, 'box'], [610, 13, 14, 0.75, 'rail'],
  [690, 0, 22, 0.8, 'rail'],
  [770, -14, 14, 0.8, 'rail'], [770, 0, 16, 0.25, 'box'], [770, 14, 14, 0.8, 'rail'],
  [860, -10, 18, 0.85, 'rail'], [860, 10, 14, 0.3, 'box'],
  [940, 0, 26, 0.9, 'rail'],
  [1010, -12, 20, 0.3, 'box'], [1010, 12, 20, 0.85, 'rail'],
];
export const rails: Rail[] = RDEF.map(([z, off, len, h, kind]) => {
  const yaw = Math.atan2(PARK.x(z + len / 2 + 0.5) - PARK.x(z + len / 2 - 0.5), 1);
  const dx = Math.sin(yaw), dz = Math.cos(yaw);
  const x0 = PARK.x(z) + off * Math.cos(yaw), z0 = z;
  const x1 = x0 + dx * len, z1 = z0 + dz * len;
  const a = new THREE.Vector3(x0, 0, z0), b = new THREE.Vector3(x1, 0, z1);
  a.y = baseHeight(x0, z0) + h; b.y = baseHeight(x1, z1) + h;
  return { kind, a, b, len: a.distanceTo(b), half: kind === 'box' ? 0.45 : 0.12, dir: b.clone().sub(a).normalize(), yaw };
});
const _rp = new THREE.Vector3();
/** Rail unter einem Punkt: Abstand seitlich, Höhe der Oberkante und Position entlang. */
export function railAt(x: number, z: number, reach = 0.4) {
  for (const r of rails) {
    const abx = r.b.x - r.a.x, abz = r.b.z - r.a.z, l2 = abx * abx + abz * abz;
    const t = ((x - r.a.x) * abx + (z - r.a.z) * abz) / l2;
    if (t < 0 || t > 1) continue;
    const lat = Math.hypot(x - r.a.x - abx * t, z - r.a.z - abz * t);
    if (lat > r.half + reach) continue;
    _rp.lerpVectors(r.a, r.b, t);
    return { rail: r, t, lat, y: _rp.y };
  }
  return null;
}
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

// ---------- Halfpipe im Snowpark ----------
// Aus Schnee aufgebaut: flacher Boden (Piste), zwei Wände als Viertelkreis bis fast senkrecht, oben eine Plattform.
export const PIPE = { z0: 1190, z1: 1420, B: 4, R: 5.2, D: 4.6, deck: 2.5, out: 7 };
const PIPE_LIP = Math.sqrt(PIPE.R * PIPE.R - (PIPE.R - PIPE.D) ** 2);
export const pipeX = (z: number) => PARK.x(z);
/** Querschnitt: Höhe der Wand bei Abstand e vom Rand des flachen Bodens. */
export function pipeProfile(e: number) {
  const P = PIPE;
  if (e <= 0) return 0;
  if (e < PIPE_LIP) return P.R - Math.sqrt(P.R * P.R - e * e);
  if (e < PIPE_LIP + P.deck) return P.D;
  if (e < PIPE_LIP + P.deck + P.out) return P.D * (0.5 + 0.5 * Math.cos(Math.PI * (e - PIPE_LIP - P.deck) / P.out));
  return 0;
}
export const PIPE_HALF = PIPE.B + PIPE_LIP + PIPE.deck + PIPE.out;
export const PIPE_LIP_D = PIPE.B + PIPE_LIP;
export function pipeHeight(x: number, z: number) {
  const P = PIPE;
  if (z < P.z0 || z > P.z1) return 0;
  const d = Math.abs(x - PARK.x(z));
  if (d > PIPE_HALF) return 0;
  // Ein- und Ausfahrt: Wände wachsen über 16 m aus dem Boden
  const f = smooth(P.z0, P.z0 + 16, z) * (1 - smooth(P.z1 - 16, P.z1, z));
  return pipeProfile(d - P.B) * f;
}

export function groundHeight(x: number, z: number) {
  return baseHeight(x, z) + kickerHeight(x, z) + pipeHeight(x, z);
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
    if (kickers.some(k => Math.abs(k.z - z) < 16 && Math.abs(k.x - pathX(k.z)) < 40)) z += 20;
    const side = i % 2 === 0 ? -1 : 1;
    gates.push({ z, x: pathX(z) + side * 7, half: 5.5, color: side < 0 ? 0xe5383b : 0x2f6fe4 });
    i++;
  }
}

// ---------- Sesselbahn ----------
// Vom Ziel-Auslauf zurück zum Start. Kein gerades Seil durchs ganze Tal, sondern mehrere
// gerade Abschnitte mit Umlenk-Masten, damit die Bahn im Tal bleibt.
export interface LiftTower { x: number; z: number; y: number; h: number; corner: boolean; }
export const LIFT_BOTTOM_Z = 1585, LIFT_TOP_Z = -50, LIFT_SIDE = 34, LIFT_HANG = 2.3;
export interface LiftDef {
  id: string; name: string;
  ctrl: [number, number][]; towers: LiftTower[]; cable: THREE.Vector3[];
  /** Ausstieg oben: dort landet man auf der Piste */
  exit: { x: number; z: number; yaw: number };
}
function buildLift(id: string, name: string, ctrl: (z: number) => [number, number], exit: LiftDef['exit']): LiftDef {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 28; i++) pts.push(ctrl(LIFT_BOTTOM_Z + (LIFT_TOP_Z - LIFT_BOTTOM_Z) * (i / 28)));
  // Stationshäuser: 6.5 m hinter dem Umlenkrad (unten talseitig, oben bergseitig)
  for (const [i, j] of [[0, 1], [pts.length - 1, pts.length - 2]]) {
    const [x, z] = pts[i], [x2, z2] = pts[j];
    const l = Math.hypot(x2 - x, z2 - z), dx = (x2 - x) / l, dz = (z2 - z) / l;
    const hx = x - dx * 6.5, hz = z - dz * 6.5;
    stationPads.push({ x: hx, z: hz, y: rawHeight(hx, hz), r: 8 });
  }
  const towers: LiftTower[] = [];
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    towers.push({ x, z, y: baseHeight(x, z), h: i === 0 || i === pts.length - 1 ? 7 : 10, corner: i > 0 && i < pts.length - 1 });
    if (i === pts.length - 1) break;
    const [x2, z2] = pts[i + 1];
    const len = Math.hypot(x2 - x, z2 - z);
    const n = Math.ceil(len / 140);
    for (let k = 1; k < n; k++) {
      let t = k / n;
      // Masten nicht auf eine Piste stellen
      for (let tries = 0; tries < 12; tries++) {
        const tx = x + (x2 - x) * t, tz = z + (z2 - z) * t;
        if (nearestPiste(tx, tz).edge > 4) break;
        t += 0.6 / n / 12 * (tries % 2 === 0 ? tries + 1 : -(tries + 1));
      }
      const tx = x + (x2 - x) * t, tz = z + (z2 - z) * t;
      towers.push({ x: tx, z: tz, y: baseHeight(tx, tz), h: 10, corner: false });
    }
  }
  // Masten so hoch machen, dass das Seil überall mindestens 6 m über dem Boden hängt
  for (let it = 0; it < 30; it++) {
    let changed = false;
    for (let i = 0; i < towers.length - 1; i++) {
      const a = towers[i], b = towers[i + 1];
      const ya = a.y + a.h, yb = b.y + b.h;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      let need = 0;
      const sa = i === 0, sb = i + 1 === towers.length - 1;
      for (let d = 4; d < len - 4; d += 2) {
        const t = d / len;
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        const clear = ya + (yb - ya) * t - LIFT_HANG - baseHeight(x, z);
        // an den Stationen darf das Seil tief hängen (Ein- und Ausstieg)
        const req = Math.min(6, sa ? 2 + d * 0.12 : 6, sb ? 2 + (len - d) * 0.12 : 6);
        need = Math.max(need, req - clear);
      }
      if (need > 0.05) {
        const ia = i === 0 ? 0 : 1, ib = i + 1 === towers.length - 1 ? 0 : 1;
        if (ia + ib === 0) continue;
        if (ia) a.h += need / (ia + ib) + 0.3;
        if (ib) b.h += need / (ia + ib) + 0.3;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return { id, name, ctrl: pts, towers, cable: towers.map((t) => new THREE.Vector3(t.x, t.y + t.h, t.z)), exit };
}
// Lift 0: Sesselbahn im Haupttal, rechts neben der Waldabfahrt; oben und unten treffen sich beide Pisten
export const lifts: LiftDef[] = [
  buildLift('haupt', 'Sesselbahn Pulverline', (z) => [Math.max(pathX(z), path2X(z)) + LIFT_SIDE, z], { x: pathX(-26) + 6, z: -26, yaw: pathYaw(-26) }),
];
// je eine Sesselbahn in den Nachbartälern, am Pistenrand
for (const p of pistes) {
  if (p.lift === 0) continue;
  const side = p.x(800) > 0 ? -1 : 1; // auf der Seite zum Haupttal hin
  const off = p.half + 16;
  const ez = -26, ex = p.x(ez) + side * 6;
  lifts[p.lift] = buildLift(p.id, `Sesselbahn ${p.name}`, (z) => [p.x(z) + side * off, z], { x: ex, z: ez, yaw: Math.atan2(p.x(ez + 1) - p.x(ez - 1), 2) });
}
export const liftTowers = lifts[0].towers;
export const liftCtrlPts = lifts[0].ctrl;
/** Seil-Punkte (Mastspitzen) von unten nach oben. */
export const liftCable = lifts[0].cable;
/** Abstand eines Punkts zur nächsten Seil-Linie am Boden (für Bäume). */
export function liftDist(x: number, z: number) {
  let best = Infinity;
  for (const L of lifts) {
    const c = L.cable;
    for (let i = 0; i < c.length - 1; i++) {
      const a = c[i], b = c[i + 1];
      if (Math.abs(x - a.x) > 200 && Math.abs(x - b.x) > 200) continue;
      const abx = b.x - a.x, abz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)));
      best = Math.min(best, Math.hypot(x - a.x - abx * t, z - a.z - abz * t));
    }
  }
  return best;
}

// ---------- Bäume, Felsen ----------
export interface Tree { x: number; z: number; y: number; s: number; r: number; }
export interface Rock { x: number; z: number; y: number; s: number; ry: number; }
export const trees: Tree[] = [];
export const rocks: Rock[] = [];
{
  const R = rng(7);
  const AREA = (X_MAX - X_MIN) * (Z_MAX - Z_MIN) / (770 * 1730); // Fläche relativ zum alten Gebiet
  for (let i = 0; i < 16000 * AREA && trees.length < 3800 * AREA; i++) {
    const z = Z_MIN + R() * (Z_MAX - Z_MIN);
    const x = X_MIN + R() * (X_MAX - X_MIN);
    const d = pisteDist(x, z);
    const e = d - PISTE_HALF;
    if (e < 5) continue;
    if (liftDist(x, z) < 7) continue;
    if (inBuilding(x, z, 5)) continue;
    const n = baseNormal(x, z);
    if (n.y < 0.62) continue; // zu steil: dort sind Felsen
    // Wald in Flecken: dichte Wälder, dazwischen offene Lichtungen; ganz oben am Grat lichter
    const forest = smooth(-0.25, 0.3, vnoise(x * 0.0055 + 3, z * 0.0055) + 0.35 * vnoise(x * 0.021, z * 0.021));
    const high = baseHeight(x, z) - baseZ(z);
    const dens = smooth(5, 40, e) * (0.12 + 0.88 * forest) * (0.6 + 0.4 * vnoise(x * 0.03, z * 0.03)) * (1 - 0.5 * smooth(150, 280, high));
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
  for (let i = 0; i < 6000 * AREA && rocks.length < 760 * AREA; i++) {
    const z = Z_MIN + R() * (Z_MAX - Z_MIN);
    const x = X_MIN + R() * (X_MAX - X_MIN);
    const e = pisteDist(x, z) - PISTE_HALF;
    if (e < 10) continue;
    if (inBuilding(x, z, 4)) continue;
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
  // Häuser: Rechteck. Rückgabe als "Baum" mit passendem Mittelpunkt/Radius, damit das Herausschieben stimmt.
  for (const b of buildings) {
    if (x < b.x0 - radius || x > b.x1 + radius || z < b.z0 - radius || z > b.z1 + radius || y > b.top) continue;
    const cx = Math.min(Math.max(x, b.x0), b.x1), cz = Math.min(Math.max(z, b.z0), b.z1);
    if (cx !== x || cz !== z) {
      if ((x - cx) ** 2 + (z - cz) ** 2 < radius * radius) { _bt.x = cx; _bt.z = cz; _bt.r = 0; _bt.y = b.top - 7; _bt.s = 1; return _bt; }
      continue;
    }
    const dl = x - b.x0, dr = b.x1 - x, dn = z - b.z0, df = b.z1 - z, m = Math.min(dl, dr, dn, df);
    const nx = m === dl ? -1 : m === dr ? 1 : 0, nz = nx !== 0 ? 0 : m === dn ? -1 : 1;
    _bt.x = x - nx; _bt.z = z - nz; _bt.r = 1 + m; _bt.y = b.top - 7; _bt.s = 1;
    return _bt;
  }
  return null;
}
const _bt: Tree = { x: 0, z: 0, y: 0, s: 1, r: 0 };
