// Dinge zum Entdecken und Jagen auf dem ganzen Berg:
// - Edelweiss: 15 versteckte Blumen (abseits, in der Luft, im Wald), je Münzen, alle = Bonus
// - Radar: eine Messstelle pro Piste, persönlicher Rekord mit Münzen
// - Tempo-Ringe: Ketten aus Ringen auf Pisten, jeder Ring gibt Boost, ganze Kette = Bonus
import * as THREE from 'three';
import { pistes, groundHeight, PIPE_LIP_D, pipeX } from './world';

const P = (id: string) => pistes.find((p) => p.id === id)!;

export interface Flower { id: string; x: number; y: number; z: number; hint: string }
function flower(id: string, x: number, z: number, air: number, hint: string): Flower {
  return { id, x, z, y: groundHeight(x, z) + 1.1 + air, hint };
}
const onP = (pid: string, z: number, side: number, out: number, air: number, hint: string, id: string) => {
  const p = P(pid);
  return flower(id, p.x(z) + side * (p.half + out), z, air, hint);
};
/** Reihenfolge fest (Speicherstand merkt sich die ids). */
export const FLOWERS: Flower[] = [
  onP('pulverline', -40, -1, 14, 0, 'Hinter dem Start', 'e1'),
  onP('pulverline', 330, 1, -3, 0, 'Am Pistenrand', 'e2'),
  onP('pulverline', 640, 1, 12, 0, 'Wo der alte Stollen liegt', 'e3'),
  onP('pulverline', 980, -1, 28, 0, 'Tief im Wald', 'e4'),
  onP('wald', 560, 1, -10, 2.6, 'Nur mit Sprung', 'e5'),
  onP('wald', 1250, -1, 22, 0, 'Zwischen den Tannen', 'e6'),
  onP('nordwand', 420, 1, -2, 0, 'Am Rand der Nordwand', 'e7'),
  onP('nordwand', 1180, -1, 34, 0, 'Abseits der Nordwand', 'e8'),
  onP('panorama', 260, 1, 30, 0, 'Über dem Panorama', 'e9'),
  onP('panorama', 1050, -1, 8, 2.4, 'Nur mit Sprung', 'e10'),
  flower('e11', pipeX(1300) + PIPE_LIP_D - 1.2, 1300, 4.2, 'Hoch über der Halfpipe'),
  onP('park', 700, -1, 18, 0, 'Neben dem Snowpark', 'e12'),
  flower('e13', (P('park').x(840) + P('ostgrat').x(840)) / 2, 840, 0, 'Auf dem Grat zwischen Park und Ostgrat'),
  onP('ostgrat', 520, 1, -4, 0, 'Am Ostgrat', 'e14'),
  onP('ostgrat', 1320, 1, 26, 0, 'Hinter dem Ostgrat', 'e15'),
];

export const FLOWER_COINS = 150, FLOWER_ALL = 2500;

/** Radar je Piste: an einem steilen, geraden Stück. */
export interface Radar { id: string; name: string; z: number }
export const RADARS: Radar[] = [
  { id: 'pulverline', name: 'Pulverline', z: 760 },
  { id: 'wald', name: 'Waldabfahrt', z: 820 },
  { id: 'nordwand', name: 'Nordwand', z: 700 },
  { id: 'panorama', name: 'Panorama', z: 640 },
  { id: 'park', name: 'Snowpark', z: 1120 },
  { id: 'ostgrat', name: 'Ostgrat', z: 900 },
];

/** Tempo-Ringe: Ketten, die sich über die Piste schlängeln. */
export interface Ring { chain: number; i: number; x: number; y: number; z: number; yaw: number }
const CHAINS: [string, number, number][] = [['pulverline', 420, 5], ['wald', 300, 5], ['panorama', 820, 6], ['ostgrat', 1050, 5], ['nordwand', 940, 4]];
const RING_R = 2.3;
export const RINGS: Ring[] = [];
CHAINS.forEach(([pid, z0, n], c) => {
  const p = P(pid);
  for (let i = 0; i < n; i++) {
    const z = z0 + i * 38;
    const x = p.x(z) + Math.sin(i * 1.7 + c) * p.half * 0.45;
    const yaw = Math.atan2(p.x(z + 1) - p.x(z - 1), 2);
    RINGS.push({ chain: c, i, x, y: groundHeight(x, z) + RING_R + 0.35, z, yaw });
  }
});
export const CHAIN_LEN = CHAINS.map((c) => c[2]);

