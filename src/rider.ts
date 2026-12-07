// Fahrerfigur: Gelenke mit einfacher 2-Knochen-IK (Hüfte-Knie-Fuss, Schulter-Ellbogen-Hand).
// Ursprung = zwischen den Füssen, Blick nach +z. Ski- und Snowboard-Haltung.
import * as THREE from 'three';
import { gradientMap } from './toon';

export interface RiderColors { jacket: number; pants: number; helmet: number; skis: number; }
export const DEFAULT_COLORS: RiderColors = { jacket: 0x2546c9, pants: 0x1b2233, helmet: 0xf4f4f4, skis: 0xff6a2b };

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
  private paint: Record<'jacket' | 'pants' | 'helmet' | 'ski' | 'goggle', THREE.MeshToonMaterial>;
  private skis = new THREE.Group();
  private board: THREE.Mesh;
  private isBoard = false;
  private parts: Record<string, THREE.Object3D> = {};
  private poles: THREE.Mesh[] = [];

  constructor(c: RiderColors = DEFAULT_COLORS, ghost = false) {
    const mat = (color: number, rough = 0.75, metal = 0) => {
      void rough; void metal;
      const m = new THREE.MeshToonMaterial({ color, gradientMap });
      if (ghost) { m.transparent = true; m.opacity = 0.3; m.depthWrite = false; }
      this.mats.push(m);
      return m;
    };
    const jacket = mat(c.jacket, 0.6), pants = mat(c.pants, 0.8), helmet = mat(c.helmet, 0.3, 0.1), ski = mat(c.skis, 0.35, 0.1);
    const goggle = mat(0xffa53a, 0.08, 0.9);
    const dark = mat(0x15181f, 0.6), skin = mat(0xd9a37f, 0.7), metal = mat(0xc9ced8, 0.3, 0.8);
    this.paint = { jacket, pants, helmet, ski, goggle };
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

    const cap = (r: number, len: number, m: THREE.Material, name: string, sx = 1, sz = 1) => {
      const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - 2 * r), 4, 10);
      g.scale(sx, 1, sz);
      const o = new THREE.Mesh(g, m);
      this.parts[name] = o; this.fig.add(o);
      return o;
    };
    for (const sd of ['L', 'R']) {
      cap(0.075, THIGH + 0.08, pants, 'thigh' + sd);
      cap(0.062, SHIN + 0.05, pants, 'shin' + sd);
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.2, 0.3), dark);
      this.parts['boot' + sd] = boot; this.fig.add(boot);
      cap(0.058, UPPER + 0.06, jacket, 'upper' + sd);
      cap(0.05, FORE + 0.04, jacket, 'fore' + sd);
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), dark);
      glove.scale.set(1, 1.1, 1.3);
      this.parts['hand' + sd] = glove; this.fig.add(glove);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1.15, 5).translate(0, -0.575, 0), metal);
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.01, 8), dark);
      basket.position.y = -1.05; pole.add(basket);
      this.poles.push(pole); this.fig.add(pole);
    }
    cap(0.11, 0.3, pants, 'hips', 1.45, 0.95);
    cap(0.15, SPINE + 0.12, jacket, 'torso', 1.25, 0.85);
    const head = new THREE.Group();
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), helmet);
    shell.scale.set(1, 1.05, 1.12); shell.position.y = 0.02;
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.095, 12, 10), skin);
    face.position.set(0, -0.03, 0.05);
    const gog = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.065, 16, 1, true, -1.1, 2.2), goggle);
    gog.rotation.y = 0; gog.position.set(0, 0.0, 0.015);
    (gog.material as THREE.MeshToonMaterial).side = THREE.DoubleSide;
    const strap = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.04, 16, 1, true), dark);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.08, 12), jacket);
    collar.position.y = -0.14;
    head.add(shell, face, gog, strap, collar);
    this.parts.head = head; this.fig.add(head);

    this.fig.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !ghost; } });
    this.pose(0, 0, 0, 0, 0, 0);
  }

  setColors(c: RiderColors) {
    this.paint.jacket.color.setHex(c.jacket); this.paint.pants.color.setHex(c.pants);
    this.paint.helmet.color.setHex(c.helmet); this.paint.ski.color.setHex(c.skis);
  }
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
  pose(crouch: number, grab: number, squash: number, crashT: number, t: number, steer: number) {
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
    B(-steer * 0.06, pelvisY, -0.06 - c * 0.13, P.pelvis);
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
      // rechte Hand greift die Ski-/Board-Kante neben dem Fuss
      const g = board ? v().set(0.17, 0.08, 0.02) : v().set(0.2, 0.08, 0.12);
      P.hdR.lerp(g, Math.min(1, grab));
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
