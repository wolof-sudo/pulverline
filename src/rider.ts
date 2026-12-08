// Fahrerfigur: Gelenke mit einfacher 2-Knochen-IK (Hüfte-Knie-Fuss, Schulter-Ellbogen-Hand).
// Ursprung = zwischen den Füssen, Blick nach +z. Ski- und Snowboard-Haltung.
import * as THREE from 'three';
import type { GrabKind } from './skier';
import { gradientMap } from './toon';
import { addFogUniforms } from './aerial';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Teile aus Blender (public/models/rider.glb). Fehlen sie, baut die Figur einfache Kapseln.
let PARTS: Map<string, THREE.Object3D> | null = null;
export async function loadRiderParts(url: string) {
  try {
    const gltf = await new GLTFLoader().loadAsync(url);
    const m = new Map<string, THREE.Object3D>();
    gltf.scene.children.forEach((c) => m.set(c.name, c));
    PARTS = m;
  } catch (e) { console.warn('Fahrer-Modell nicht geladen, nutze Kapseln', e); }
}

export interface RiderColors { jacket: number; pants: number; helmet: number; skis: number; accent?: number; jacket2?: number; pants2?: number; }
/** Zweite Jackenfarbe (oberer Block) und Hosenbesatz, falls der Anzug keine eigenen hat. */
const mixHex = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();
export const jacket2Of = (c: RiderColors) => c.jacket2 ?? mixHex(c.jacket, 0xf4efe6, 0.72);
export const pants2Of = (c: RiderColors) => c.pants2 ?? mixHex(c.pants, 0x000000, 0.35);
export const DEFAULT_COLORS: RiderColors = { jacket: 0x2546c9, pants: 0x1b2233, helmet: 0xf4f4f4, skis: 0xff6a2b, accent: 0xff7a1a };
export type HatKind = 'helmet' | 'beanie' | 'viking' | 'crown' | 'cat';
export type PackKind = 'none' | 'pack' | 'airbag' | 'jet';

const THIGH = 0.44, SHIN = 0.43, UPPER = 0.29, FORE = 0.27, SPINE = 0.36;
const ANKLE_Y = 0.17;

const v = () => new THREE.Vector3();
const _x = v(), _y = v(), _z = v(), _m = new THREE.Matrix4();

/** Knochen zwischen a und b ausrichten; `side` bestimmt die Drehung um die eigene Achse. */
function place(o: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, side: THREE.Vector3) {
  _y.subVectors(b, a).normalize();
  _x.copy(side).addScaledVector(_y, -side.dot(_y));
  if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0);
  _x.normalize();
  _z.crossVectors(_x, _y);
  _m.makeBasis(_x, _y, _z);
  o.quaternion.setFromRotationMatrix(_m);
  o.position.addVectors(a, b).multiplyScalar(0.5);
}

/** Zwei-Knochen-IK: Gelenkpunkt zwischen Start s und Ziel e, Knick Richtung pole. */
function solve(s: THREE.Vector3, e: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  const dir = v().subVectors(e, s);
  let d = dir.length();
  dir.divideScalar(d || 1);
  d = Math.min(l1 + l2 - 1e-3, Math.max(Math.abs(l1 - l2) + 1e-3, d));
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const perp = v().copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
  out.copy(s).addScaledVector(dir, a).addScaledVector(perp, h);
  // Ziel ggf. nachziehen, wenn es nicht erreichbar war
  const toE = v().subVectors(e, out).normalize().multiplyScalar(l2);
  e.copy(out).add(toE);
  return out;
}

export class RiderModel {
  root = new THREE.Group();
  private fig = new THREE.Group();   // ganze Figur, für Sturz-Purzeln
  private mats: THREE.MeshToonMaterial[] = [];
  private paint: Record<'jacket' | 'pants' | 'helmet' | 'ski' | 'goggle' | 'accent' | 'jacket2' | 'pants2', THREE.MeshToonMaterial>;
  private hats: Record<HatKind, THREE.Object3D> = {} as Record<HatKind, THREE.Object3D>;
  private packs: Record<PackKind, THREE.Object3D> = {} as Record<PackKind, THREE.Object3D>;
  private flames: THREE.Mesh[] = [];
  private skis = new THREE.Group();
  private board: THREE.Mesh;
  private isBoard = false;
  private parts: Record<string, THREE.Object3D> = {};
  private poles: THREE.Mesh[] = [];