export interface DiscoverHooks {
  flower(f: Flower, n: number, all: number): void;
  radar(r: Radar, kmh: number): void;
  ring(r: Ring, hit: number, len: number): void;
}

function makeFlowerMesh() {
  const g = new THREE.Group();
  const petal = new THREE.SphereGeometry(0.5, 6, 3).scale(1, 0.18, 0.42).translate(0.48, 0, 0);
  const wm = new THREE.MeshStandardMaterial({ color: 0xfafcff, emissive: 0xc8d8ff, emissiveIntensity: 0.35, flatShading: true, roughness: 0.6 });
  for (let k = 0; k < 8; k++) { const m = new THREE.Mesh(petal, wm); m.rotation.y = (k / 8) * Math.PI * 2; m.rotation.z = 0.25; g.add(m); }
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), new THREE.MeshStandardMaterial({ color: 0xffc928, emissive: 0xffa000, emissiveIntensity: 0.6, flatShading: true }));
  g.add(core);
  // Leuchtring am Boden, damit man sie aus der Nähe sieht
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.55, depthWrite: false }));
  halo.position.y = -0.6; g.add(halo);
  g.scale.setScalar(1.3);
  return g;
}

function radarSign(name: string, best: number | undefined) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128;
  const draw = (b: number | undefined, last?: number) => {
    const c = cv.getContext('2d')!;
    c.fillStyle = '#10233f'; c.fillRect(0, 0, 256, 128);
    c.fillStyle = '#ffd34d'; c.fillRect(0, 0, 256, 30);
    c.fillStyle = '#10233f'; c.font = 'bold 22px system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText('RADAR · ' + name.toUpperCase(), 128, 23);
    c.fillStyle = '#fff'; c.font = 'bold 52px system-ui, sans-serif';
    c.fillText(last != null ? `${Math.round(last)}` : b ? `${Math.round(b)}` : '–', 108, 90);
    c.font = 'bold 20px system-ui, sans-serif'; c.fillText('km/h', 206, 90);
    c.font = '16px system-ui, sans-serif'; c.fillStyle = '#9fb4d6';
    c.fillText(b ? `Rekord ${Math.round(b)} km/h` : 'Noch kein Rekord', 128, 118);
    tex.needsUpdate = true;
  };
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  draw(best);
  return { tex, draw };
}

export class Discover {
  group = new THREE.Group();
  private flowers: { f: Flower; m: THREE.Object3D }[] = [];
  private rings: { r: Ring; m: THREE.Mesh; cool: number; lit: number }[] = [];
  private chainHit = CHAIN_LEN.map(() => 0);
  private chainNext = CHAIN_LEN.map(() => 0);
  private radars: { r: Radar; draw: (b: number | undefined, last?: number) => void }[] = [];
  private prev = new THREE.Vector3();
  private hasPrev = false;

