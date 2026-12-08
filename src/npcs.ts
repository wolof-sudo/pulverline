// Leben auf dem Berg: Skifahrer auf beiden Pisten, Leute im Sessellift, an den Stationen und auf der Terrasse.
// Rein optisch: keine Kollision mit dem Spieler. Nur Figuren in der Nähe der Kamera werden bewegt und gezeichnet.
import * as THREE from 'three';
import { RiderModel, type RiderColors, type HatKind } from './rider';
import { pathX, path2X, groundHeight, groundNormal, PISTE_HALF, buildings, rng, START_Z, FINISH_Z } from './world';
import type { Lift } from './lift';

const R = rng(31);
const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
const JACKETS = [0xd52b1e, 0x2546c9, 0xf2c230, 0x1f8a5b, 0xff7a1a, 0x7b3fc4, 0xe8edf3, 0x10233f, 0x23a6c9, 0xe0457b];
const PANTS = [0x1b2233, 0x2b2f3a, 0x3b4a6b, 0xe8edf3, 0x4a3426, 0x10233f];
const HATS: HatKind[] = ['helmet', 'helmet', 'helmet', 'beanie', 'beanie'];
function randomRider() {
  const c: RiderColors = { jacket: pick(JACKETS), pants: pick(PANTS), helmet: pick([0xf4f4f4, 0x1b2233, 0xd52b1e, 0x2546c9, 0xf2c230]), skis: pick([0xff6a2b, 0x2546c9, 0xf4f4f4, 0x1f8a5b, 0xd52b1e]), accent: pick(JACKETS) };
  const m = new RiderModel(c);
  m.setHat(pick(HATS));
  m.setPack('none');
  m.root.visible = false;
  m.root.traverse((o) => { o.castShadow = false; });
  return m;
}

interface NpcSkier { m: RiderModel; p2: boolean; z: number; v: number; A: number; base: number; phi: number; w: number; heading: number; steer: number; t: number }
interface Stander { m: RiderModel; pos: THREE.Vector3; yaw: number; ph: number }

const UP = new THREE.Vector3(0, 1, 0), ZX = new THREE.Vector3(0, 0, 1);
const qa = new THREE.Quaternion(), qy = new THREE.Quaternion(), qr = new THREE.Quaternion(), tmp = new THREE.Vector3();

export class Npcs {
  group = new THREE.Group();
  private skiers: NpcSkier[] = [];
  private riders: RiderModel[] = [];
  private standers: Stander[] = [];
  private seatPos = new THREE.Vector3();
  private cand: { i: number; d: number }[] = [];
  private passenger: boolean[] = [];

  constructor(private lift: Lift, count = { skiers: 7, riders: 8 }) {
    for (let i = 0; i < count.skiers; i++) {
      const p2 = i % 2 === 1;
      const A = 4 + R() * 6, base = (R() - 0.5) * 2 * Math.max(0, PISTE_HALF - 5 - A);
      const s: NpcSkier = { m: randomRider(), p2, z: START_Z + 25 + R() * (i < 4 ? 220 : FINISH_Z - 80), v: 10 + R() * 6, A, base, phi: R() * 6.28, w: (2 * Math.PI) / (2.6 + R() * 2.2), heading: 0, steer: 0, t: R() * 10 };
      this.skiers.push(s); this.group.add(s.m.root);
    }
    for (let i = 0; i < count.riders; i++) { const m = randomRider(); this.riders.push(m); this.group.add(m.root); }
    for (let i = 0; i < lift.nChairs; i++) this.passenger.push(R() < 0.55);
    // Terrasse des Bergrestaurants: ohne Ski, schauen zur Piste
    const rest = buildings.find((b) => b.kind === 'restaurant');
    if (rest) {
      const c = Math.cos(rest.yaw), sn = Math.sin(rest.yaw);
      for (const [lx, lz, ly] of [[-2.2, 7.0, 0], [2.3, 9.4, 0.9], [5.4, 7.2, -0.4]]) {
        const m = randomRider(); m.hideGear();
        this.standers.push({ m, pos: new THREE.Vector3(rest.x + lx * c + lz * sn, rest.y + 1.5, rest.z - lx * sn + lz * c), yaw: rest.yaw + ly, ph: R() * 6 });
        this.group.add(m.root);
      }
    }
    // Schlange an der Talstation, Blick zum Lift
    const b = lift.board, d = lift.boardDir;
    for (let k = 0; k < 3; k++) {
      const m = randomRider();
      // seitlich neben dem Einstieg (dahinter steht das Stationshaus)
      const side = 5.5 + (k % 2) * 0.7, back = -1 + k * 2.2;
      const x = b.x - d.x * back + d.z * side, z = b.z - d.z * back - d.x * side;
      this.standers.push({ m, pos: new THREE.Vector3(x, groundHeight(x, z), z), yaw: Math.atan2(d.x, d.z), ph: R() * 6 });
      this.group.add(m.root);
    }
    // zwei beim Ausstieg oben, die sich unterhalten
    for (const sd of [-1, 1]) {
      const m = randomRider();
      const z = -30 + sd * 0.9, x = pathX(-30) + 14;
      this.standers.push({ m, pos: new THREE.Vector3(x, groundHeight(x, z), z), yaw: sd < 0 ? 0 : Math.PI, ph: R() * 6 });
      this.group.add(m.root);
    }
  }

