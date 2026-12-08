// Reine Weltdaten ohne Rendering: Höhe, Normalen, Strecke, Kicker, Tore, Bäume.
// Wird vom Spiel und vom Headless-Test (scripts/sim.ts) gleich benutzt.
import * as THREE from 'three';

export const X_MIN = -270, X_MAX = 500, Z_MIN = -90, Z_MAX = 1640;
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
/** Abstand zur nächsten Piste (Mitte) und welche es ist. */
export function pisteDist(x: number, z: number) {
  const d1 = Math.abs(x - pathX(z)), d2 = Math.abs(x - path2X(z));
  return Math.min(d1, d2);
}
function valleyProfile(d: number) {
  const e = Math.max(0, Math.abs(d) - PISTE_HALF);
  return 0.0012 * d * d + 72 * (1 - Math.exp(-((e / 52) ** 2))) + 0.14 * e;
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
  const d1 = x - pathX(z), d2 = x - path2X(z);
  const e = Math.max(0, Math.min(Math.abs(d1), Math.abs(d2)) - PISTE_HALF);
  // weiches Minimum der beiden Täler: dazwischen entsteht ein Grat
  const valley = smin(valleyProfile(d1), valleyProfile(d2), 12);
  const offPiste = smooth(0, 14, e);
  const n1 = vnoise(x * 0.018, z * 0.018) * 1.6;
  const n2 = vnoise(x * 0.06 + 7, z * 0.06 + 3) * 0.35;
  const n3 = vnoise(x * 0.2 + 11, z * 0.2) * 0.12 * offPiste;
  const rolls = Math.sin(z * 0.041 + Math.sin(x * 0.03)) * 0.5;
  const bumps = (n1 + rolls) * (0.55 + 0.6 * offPiste) + n2 + n3;
  return baseZ(z) + valley + bumps + hillHeight(x, z);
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
];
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

// ---------- Sesselbahn ----------
// Vom Ziel-Auslauf zurück zum Start. Kein gerades Seil durchs ganze Tal, sondern mehrere
// gerade Abschnitte mit Umlenk-Masten, damit die Bahn im Tal bleibt.
export interface LiftTower { x: number; z: number; y: number; h: number; corner: boolean; }
export const LIFT_BOTTOM_Z = 1585, LIFT_TOP_Z = -50, LIFT_SIDE = 34, LIFT_HANG = 2.3;
function liftCtrl(z: number): [number, number] {
  // die Bahn läuft rechts neben der Waldabfahrt; oben und unten treffen sich beide Pisten
  return [Math.max(pathX(z), path2X(z)) + LIFT_SIDE, z];
}
export const liftCtrlPts: [number, number][] = [];
for (let i = 0; i <= 28; i++) liftCtrlPts.push(liftCtrl(LIFT_BOTTOM_Z + (LIFT_TOP_Z - LIFT_BOTTOM_Z) * (i / 28)));
// Stationshäuser: 6.5 m hinter dem Umlenkrad (unten talseitig, oben bergseitig), Mitte des Hauses ~2 m weiter
// (Haus liegt vom Nachbarmast weg, wie in lift.ts)
for (const [i, j] of [[0, 1], [liftCtrlPts.length - 1, liftCtrlPts.length - 2]]) {
  const [x, z] = liftCtrlPts[i], [x2, z2] = liftCtrlPts[j];
  const l = Math.hypot(x2 - x, z2 - z), dx = (x2 - x) / l, dz = (z2 - z) / l;
  const hx = x - dx * 6.5, hz = z - dz * 6.5;
  stationPads.push({ x: hx, z: hz, y: rawHeight(hx, hz), r: 8 });
}
export const liftTowers: LiftTower[] = [];
{
  const pts = liftCtrlPts;
  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    liftTowers.push({ x, z, y: baseHeight(x, z), h: i === 0 || i === pts.length - 1 ? 7 : 10, corner: i > 0 && i < pts.length - 1 });
    if (i === pts.length - 1) break;
    const [x2, z2] = pts[i + 1];
    const len = Math.hypot(x2 - x, z2 - z);
    const n = Math.ceil(len / 140);
    for (let k = 1; k < n; k++) {
      let t = k / n;
      // Masten nicht auf eine Piste stellen
      for (let tries = 0; tries < 12; tries++) {
        const tx = x + (x2 - x) * t, tz = z + (z2 - z) * t;
        if (Math.abs(tx - pathX(tz)) > PISTE_HALF + 4 && Math.abs(tx - path2X(tz)) > PISTE_HALF + 4) break;
        t += 0.6 / n / 12 * (tries % 2 === 0 ? tries + 1 : -(tries + 1));
      }
      const tx = x + (x2 - x) * t, tz = z + (z2 - z) * t;
      liftTowers.push({ x: tx, z: tz, y: baseHeight(tx, tz), h: 10, corner: false });
    }
  }
  // Masten so hoch machen, dass das Seil überall mindestens 6 m über dem Boden hängt
  for (let it = 0; it < 30; it++) {
    let changed = false;
    for (let i = 0; i < liftTowers.length - 1; i++) {
      const a = liftTowers[i], b = liftTowers[i + 1];
      const ya = a.y + a.h, yb = b.y + b.h;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      let need = 0;
      const sa = i === 0, sb = i + 1 === liftTowers.length - 1;
      for (let d = 4; d < len - 4; d += 2) {
        const t = d / len;
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
        const clear = ya + (yb - ya) * t - LIFT_HANG - baseHeight(x, z);
        // an den Stationen darf das Seil tief hängen (Ein- und Ausstieg)
        const req = Math.min(6, sa ? 2 + d * 0.12 : 6, sb ? 2 + (len - d) * 0.12 : 6);
        need = Math.max(need, req - clear);
      }
      if (need > 0.05) {
        const ia = i === 0 ? 0 : 1, ib = i + 1 === liftTowers.length - 1 ? 0 : 1;
        if (ia + ib === 0) continue;
        if (ia) a.h += need / (ia + ib) + 0.3;
        if (ib) b.h += need / (ia + ib) + 0.3;
        changed = true;
      }
    }
    if (!changed) break;
  }
}
/** Seil-Punkte (Mastspitzen) von unten nach oben. */
export const liftCable = liftTowers.map((t) => new THREE.Vector3(t.x, t.y + t.h, t.z));
/** Abstand eines Punkts zur Seil-Linie am Boden (für Bäume). */
export function liftDist(x: number, z: number) {
  let best = Infinity;
  for (let i = 0; i < liftCable.length - 1; i++) {
    const a = liftCable[i], b = liftCable[i + 1];
    const abx = b.x - a.x, abz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)));
    best = Math.min(best, Math.hypot(x - a.x - abx * t, z - a.z - abz * t));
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
  for (let i = 0; i < 9000 && trees.length < 3600; i++) {
    const z = Z_MIN + R() * (Z_MAX - Z_MIN);
    const x = X_MIN + R() * (X_MAX - X_MIN);
    const d = pisteDist(x, z);
    const e = d - PISTE_HALF;
    if (e < 5) continue;
    if (liftDist(x, z) < 7) continue;
    if (inBuilding(x, z, 5)) continue;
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
  for (let i = 0; i < 6000 && rocks.length < 760; i++) {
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