  constructor(private found: string[], private best: Record<string, number>, private hooks: DiscoverHooks) {
    const proto = makeFlowerMesh();
    for (const f of FLOWERS) {
      const m = proto.clone(); m.position.set(f.x, f.y, f.z);
      m.visible = !found.includes(f.id);
      this.group.add(m); this.flowers.push({ f, m });
    }
    const ringGeo = new THREE.TorusGeometry(RING_R, 0.26, 8, 40);
    for (const r of RINGS) {
      const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xff7a1a }));
      m.position.set(r.x, r.y, r.z); m.rotation.y = r.yaw;
      this.group.add(m); this.rings.push({ r, m, cool: 0, lit: 0 });
    }
    const postGeo = new THREE.BoxGeometry(0.28, 4.2, 0.28).translate(0, 2.1, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x2a3d6b, roughness: 0.6 });
    const beamMat = new THREE.MeshBasicMaterial({ color: 0xffd34d });
    for (const r of RADARS) {
      const p = P(r.id), cx = p.x(r.z), yaw = Math.atan2(p.x(r.z + 1) - p.x(r.z - 1), 2);
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);
      for (const s of [-1, 1]) {
        const x = cx + rx * s * (p.half + 1), z = r.z + rz * s * (p.half + 1);
        const post = new THREE.Mesh(postGeo, postMat); post.position.set(x, groundHeight(x, z), z); this.group.add(post);
        const top = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.5), beamMat); top.position.set(x, groundHeight(x, z) + 4.3, z); this.group.add(top);
      }
      const sign = radarSign(r.name, best[r.id]);
      const sx = cx + rx * (p.half + 3.2), sz = r.z + rz * (p.half + 3.2);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.8), new THREE.MeshBasicMaterial({ map: sign.tex }));
      board.position.set(sx, groundHeight(sx, sz) + 4.6, sz - 0.2);
      board.rotation.y = Math.PI + yaw; // Schild schaut den Fahrern entgegen
      const leg = new THREE.Mesh(postGeo, postMat); leg.position.set(sx, groundHeight(sx, sz), sz);
      this.group.add(board, leg);
      this.radars.push({ r, draw: sign.draw });
    }
  }

  /** Neuer Lauf: Ketten zurücksetzen. */
  reset() { this.hasPrev = false; this.chainHit.fill(0); this.chainNext.fill(0); }

  update(dt: number, t: number, pos: THREE.Vector3, speed: number, active: boolean) {
    for (const { m } of this.flowers) if (m.visible) { m.rotation.y = t * 1.3; m.children[8].position.y = Math.sin(t * 2.2) * 0.1; }
    for (const g of this.rings) {
      g.cool = Math.max(0, g.cool - dt); g.lit = Math.max(0, g.lit - dt);
      const mat = g.m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(g.lit > 0 ? 0xffffff : g.cool > 0 ? 0x9aa8bd : 0xff7a1a);
      g.m.scale.setScalar(1 + g.lit * 0.5);
    }
    if (!active) { this.hasPrev = false; return; }
    if (!this.hasPrev) { this.prev.copy(pos); this.hasPrev = true; return; }
    const pz = this.prev.z, z = pos.z;
    // Edelweiss: Abstand zur Strecke dieses Schritts
    for (const { f, m } of this.flowers) {
      if (!m.visible) continue;
      const dx = f.x - pos.x, dz = f.z - pos.z;
      if (dx * dx + dz * dz > 400) continue;
      if (segDist(this.prev, pos, f.x, f.y - 0.9, f.z) < 2.2) {
        m.visible = false; this.found.push(f.id);
        this.hooks.flower(f, this.found.length, FLOWERS.length);
      }
    }
    // Radar und Ringe: beim Überqueren ihrer z-Linie
    if (z !== pz) {
      const lo = Math.min(pz, z), hi = Math.max(pz, z);
      for (const { r, draw } of this.radars) {
        if (r.z <= lo || r.z > hi || z < pz) continue;
        const p = P(r.id);
        if (Math.abs(pos.x - p.x(r.z)) > p.half + 2) continue;
        const kmh = speed * 3.6;
        this.hooks.radar(r, kmh);
        draw(this.best[r.id], kmh);
        setTimeout(() => draw(this.best[r.id]), 4000);
      }
      for (const g of this.rings) {
        const r = g.r;
        if (r.z <= lo || r.z > hi || g.cool > 0) continue;
        const k = (r.z - pz) / (z - pz);
        const x = this.prev.x + (pos.x - this.prev.x) * k, y = this.prev.y + (pos.y - this.prev.y) * k + 0.9;
        if (Math.hypot(x - r.x, y - r.y) > RING_R) continue;
        g.cool = 6; g.lit = 0.35;
        const c = r.chain;
        // Kette: nur in Folge zählen, sonst neu beginnen
        if (r.i === 0 || r.i !== this.chainNext[c]) this.chainHit[c] = 0;
        this.chainHit[c]++; this.chainNext[c] = r.i + 1;
        this.hooks.ring(r, this.chainHit[c], CHAIN_LEN[c]);
      }
    }
    this.prev.copy(pos);
  }

  /** Nächstes noch nicht gefundenes Edelweiss (für Hinweise). */
  missing() { return this.flowers.filter((x) => x.m.visible).map((x) => x.f); }
}

function segDist(a: THREE.Vector3, b: THREE.Vector3, x: number, y: number, z: number) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  let t = l2 > 0 ? ((x - a.x) * abx + (y - a.y) * aby + (z - a.z) * abz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a.x + abx * t - x, a.y + aby * t - y, a.z + abz * t - z);
}