  constructor(c: RiderColors = DEFAULT_COLORS, ghost = false) {
    const mat = (color: number, rough = 0.75, metal = 0) => {
      void rough; void metal;
      const m = new THREE.MeshToonMaterial({ color, gradientMap });
      // Randlicht: Silhouette hebt sich vom hellen Schnee ab
      m.onBeforeCompile = (sh) => {
        addFogUniforms(sh);
        sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
          outgoingLight += vec3(0.78, 0.88, 1.0) * pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0) * 0.32;
          #include <opaque_fragment>`);
      };
      if (ghost) { m.transparent = true; m.opacity = 0.3; m.depthWrite = false; }
      this.mats.push(m);
      return m;
    };
    const jacket = mat(c.jacket, 0.6), pants = mat(c.pants, 0.8), helmet = mat(c.helmet, 0.3, 0.1), ski = mat(c.skis, 0.35, 0.1);
    const goggle = mat(0xffa53a, 0.08, 0.9);
    const accent = mat(c.accent ?? 0xff7a1a);
    const dark = mat(0x15181f, 0.6), skin = mat(0xd9a37f, 0.7), metal = mat(0xc9ced8, 0.3, 0.8);
    const gold = mat(0xe0b52a), white = mat(0xf4f6fa), red = mat(0xd52b1e), pink = mat(0xf29ab0);
    const jacket2 = mat(jacket2Of(c)), pants2 = mat(pants2Of(c));
    this.paint = { jacket, pants, helmet, ski, goggle, accent, jacket2, pants2 };
    this.root.add(this.fig);