  /** Sichtbare Skifahrer in der Nähe von p (für Rempler und knapp vorbei). */
  nearby(p: THREE.Vector3, r: number, out: { m: RiderModel; pos: THREE.Vector3; d: number; id: number }[]) {
    out.length = 0;
    this.skiers.forEach((s, id) => {
      if (!s.m.root.visible) return;
      const q = s.m.root.position;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < r && Math.abs(q.y - p.y) < 2) out.push({ m: s.m, pos: q, d, id });
    });
    return out;
  }
  /** Einen NPC kurz abbremsen (nach einem Rempler). */
  shove(id: number) { const s = this.skiers[id]; if (s) s.v = Math.max(4, s.v * 0.4); }

  update(dt: number, time: number, cam: THREE.Vector3) {
    // Skifahrer: schwingen die Piste hinunter, oben wieder neu
    for (const s of this.skiers) {
      const f = s.p2 ? path2X : pathX;
      const z0 = s.p2 ? 30 : START_Z + 8, z1 = s.p2 ? 1500 : FINISH_Z + 20;
      s.phi += s.w * dt;
      if (s.v < 10) s.v += dt * 2;
      const dz = s.v * dt * 0.95;
      s.z += dz;
      if (s.z > z1) { s.z = z0 + R() * 30; s.v = 10 + R() * 6; }
      const off = s.base + s.A * Math.sin(s.phi);
      const x = f(s.z) + off, y = groundHeight(x, s.z);
      const dxdz = (f(s.z + 1) - f(s.z)) + (s.A * s.w * Math.cos(s.phi) * dt) / Math.max(1e-4, dz);
      const h = Math.atan2(dxdz, 1);
      const dh = h - s.heading; s.heading = h;
      s.steer += (THREE.MathUtils.clamp(-dh / Math.max(dt, 1e-3) * 0.9, -1, 1) - s.steer) * Math.min(1, dt * 6);
      const near = tmp.set(x, y, s.z).distanceToSquared(cam) < 150 * 150;
      s.m.root.visible = near;
      if (!near) continue;
      s.t += dt;
      s.m.root.position.set(x, y, s.z);
      qa.setFromUnitVectors(UP, groundNormal(x, s.z));
      qy.setFromAxisAngle(UP, h);
      qr.setFromAxisAngle(ZX, s.steer * 0.5);
      s.m.root.quaternion.copy(qa).multiply(qy).multiply(qr);
      s.m.pose(0.25, 0, 0, 0, s.t, s.steer);
    }
    // Mitfahrer: die nächsten besetzten Sessel bekommen eine Figur
    this.cand.length = 0;
    for (let i = 0; i < this.lift.nChairs; i++) {
      if (!this.passenger[i]) continue;
      const yaw = this.lift.seat(i, this.seatPos);
      if (yaw === null) continue;
      const d = this.seatPos.distanceToSquared(cam);
      if (d < 130 * 130) this.cand.push({ i, d });
    }
    this.cand.sort((a, b) => a.d - b.d);
    this.riders.forEach((m, k) => {
      const c = this.cand[k];
      m.root.visible = !!c;
      if (!c) return;
      const yaw = this.lift.seat(c.i, this.seatPos)!;
      m.root.position.copy(this.seatPos);
      m.root.rotation.set(0, yaw, 0);
      m.pose(1, 0, 0, 0, time + c.i, Math.sin(time * 0.4 + c.i) * 0.2);
    });
    // Stehende Leute: leicht wippen
    for (const s of this.standers) {
      const near = s.pos.distanceToSquared(cam) < 110 * 110;
      s.m.root.visible = near;
      if (!near) continue;
      s.m.root.position.copy(s.pos);
      s.m.root.rotation.set(0, s.yaw + Math.sin(time * 0.3 + s.ph) * 0.25, 0);
      s.m.pose(0.06 + Math.sin(time * 1.3 + s.ph) * 0.04, 0, 0, 0, time + s.ph, Math.sin(time * 0.5 + s.ph) * 0.15);
    }
  }
}
