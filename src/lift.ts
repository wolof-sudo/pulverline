// Sesselbahn: Masten, Seil, umlaufende Sessel, Tal- und Bergstation, und das Hochfahren.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIFT_HANG, baseHeight, lifts, type LiftDef } from './world';
import type { Skier, Input } from './skier';

const OFF = 2.2;          // Abstand Seil Berg-/Talfahrt von der Mitte
const SPACING = 26;       // Abstand der Sessel
const IDLE_SPEED = 5;     // m/s, wenn niemand fährt
const RIDE_SPEED = 22;    // m/s beim Hochfahren
const FAST = 3;           // Boost halten: schneller

function colored(g: THREE.BufferGeometry, hex: number) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex), n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Eine Seil-Linie (Berg- oder Talfahrt), mit Bogenlänge. */
class Line {
  pts: THREE.Vector3[] = [];
  cum: number[] = [];
  len = 0;
  constructor(liftCable: THREE.Vector3[], reverse: boolean) {
    const n = liftCable.length;
    const base = reverse ? [...liftCable].reverse() : liftCable;
    for (let i = 0; i < n; i++) {
      // rechts neben der Fahrtrichtung: Berg- und Talfahrt liegen so auf verschiedenen Seiten
      const a = base[Math.max(0, i - 1)], b = base[Math.min(n - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
      const p = base[i].clone();
      p.x += (-dz / l) * OFF;
      p.z += (dx / l) * OFF;
      p.y -= LIFT_HANG;
      this.pts.push(p);
    }
    this.cum.push(0);
    for (let i = 1; i < n; i++) this.cum.push(this.cum[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
    this.len = this.cum[n - 1];
  }
  at(s: number, out: THREE.Vector3, dir?: THREE.Vector3) {
    s = Math.min(Math.max(s, 0), this.len);
    let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < s) i++;
    const a = this.pts[i - 1], b = this.pts[i];
    const t = (s - this.cum[i - 1]) / Math.max(1e-6, this.cum[i] - this.cum[i - 1]);
    out.lerpVectors(a, b, t);
    if (dir) dir.subVectors(b, a).normalize();
    return out;
  }
}

export class Lift {
  group = new THREE.Group();
  riding = false;
  private up: Line;
  private down: Line;
  private chairs: THREE.InstancedMesh;
  nChairs: number;
  /** Fahrtrichtung beim Einstieg (waagrecht) */
  boardDir = new THREE.Vector3();
  /** Standorte der Stationshäuser (Vorderseite schaut zum Umlenkrad) */
  stationSpots: { x: number; y: number; z: number; yaw: number }[] = [];
  private u0 = 0;
  private speed = IDLE_SPEED;
  private s = 0;           // Position des eigenen Sessels auf der Bergfahrt
  private dir = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  /** Einstiegspunkt an der Talstation */
  board = new THREE.Vector3();
  onArrive: (() => void) | null = null;

  constructor(public def: LiftDef = lifts[0]) {
    const liftTowers = def.towers, liftCable = def.cable;
    this.up = new Line(liftCable, false);
    this.down = new Line(liftCable, true);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    // Masten
    const parts: THREE.BufferGeometry[] = [];
    const steel = 0x5b6478, dark = 0x2c3240, red = 0xd52b1e, roof = 0x3c4458;
    liftTowers.forEach((t, i) => {
      const station = i === 0 || i === liftTowers.length - 1;
      const a = liftCable[Math.max(0, i - 1)], b = liftCable[Math.min(liftCable.length - 1, i + 1)];
      const yaw = Math.atan2(b.x - a.x, b.z - a.z);
      const put = (g: THREE.BufferGeometry, hex: number) => {
        g = colored(g, hex);
        g.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(t.x, t.y, t.z));
        parts.push(g);
      };
      if (!station) {
        const r = t.corner ? 0.42 : 0.34;
        put(new THREE.CylinderGeometry(r * 0.8, r, t.h + 0.6, 7).translate(0, (t.h + 0.6) / 2 - 0.6, 0), steel);
        put(new THREE.BoxGeometry(OFF * 2 + 1.2, 0.35, 0.5).translate(0, t.h, 0), dark);
        for (const sd of [-1, 1]) put(new THREE.CylinderGeometry(0.28, 0.28, 1.6, 8).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(sd * OFF, t.h - 0.25, 0), steel);
        put(new THREE.BoxGeometry(1.6, 0.25, 1.6).translate(0, 0.1, 0), dark);
      } else {
        // Station: Haus, Dach, grosses Umlenkrad
        const top = i !== 0;
        const back = top ? 1 : -1; // Haus liegt hinter dem Rad (oben bergseitig, unten talseitig)
        // Haus auf den Boden setzen (Gelände ist dort nicht flach)
        const hx = t.x + Math.sin(yaw) * back * 6.5, hz = t.z + Math.cos(yaw) * back * 6.5;
        // Das Haus selbst kommt aus Blender (buildings.ts, Objekt 'station'); hier nur der Platz dafür
        const gy = Math.max(baseHeight(hx, hz), baseHeight(hx + 4, hz), baseHeight(hx - 4, hz), baseHeight(hx, hz + 4), baseHeight(hx, hz - 4));
        this.stationSpots.push({ x: hx, y: gy, z: hz, yaw: yaw + (top ? Math.PI : 0) });
        put(new THREE.BoxGeometry(OFF * 2 + 1.8, 0.5, 3).translate(0, t.h + 0.3, 0), roof);
        put(new THREE.CylinderGeometry(OFF + 0.3, OFF + 0.3, 0.3, 20).translate(0, t.h - 0.1, 0), dark);
        put(new THREE.CylinderGeometry(0.5, 0.6, t.h, 8).translate(0, t.h / 2, back * 1.6), steel);
        // Einstiegsplattform
        put(new THREE.BoxGeometry(OFF * 2 + 3, 0.3, 4).translate(0, 0.15, back * -1.5), 0xe9eef6);
      }
    });
    const towers = new THREE.Mesh(mergeGeometries(parts), mat);
    towers.castShadow = true; towers.receiveShadow = true;
    this.group.add(towers);

    // Seile
    const cmat = new THREE.MeshBasicMaterial({ color: 0x1d2230 });
    const cparts: THREE.BufferGeometry[] = [];
    for (const line of [this.up, this.down]) {
      for (let i = 1; i < line.pts.length; i++) {
        const a = line.pts[i - 1].clone().setY(line.pts[i - 1].y + LIFT_HANG), b = line.pts[i].clone().setY(line.pts[i].y + LIFT_HANG);
        const l = a.distanceTo(b);
        const g = new THREE.CylinderGeometry(0.045, 0.045, l, 4, 1, true).rotateX(Math.PI / 2);
        g.lookAt(this.tmp.subVectors(b, a));
        g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
        g.deleteAttribute('uv'); g.deleteAttribute('normal');
        cparts.push(g.index ? g.toNonIndexed() : g);
      }
    }
    const cable = new THREE.Mesh(mergeGeometries(cparts), cmat);
    cable.userData.noOutline = true;
    this.group.add(cable);

    // Sessel (Ursprung = Sitzfläche, Bügel geht nach oben zum Seil)
    const cg = mergeGeometries([
      colored(new THREE.CylinderGeometry(0.04, 0.04, LIFT_HANG, 5).translate(0, LIFT_HANG / 2 + 0.55, -0.35), dark),
      colored(new THREE.BoxGeometry(1.7, 0.08, 0.06).translate(0, 0.55, -0.35), dark),
      colored(new THREE.BoxGeometry(1.7, 0.12, 0.6).translate(0, 0, 0), red),
      colored(new THREE.BoxGeometry(1.7, 0.6, 0.1).translate(0, 0.32, -0.32), red),
      colored(new THREE.BoxGeometry(1.7, 0.05, 0.05).translate(0, 0.45, 0.45), dark),
    ]);
    this.nChairs = Math.floor((this.up.len + this.down.len) / SPACING);
    this.chairs = new THREE.InstancedMesh(cg, mat, this.nChairs);
    this.chairs.castShadow = true;
    // feste Hülle um die ganze Bahn: so fällt sie weg, wenn sie nicht im Bild ist
    const box = new THREE.Box3().setFromPoints(liftCable);
    this.chairs.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    this.chairs.boundingSphere.radius += 8;
    this.group.add(this.chairs);

    const b0 = this.def.cable[0], b1 = this.def.cable[1];
    const d = this.tmp.set(b1.x - b0.x, 0, b1.z - b0.z).normalize();
    this.board.set(b0.x - d.x * 3, 0, b0.z - d.z * 3);
    this.boardDir.copy(d);
    this.board.y = baseHeight(this.board.x, this.board.z);
    this.updateChairs();
  }

  private loopAt(u: number, out: THREE.Vector3, dir: THREE.Vector3) {
    const L = this.up.len + this.down.len;
    u = ((u % L) + L) % L;
    if (u < this.up.len) return this.up.at(u, out, dir);
    return this.down.at(u - this.up.len, out, dir);
  }

  private updateChairs() {
    for (let i = 0; i < this.nChairs; i++) {
      this.loopAt(this.u0 + i * SPACING, this.tmp, this.dir);
      const yaw = Math.atan2(this.dir.x, this.dir.z);
      this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      this.m.compose(this.tmp, this.q, this.tmpScale);
      this.chairs.setMatrixAt(i, this.m);
    }
    this.chairs.instanceMatrix.needsUpdate = true;
  }
  private tmpScale = new THREE.Vector3(1, 1, 1);

  /** Sitzplatz von Sessel i (für Mitfahrer). Gibt den Yaw zurück, oder null auf der Talfahrt / beim eigenen Sessel. */
  seat(i: number, out: THREE.Vector3): number | null {
    if (this.riding && i === 0) return null;
    const L = this.up.len + this.down.len;
    const u = (((this.u0 + i * SPACING) % L) + L) % L;
    if (u < 6 || u > this.up.len - 6) return null;
    this.up.at(u, out, this.dir);
    out.y -= 0.35;
    return Math.atan2(this.dir.x, this.dir.z);
  }

  /** Nah genug an der Talstation zum Einsteigen? */
  canBoard(skier: Skier) {
    return !this.riding && skier.onGround && Math.hypot(skier.pos.x - this.board.x, skier.pos.z - this.board.z) < 14;
  }
  /** Fahrt überspringen: direkt oben aussteigen. */
  skip(skier: Skier) {
    if (!this.riding) return;
    this.s = this.up.len;
    this.u0 = this.s;
    this.arrive(skier);
  }

  start(skier: Skier) {
    this.riding = true;
    // Sessel so verschieben, dass einer genau an der Station wartet
    this.u0 -= ((this.u0 % SPACING) + SPACING) % SPACING;
    this.s = 0;
    this.speed = 2;
    skier.external = true;
    skier.vel.set(0, 0, 0);
    skier.speed = 0;
    skier.boosting = false;
    skier.crashT = 0;
  }

  /** Abbrechen (Respawn, Menü). */
  cancel(skier: Skier) {
    if (!this.riding) return;
    this.riding = false;
    skier.external = false;
  }

  get progress() { return this.s / this.up.len; }
  get remaining() { return Math.max(0, (this.up.len - this.s) / Math.max(1, this.speed)); }

  update(dt: number, skier: Skier | null, inp: Input | null) {
    if (this.riding && skier) {
      const want = RIDE_SPEED * (inp?.shift ? FAST : 1);
      this.speed += (want - this.speed) * Math.min(1, dt * 0.8);
      this.s += this.speed * dt;
      // eigener Sessel: Index 0 auf der Bergfahrt
      this.u0 = this.s;
      this.up.at(this.s, skier.pos, this.dir);
      skier.pos.y -= 0.35; // sitzen statt stehen
      skier.heading = Math.atan2(this.dir.x, this.dir.z);
      skier.vel.copy(this.dir).multiplyScalar(this.speed);
      skier.onGround = true;
      skier.normal.set(0, 1, 0);
      if (this.s >= this.up.len - 1) this.arrive(skier);
    } else {
      this.speed += (IDLE_SPEED - this.speed) * Math.min(1, dt * 0.5);
      this.u0 += this.speed * dt;
    }
    this.updateChairs();
  }

  private arrive(skier: Skier) {
    this.riding = false;
    skier.external = false;
    const e = this.def.exit;
    skier.reset(e.x, e.z, e.yaw, 5);
    this.onArrive?.();
  }
}

function boardTex(lines: string[], bg: string, w = 512, h = 160) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold ${lines.length > 1 ? 46 : 64}px Archivo, sans-serif`;
  lines.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * 58));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Wegweiser: an der Abzweigung oben und an der Talstation. */
export function makeSigns(fork: { x: number; z: number; yaw: number }, station: { x: number; z: number; yaw: number }) {
  const g = new THREE.Group();
  const post = new THREE.MeshToonMaterial({ color: 0x3a3f4c });
  const mk = (p: { x: number; z: number; yaw: number }, boards: { text: string[]; bg: string; dx: number; y: number }[]) => {
    const s = new THREE.Group();
    s.position.set(p.x, baseHeight(p.x, p.z), p.z);
    s.rotation.y = p.yaw;
    for (const sd of [-1.5, 1.5]) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 4.2, 6).translate(sd, 2.1, 0), post);
      m.castShadow = true; s.add(m);
    }
    for (const b of boards) {
      const mat = new THREE.MeshBasicMaterial({ map: boardTex(b.text, b.bg) });
      const m = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.1, 0.12), [post, post, post, post, mat, post]);
      m.position.set(b.dx, b.y, 0.05);
      m.userData.noOutline = true;
      s.add(m);
    }
    g.add(s);
  };
  mk(fork, [
    { text: ['◀  Waldabfahrt'], bg: '#1f7a46', dx: 0, y: 3.5 },
    { text: ['Pulverline  ▶'], bg: '#d52b1e', dx: 0, y: 2.2 },
  ]);
  mk(station, [{ text: ['Sesselbahn', 'zum Start ▲'], bg: '#2f6fe4', dx: 0, y: 3.2 }]);
  return g;
}