    // Ski mit aufgebogener Schaufel
    const skiGeo = new THREE.BoxGeometry(0.085, 0.025, 1.72, 1, 1, 16);
    const sp = skiGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sp.count; i++) {
      const z = sp.getZ(i);
      if (z > 0.62) { const t = (z - 0.62) / 0.24; sp.setY(i, sp.getY(i) + t * t * 0.12); sp.setX(i, sp.getX(i) * (1 - t * 0.25)); }
      if (z < -0.78) sp.setY(i, sp.getY(i) + ((-0.78 - z) / 0.08) * 0.02);
    }
    skiGeo.computeVertexNormals();
    for (const x of [-0.11, 0.11]) {
      const s = new THREE.Mesh(skiGeo, ski); s.position.set(x, 0.015, 0.06);
      this.skis.add(s);
    }
    this.fig.add(this.skis);
    // Snowboard: abgerundetes Brett
    const shape = new THREE.Shape();
    const L = 0.75, W = 0.145, r = 0.14;
    shape.moveTo(-W, -L + r); shape.lineTo(-W, L - r); shape.quadraticCurveTo(-W, L, 0, L); shape.quadraticCurveTo(W, L, W, L - r);
    shape.lineTo(W, -L + r); shape.quadraticCurveTo(W, -L, 0, -L); shape.quadraticCurveTo(-W, -L, -W, -L + r);
    const bg = new THREE.ExtrudeGeometry(shape, { depth: 0.022, bevelEnabled: false, curveSegments: 6 });
    bg.rotateX(Math.PI / 2); bg.translate(0, 0.03, 0);
    this.board = new THREE.Mesh(bg, ski);
    this.board.visible = false;
    this.fig.add(this.board);

    // Blender-Teil klonen und dessen Materialien (nach Name) auf unsere Farben umlegen
    const byName: Record<string, THREE.Material> = { jacket, pants, jacket2, pants2, accent, dark, sole: mat(0x2a2f3a), metal, helmet, goggle, skin };
    const fromParts = (base: string) => {
      const src = PARTS?.get(base);
      if (!src) return null;
      const o = src.clone(true);
      o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
      o.traverse((c) => {
        const me = c as THREE.Mesh;
        if (!me.isMesh) return;
        const swap = (x: THREE.Material) => byName[x.name] ?? jacket;
        me.material = Array.isArray(me.material) ? me.material.map(swap) : swap(me.material);
      });
      return o;
    };
    const cap = (r: number, len: number, m: THREE.Material, name: string, sx = 1, sz = 1) => {
      const bp = fromParts(name.replace(/[LR]$/, ''));
      if (bp) { this.parts[name] = bp; this.fig.add(bp); return bp; }
      const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, 10);
      g.scale(sx, 1, sz);
      const o = new THREE.Mesh(g, m);
      this.parts[name] = o; this.fig.add(o);
      return o;
    };
    for (const sd of ['L', 'R']) {
      cap(0.075, THIGH + 0.08, pants, 'thigh' + sd);
      cap(0.062, SHIN + 0.05, pants, 'shin' + sd);
      // Skischuh: Schale, Sohle, Schnalle
      const bootP = fromParts('boot');
      if (bootP) { this.parts['boot' + sd] = bootP; this.fig.add(bootP); }
      const boot = new THREE.Group();
      const shellB = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.24, 0.3).translate(0, 0.02, 0), dark);
      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.04, 0.33).translate(0, -0.1, 0), mat(0x2a2f3a));
      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.05).translate(0, 0.06, 0.06), accent);
      boot.add(shellB, sole, buckle);
      if (!bootP) { this.parts['boot' + sd] = boot; this.fig.add(boot); }
      cap(0.064, UPPER + 0.06, jacket, 'upper' + sd);
      cap(0.056, FORE + 0.04, jacket, 'fore' + sd);
      const gloveP = fromParts('glove');
      const glove = gloveP ?? new THREE.Group();
      const g1 = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), dark); g1.scale.set(1, 1.1, 1.3);
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.066, 0.06, 10), accent); cuff.position.y = 0.06;
      if (!gloveP) glove.add(g1, cuff);
      this.parts['hand' + sd] = glove; this.fig.add(glove);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1.15, 5).translate(0, -0.575, 0), metal);
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.01, 8), dark);
      basket.position.y = -1.05; pole.add(basket);
      this.poles.push(pole); this.fig.add(pole);
    }
    cap(0.11, 0.3, pants, 'hips', 1.45, 0.95);
    const torso = cap(0.155, SPINE + 0.12, jacket, 'torso', 1.3, 0.88);
    // Jacke: Brust-Streifen, breiter Saum, Reissverschluss
    const ring = (r: number, h: number, sx: number, sz: number, y: number, m: THREE.Material) => {
      const g = new THREE.CylinderGeometry(r, r, h, 18, 1, true); g.scale(sx, 1, sz);
      const o = new THREE.Mesh(g, m); o.position.y = y; o.userData.noOutline = true; (o.material as THREE.Material).side = THREE.DoubleSide; torso.add(o); return o;
    };
    if (!PARTS?.has('torso')) {
      ring(0.158, 0.055, 1.31, 0.9, 0.07, accent);
      ring(0.168, 0.07, 1.33, 0.93, -0.19, jacket);
      const zip = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.36, 0.012), dark); zip.position.set(0, -0.02, 0.137); torso.add(zip);
    }
    // Rucksäcke (hängen am Oberkörper, Rücken = -z)
    const packs = new THREE.Group(); torso.add(packs);
    this.packs.none = new THREE.Group();
    { const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.16, 4, 10).scale(1.25, 1, 0.65), mat(0x3b4a5e)); body.position.set(0, -0.02, -0.19);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.06), accent); flap.position.set(0, 0.1, -0.25);
      for (const sx of [-0.09, 0.09]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.3, 0.02), dark); st.position.set(sx, 0.0, 0.135); g.add(st); }
      g.add(body, flap); this.packs.pack = g; }
    { const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.2, 4, 10).scale(1.2, 1, 0.7), red); body.position.set(0, 0, -0.2);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 10), white); handle.position.set(-0.12, 0.05, 0.12); handle.rotation.y = Math.PI / 2;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.02), white); strip.position.set(0, 0.06, -0.285);
      for (const sx of [-0.09, 0.09]) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.3, 0.02), dark); st.position.set(sx, 0.0, 0.135); g.add(st); }
      g.add(body, handle, strip); this.packs.airbag = g; }
    { const g = new THREE.Group();
      for (const sx of [-0.08, 0.08]) {
        const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.24, 4, 10), metal); tank.position.set(sx, 0, -0.2);
        const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.06, 10), dark); noz.position.set(sx, -0.21, -0.2);
        const fl = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.22, 10).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffa23a, transparent: true, opacity: 0.85 }));
        fl.position.set(sx, -0.35, -0.2); fl.userData.noOutline = true; this.flames.push(fl);
        g.add(tank, noz, fl);
      }
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.04), accent); plate.position.set(0, 0, -0.14);
      g.add(plate); this.packs.jet = g; }
    for (const k of Object.keys(this.packs) as PackKind[]) { packs.add(this.packs[k]); this.packs[k].visible = k === 'none'; }
    const head = new THREE.Group();
    // Kopfbedeckungen
    const helmetG = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), helmet);
    shell.scale.set(1, 1.08, 1.14); shell.position.y = 0.005;
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.26).translate(0, 0.14, -0.01), accent);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 14, 1, false, -0.9, 1.8), helmet); brim.position.set(0, 0.04, 0.075);
    const helmetP = fromParts('helmet');
    if (helmetP) helmetG.add(helmetP); else helmetG.add(shell, ridge, brim);
    const beanie = new THREE.Group();
    const beanieP = fromParts('beanie');
    if (beanieP) beanie.add(beanieP);
    else { const top = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), helmet); top.scale.set(1, 1.15, 1.1);
      const cuffB = new THREE.Mesh(new THREE.CylinderGeometry(0.133, 0.135, 0.05, 16), accent); cuffB.position.y = 0.03;
      const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 1), accent); pom.position.y = 0.17;
      beanie.add(top, cuffB, pom); }
    const viking = new THREE.Group();
    { const sh = shell.clone(); sh.material = mat(0x8f98a6);
      viking.add(sh);
      for (const sx of [-1, 1]) {
        const path = new THREE.CatmullRomCurve3([new THREE.Vector3(sx * 0.11, 0.06, 0), new THREE.Vector3(sx * 0.2, 0.1, 0.02), new THREE.Vector3(sx * 0.24, 0.2, 0.04)]);
        const horn = new THREE.Mesh(new THREE.TubeGeometry(path, 8, 0.025, 6), mat(0xf1e6cc));
        const tipH = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.06, 6), mat(0xf1e6cc)); tipH.position.set(sx * 0.245, 0.23, 0.045);
        viking.add(horn, tipH);
      }
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.035, 16, 1, true), gold); band.position.y = 0.04; band.userData.noOutline = true; (band.material as THREE.Material).side = THREE.DoubleSide;
      viking.add(band); }
    const crown = new THREE.Group();
    { const hb = helmetG.clone(); crown.add(hb);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.085, 0.05, 10, 1, true), gold); base.position.y = 0.16; base.userData.noOutline = true; (base.material as THREE.Material).side = THREE.DoubleSide;
      crown.add(base);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; const sp = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.06, 5), gold); sp.position.set(Math.sin(a) * 0.085, 0.21, Math.cos(a) * 0.085); crown.add(sp);
        const gem = new THREE.Mesh(new THREE.IcosahedronGeometry(0.012, 0), red); gem.position.set(Math.sin(a) * 0.092, 0.16, Math.cos(a) * 0.092); crown.add(gem); } }
    const cat = new THREE.Group();
    { const hb = helmetG.clone(); cat.add(hb);
      for (const sx of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.09, 4), helmet); ear.position.set(sx * 0.075, 0.15, -0.01); ear.rotation.z = -sx * 0.35;
        const inner = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.05, 4), pink); inner.position.set(sx * 0.075, 0.145, 0.015); inner.rotation.z = -sx * 0.35; cat.add(ear, inner); } }
    this.hats = { helmet: helmetG, beanie, viking, crown, cat };
    for (const k of Object.keys(this.hats) as HatKind[]) this.hats[k].visible = k === 'helmet';
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), skin);
    face.position.set(0, -0.03, 0.05);
    const gog = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.065, 16, 1, true, -1.1, 2.2), goggle);
    gog.rotation.y = 0; gog.position.set(0, 0.0, 0.015);
    (gog.material as THREE.MeshToonMaterial).side = THREE.DoubleSide;
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.04, 16, 1, true), dark);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.08, 12), jacket2);
    collar.position.y = -0.14;
    const faceP = fromParts('face'), gogP = fromParts('goggles');
    if (faceP && gogP) head.add(helmetG, beanie, viking, crown, cat, faceP, gogP, collar);
    else head.add(helmetG, beanie, viking, crown, cat, face, gog, strap, collar);
    this.parts.head = head; this.fig.add(head);

    this.fig.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !ghost; } });
    this.pose(0, 0, 0, 0, 0, 0);
  }

  setColors(c: RiderColors) {
    this.paint.jacket.color.setHex(c.jacket); this.paint.pants.color.setHex(c.pants);
    this.paint.helmet.color.setHex(c.helmet); this.paint.ski.color.setHex(c.skis);
    this.paint.accent.color.setHex(c.accent ?? 0xff7a1a);
    this.paint.jacket2.color.setHex(jacket2Of(c)); this.paint.pants2.color.setHex(pants2Of(c));
  }
  /** Kopfposition im Modell (für Kamera-Ausschnitte). */
  headPos(out: THREE.Vector3) { return out.copy(this.parts.head.position); }
  /** Ski-/Board-Farbe und Skilänge aus dem Material im Verleih. */
  setSkiLook(color: number | null, len = 1) {
    if (color !== null) this.paint.ski.color.setHex(color);
    this.skis.scale.set(1, 1, len);
  }
  setHat(k: HatKind) { for (const h of Object.keys(this.hats) as HatKind[]) this.hats[h].visible = h === k; }
  setPack(k: PackKind) { for (const h of Object.keys(this.packs) as PackKind[]) this.packs[h].visible = h === k; }
  /** Jetpack-Flammen flackern lassen (rein optisch). */
  flicker(t: number, on = 1) {
    this.flames.forEach((f, i) => { const s = (0.7 + 0.3 * Math.sin(t * 40 + i * 2)) * on; f.scale.set(1, Math.max(0.01, s), 1); });
  }
  /** Ohne Ski und Stöcke (Leute auf der Terrasse). */
  hideGear() { this.skis.visible = false; this.board.visible = false; this.poles.forEach((p) => (p.visible = false)); }
  setGoggle(color: number) { this.paint.goggle.color.setHex(color); }
  setBoard(on: boolean) {
    this.isBoard = on;
    this.board.visible = on; this.skis.visible = !on;
    this.poles.forEach((p) => (p.visible = !on));
  }

  // Arbeitsvektoren
  private P = { pelvis: v(), neck: v(), head: v(), hipL: v(), hipR: v(), ankL: v(), ankR: v(), kneeL: v(), kneeR: v(),
    shL: v(), shR: v(), elL: v(), elR: v(), hdL: v(), hdR: v() };

  /** crouch 0..1, grab 0..1, squash (Landung) 0..1, crashT > 0 = Sturz */
  pose(crouch: number, grab: number, squash: number, crashT: number, t: number, steer: number, kind: GrabKind = 'safety', press = 0) {
    const P = this.P;
    const c = Math.min(1, crouch + squash * 0.6 + grab * 0.5);
    const board = this.isBoard;
    // Körper-Rahmen: beim Board steht man seitlich (Blick nach -x)
    const yaw = board ? -Math.PI / 2 + 0.25 : 0;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const B = (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x * cy + z * sy, y, -x * sy + z * cy);
    const fwd = B(0, 0, 1, v()), right = B(1, 0, 0, v()); // "right" = +x im Körper-Rahmen

    // Füsse
    if (board) { P.ankL.set(0, ANKLE_Y - 0.02, 0.24); P.ankR.set(0, ANKLE_Y - 0.02, -0.24); }
    else { P.ankL.set(-0.11, ANKLE_Y, 0); P.ankR.set(0.11, ANKLE_Y, 0); }

    // Becken und Oberkörper
    const pelvisY = (board ? 0.9 : 0.93) - c * 0.36;
    B(-steer * 0.06, pelvisY - Math.abs(press) * 0.05, -0.06 - c * 0.13 + press * 0.16, P.pelvis);
    const pitch = (board ? 0.25 : 0.22) + c * (board ? 0.45 : 0.7) - grab * 0.1;
    const spineDir = B(-steer * 0.08, Math.cos(pitch), Math.sin(pitch), v()).normalize();
    P.neck.copy(P.pelvis).addScaledVector(spineDir, SPINE);
    P.head.copy(P.neck).addScaledVector(spineDir, 0.1).add(B(0, 0.1, 0.03, v()));
    B(-0.1, 0, 0, P.hipL).add(P.pelvis).y -= 0.05;
    B(0.1, 0, 0, P.hipR).add(P.pelvis).y -= 0.05;
    if (board) { P.hipL.copy(P.pelvis).add(v().set(0, -0.05, 0.1)); P.hipR.copy(P.pelvis).add(v().set(0, -0.05, -0.1)); }

    // Beine
    const kneePole = v().copy(fwd).multiplyScalar(1).add(v().set(0, 0.2, 0));
    if (board) kneePole.copy(fwd);
    const ankL = P.ankL.clone(), ankR = P.ankR.clone();
    solve(P.hipL, ankL, THIGH, SHIN, kneePole, P.kneeL);
    solve(P.hipR, ankR, THIGH, SHIN, kneePole, P.kneeR);
    place(this.parts.thighL, P.hipL, P.kneeL, right);
    place(this.parts.thighR, P.hipR, P.kneeR, right);
    place(this.parts.shinL, P.kneeL, ankL, right);
    place(this.parts.shinR, P.kneeR, ankR, right);
    const bootYaw = board ? yaw + 0.25 : 0;
    for (const [sd, a] of [['L', P.ankL], ['R', P.ankR]] as [string, THREE.Vector3][]) {
      const b = this.parts['boot' + sd];
      b.position.set(a.x, 0.1, a.z + (board ? 0 : 0.03));
      b.rotation.set(0, bootYaw, 0);
    }

    // Hüfte, Oberkörper, Kopf
    const hipMid = v().addVectors(P.hipL, P.hipR).multiplyScalar(0.5);
    place(this.parts.hips, v().copy(hipMid).addScaledVector(right, -0.13), v().copy(hipMid).addScaledVector(right, 0.13), fwd.clone().negate());
    place(this.parts.torso, P.pelvis, P.neck, right);
    const hd = this.parts.head;
    hd.position.copy(P.head);
    hd.rotation.set(0, yaw + (board ? 0.9 : 0), 0);
    hd.rotateX(Math.max(-0.2, pitch * 0.35 - 0.25));

    // Arme
    const shDrop = v().copy(spineDir).multiplyScalar(-0.06);
    P.shL.copy(P.neck).add(shDrop).addScaledVector(right, -0.2);
    P.shR.copy(P.neck).add(shDrop).addScaledVector(right, 0.2);
    const sw = Math.sin(t * 2) * 0.02;
    if (board) {
      // Arme locker zur Seite, vorne Arm leicht Richtung Fahrtrichtung
      P.hdL.copy(P.pelvis).add(v().set(0.05, 0.12 - c * 0.05, 0.42));
      P.hdR.copy(P.pelvis).add(v().set(-0.05, 0.08, -0.4));
    } else {
      // normal: Hände vorne seitlich; Hocke: Fäuste vor dem Gesicht
      const nL = B(-0.3, 0.02 + sw, 0.32, v()).add(P.pelvis);
      const nR = B(0.3, 0.02 - sw, 0.32, v()).add(P.pelvis);
      const tL = v().copy(P.neck).addScaledVector(fwd, 0.32).addScaledVector(right, -0.1).add(v().set(0, -0.12, 0));
      const tR = v().copy(P.neck).addScaledVector(fwd, 0.32).addScaledVector(right, 0.1).add(v().set(0, -0.12, 0));
      const k = Math.max(0, crouch - 0.2) / 0.8;
      P.hdL.lerpVectors(nL, tL, k);
      P.hdR.lerpVectors(nR, tR, k);
    }
    if (grab > 0) {
      // Grab: Hände an Ski/Board, je nach Trick an einer anderen Stelle (Körper-Rahmen: x rechts, z vorne)
      const k = Math.min(1, grab);
      const R: Record<GrabKind, [number, number, number] | null> = {
        safety: [0.2, 0.08, 0.12], mute: null, japan: [-0.06, 0.12, -0.08], nose: [0.12, 0.12, 0.62], tail: [0.17, 0.14, -0.46], truck: [0.2, 0.08, 0.1],
      };
      const L: Record<GrabKind, [number, number, number] | null> = {
        safety: null, mute: [0.14, 0.1, 0.3], japan: null, nose: null, tail: null, truck: [-0.2, 0.08, 0.1],
      };
      const r = R[kind], l = L[kind];
      if (r) P.hdR.lerp(board ? v().set(0.17, 0.08, r[2] * 0.6 + 0.02) : B(r[0], r[1], r[2], v()), k);
      if (l) P.hdL.lerp(board ? v().set(-0.05, 0.08, l[2] * 0.6) : B(l[0], l[1], l[2], v()), k);
    }
    const elbowPole = v().copy(fwd).multiplyScalar(-0.6).add(v().set(0, -1, 0));
    const hL = P.hdL.clone(), hR = P.hdR.clone();
    solve(P.shL, hL, UPPER, FORE, v().copy(elbowPole).addScaledVector(right, -0.6), P.elL);
    solve(P.shR, hR, UPPER, FORE, v().copy(elbowPole).addScaledVector(right, 0.6), P.elR);
    place(this.parts.upperL, P.shL, P.elL, fwd);
    place(this.parts.upperR, P.shR, P.elR, fwd);
    place(this.parts.foreL, P.elL, hL, fwd);
    place(this.parts.foreR, P.elR, hR, fwd);
    this.parts.handL.position.copy(hL);
    this.parts.handR.position.copy(hR);
    // Stöcke: von der Hand schräg nach hinten unten, in der Hocke unter die Arme
    if (!board) {
      const k = Math.min(1, crouch);
      [[this.poles[0], hL, -1], [this.poles[1], hR, 1]].forEach(([pl, h, s]) => {
        const p = pl as THREE.Mesh, hp = h as THREE.Vector3, sd = s as number;
        p.position.copy(hp);
        const dir = v().set(sd * 0.12, -0.75 + k * 0.55, -0.6 - k * 0.4).normalize().negate();
        p.quaternion.setFromUnitVectors(v().set(0, 1, 0), dir);
      });
    }

    // Sturz: kurzes Purzeln
    if (crashT > 0) {
      this.fig.rotation.set(Math.sin(t * 9) * 0.4 + 0.5, 0, Math.sin(t * 14) * 0.7);
      this.fig.position.y = -0.2;
    } else { this.fig.rotation.set(0, 0, 0); this.fig.position.y = 0; }
  }

  dispose() { this.mats.forEach((m) => m.dispose()); }
}
