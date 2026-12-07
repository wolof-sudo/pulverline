// Easter Egg: ein alter Stollen mit Holzbalken im rechten Hang.
// An der Abzweigung muss man rechts fahren: Schatz (einmalig viel Geld), Ausgang unten beim Wasserfall.
// Links führt zurück auf die Piste.
import * as THREE from 'three';
import { baseHeight, pathX, PISTE_HALF, groundHeight } from './world';
import type { Skier, Input } from './skier';
import type { Tex } from './realistic';

const R = 2.7;          // Rohr-Radius
const UP = new THREE.Vector3(0, 1, 0);

function wallPoint(z: number, e: number, lift: number) {
  // rechte Seite aus Fahrersicht = -x
  const x = pathX(z) - (PISTE_HALF + e);
  return new THREE.Vector3(x, baseHeight(pathX(z), z) + lift, z);
}

export const ENTRY_Z = 648;
const FORK_Z = 760;

function buildCurves() {
  const ent = wallPoint(ENTRY_Z, 6, R - 0.4);
  const common = new THREE.CatmullRomCurve3([
    ent,
    wallPoint(ENTRY_Z + 12, 16, R - 1.2),
    wallPoint(ENTRY_Z + 40, 40, R - 1.5),
    wallPoint(ENTRY_Z + 80, 48, R - 1.5),
    wallPoint(FORK_Z, 48, R - 1.5),
  ]);
  const left = new THREE.CatmullRomCurve3([
    wallPoint(FORK_Z, 48, R - 1.5),
    wallPoint(FORK_Z + 25, 40, R - 1.5),
    wallPoint(FORK_Z + 60, 22, R - 1.2),
    wallPoint(FORK_Z + 82, 8, R - 0.6),
    wallPoint(FORK_Z + 92, 2, R - 0.5),
  ]);
  const rightPts = [wallPoint(FORK_Z, 48, R - 1.5), wallPoint(FORK_Z + 25, 58, R - 1.5), wallPoint(FORK_Z + 60, 64, R - 1.5)];
  for (let z = FORK_Z + 110; z < 1400; z += 60) rightPts.push(wallPoint(z, 60 + Math.sin(z * 0.02) * 6, R - 1.5));
  rightPts.push(wallPoint(1408, 30, R - 1.2), wallPoint(1426, 12, R - 0.6), wallPoint(1434, 4, R - 0.5));
  const right = new THREE.CatmullRomCurve3(rightPts);
  return { common, left, right };
}
export const curves = buildCurves();
export const TREASURE_U = 0.08; // Anteil des rechten Astes, wo der Schatz liegt

export const tunnelEntrance = curves.common.getPoint(0);
export const tunnelExitLeft = curves.left.getPoint(1);
export const tunnelExitRight = curves.right.getPoint(1);

export class Tunnel {
  group = new THREE.Group();
  glow: THREE.Mesh;            // nur mit Goldsucher-Brille sichtbar
  waterfall: THREE.Mesh;
  private waterMat: THREE.ShaderMaterial;
  private coins: THREE.InstancedMesh;
  active = false;
  branch: 'common' | 'left' | 'right' = 'common';
  dist = 0; speed = 0; lat = 0;
  darkness = 0;
  treasureTaken = false;
  onTreasure: () => void = () => {};
  onExit: (where: 'left' | 'right') => void = () => {};
  private lamp: THREE.PointLight;
  private tmp = new THREE.Vector3();
  private lens: Record<string, number> = {};

  constructor(tex: Tex) {
    const rockMat = new THREE.MeshStandardMaterial({ map: tex.rock.clone(), side: THREE.BackSide, roughness: 1, color: 0x8a8378 });
    rockMat.map!.repeat.set(30, 3); rockMat.map!.needsUpdate = true;
    const woodTex = tex.bark.clone(); woodTex.repeat.set(1, 2); woodTex.needsUpdate = true;
    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xa27a52, roughness: 0.9 });
    const lanternMat = new THREE.MeshStandardMaterial({ color: 0x2a1a08, emissive: 0xffa040, emissiveIntensity: 3 });
    for (const [name, c] of Object.entries(curves)) {
      const len = c.getLength();
      this.lens[name] = len;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(c, Math.ceil(len / 1.5), R, 14, false), rockMat);
      tube.receiveShadow = false;
      this.group.add(tube);
      // Holzbalken: zwei Pfosten + Kappe alle 4.5 m
      const n = Math.floor(len / 4.5);
      const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 3.6, 0.28), woodMat, n * 2);
      const cap = new THREE.InstancedMesh(new THREE.BoxGeometry(4.2, 0.32, 0.32), woodMat, n);
      const lanterns = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.32, 0.22), lanternMat, Math.ceil(n / 3));
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), right = new THREE.Vector3(), sc = new THREE.Vector3(1, 1, 1);
      let li = 0;
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n;
        const p = c.getPointAt(u), t = c.getTangentAt(u);
        right.crossVectors(t, UP).normalize();
        const yaw = Math.atan2(t.x, t.z);
        q.setFromAxisAngle(UP, yaw);
        const floor = p.y - R + 0.35;
        for (const s of [-1, 1]) {
          m.compose(this.tmp.copy(p).addScaledVector(right, s * 1.95).setY(floor + 1.6), q, sc);
          post.setMatrixAt(i * 2 + (s > 0 ? 1 : 0), m);
        }
        m.compose(this.tmp.copy(p).setY(floor + 3.4), q, sc);
        cap.setMatrixAt(i, m);
        if (i % 3 === 0 && li < lanterns.count) {
          m.compose(this.tmp.copy(p).setY(floor + 3.1).addScaledVector(right, 1.6), q, sc);
          lanterns.setMatrixAt(li++, m);
        }
      }
      lanterns.count = li;
      this.group.add(post, cap, lanterns);
    }
    // Portal am Eingang: halb verfallen, hinter Bäumen versteckt
    const ent = curves.common.getPoint(0), t0 = curves.common.getTangent(0);
    const portal = new THREE.Group();
    const pq = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(t0.x, t0.z));
    const beam = (w: number, h: number, d: number, x: number, y: number, rz = 0) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
      b.position.set(x, y, 0); b.rotation.z = rz; b.castShadow = true; portal.add(b);
    };
    beam(0.4, 4.2, 0.4, -2.1, 2.1); beam(0.4, 4.0, 0.4, 2.1, 2.0, 0.06); beam(5.2, 0.45, 0.45, 0, 4.1, -0.05);
    beam(3.0, 0.3, 0.2, 0.3, 1.6, 0.6); // schräges Brett: "gesperrt"
    portal.position.copy(ent).setY(groundHeight(ent.x, ent.z) - 0.1);
    portal.quaternion.copy(pq);
    this.group.add(portal);
    // Leuchten für die Goldsucher-Brille
    this.glow = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffc640, transparent: true, opacity: 0.22, depthWrite: false, fog: false }));
    this.glow.position.copy(ent).setY(ent.y + 0.6);
    this.glow.visible = false;
    this.group.add(this.glow);

    // Schatz: Truhe + Münzhaufen
    const tp = curves.right.getPointAt(TREASURE_U), tt = curves.right.getTangentAt(TREASURE_U);
    const tr = new THREE.Vector3().crossVectors(tt, UP).normalize();
    const chest = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.8), woodMat);
    chest.position.copy(tp).addScaledVector(tr, 1.7).setY(tp.y - R + 0.8);
    this.group.add(chest);
    this.coins = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.16, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: 0xffc83a, metalness: 1, roughness: 0.25, emissive: 0x6a4a00, emissiveIntensity: 0.6 }), 90);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (let i = 0; i < 90; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 1.3;
      q.setFromEuler(e.set(Math.random() * 3, Math.random() * 3, 0));
      m.compose(this.tmp.copy(chest.position).add(new THREE.Vector3(Math.cos(a) * r, -0.35 + Math.random() * 0.4 * (1.3 - r), Math.sin(a) * r)), q, new THREE.Vector3(1, 1, 1));
      this.coins.setMatrixAt(i, m);
    }
    this.group.add(this.coins);

    // Wasserfall am Ausgang (rechter Ast)
    const ex = curves.right.getPoint(1), et = curves.right.getTangent(1);
    const ey = groundHeight(ex.x, ex.z);
    this.waterMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `uniform float uT; varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){
          vec2 p = vec2(vUv.x * 9.0, vUv.y * 3.0 + uT * 2.6);
          float s = n(p) * 0.6 + n(p * 2.7 + 4.0) * 0.4;
          float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
          float a = (0.45 + s * 0.5) * edge;
          vec3 c = mix(vec3(0.62, 0.78, 0.9), vec3(1.0), s);
          gl_FragColor = vec4(c, a);
        }`,
    });
    const wf = new THREE.Mesh(new THREE.PlaneGeometry(6.5, 16), this.waterMat);
    wf.position.copy(ex).setY(ey + 7.2).addScaledVector(et, -1.2);
    wf.rotation.y = Math.atan2(et.x, et.z);
    this.waterfall = wf;
    this.group.add(wf);
    // Felswand über dem Ausgang, gefrorener Teich davor
    const cliffMat = new THREE.MeshStandardMaterial({ map: tex.rock, color: 0x9a9fa8, roughness: 0.95 });
    // Felswand mit Öffnung: zwei Seitenblöcke und ein Sturz darüber, der Stollen kommt mittendrin raus
    const floorY = ex.y - R + 0.35;
    const ang = Math.atan2(et.x, et.z);
    const eRight = new THREE.Vector3().crossVectors(et, UP).normalize();
    const rockBlock = (w: number, h: number, d: number, side: number, y0: number) => {
      const g = new THREE.BoxGeometry(w, h, d, 5, 5, 3);
      const cp = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < cp.count; i++) cp.setXYZ(i, cp.getX(i) * (1 + (Math.random() - 0.5) * 0.12), cp.getY(i), cp.getZ(i) + (Math.random() - 0.5) * 1.0);
      g.computeVertexNormals();
      const b = new THREE.Mesh(g, cliffMat);
      b.position.copy(ex).addScaledVector(et, -d / 2 - 0.3).addScaledVector(eRight, side).setY(y0 + h / 2);
      b.rotation.y = ang;
      b.castShadow = true;
      this.group.add(b);
    };
    const gap = R + 0.4;
    rockBlock(6, 18, 7, -(gap + 3), Math.min(ey, floorY) - 2);
    rockBlock(6, 18, 7, gap + 3, Math.min(ey, floorY) - 2);
    rockBlock(2 * gap + 12, 18 - (floorY + 2 * R + 0.3 - (Math.min(ey, floorY) - 2)), 7, 0, floorY + 2 * R + 0.3);
    const pond = new THREE.Mesh(new THREE.CircleGeometry(5, 24), new THREE.MeshStandardMaterial({ color: 0x9fc4dc, roughness: 0.08, metalness: 0.1 }));
    pond.rotation.x = -Math.PI / 2;
    pond.position.copy(ex).setY(ey + 0.08).addScaledVector(et, 3);
    this.group.add(pond);

    this.lamp = new THREE.PointLight(0xffd8a0, 0, 26, 1.6);
    this.group.add(this.lamp);
  }

  /** Löcher, die der Gelände-Shader an den Mündungen ausschneidet. */
  holes(): [THREE.Vector4, THREE.Vector4, THREE.Vector4] {
    const a = curves.common.getPoint(0), b = curves.left.getPoint(1), c = curves.right.getPoint(1);
    return [new THREE.Vector4(a.x, a.y, a.z, R + 0.6), new THREE.Vector4(b.x, b.y, b.z, R + 0.6), new THREE.Vector4(c.x, c.y, c.z, R + 0.6)];
  }

  /** Prüft, ob der Fahrer gerade in den Eingang fährt. */
  tryEnter(sk: Skier) {
    if (this.active || !sk.onGround || sk.crashed) return false;
    const ent = curves.common.getPoint(0);
    const dx = sk.pos.x - ent.x, dz = sk.pos.z - ent.z;
    if (dx * dx + dz * dz > 2.4 * 2.4) return false;
    const t = curves.common.getTangent(0);
    const v = Math.hypot(sk.vel.x, sk.vel.z);
    if (v < 2 || (sk.vel.x * t.x + sk.vel.z * t.z) / v < 0.2) return false;
    this.active = true; this.branch = 'common'; this.dist = 0;
    this.speed = Math.max(9, Math.min(30, sk.speed)); this.lat = 0;
    sk.external = true; sk.onGround = true;
    return true;
  }

  update(dt: number, sk: Skier, inp: Input, time: number) {
    this.waterMat.uniforms.uT.value = time;
    this.darkness += ((this.active ? 1 : 0) - this.darkness) * Math.min(1, dt * 3);
    this.lamp.intensity = this.darkness * 40;
    if (!this.active) return;
    const c = curves[this.branch];
    const len = this.lens[this.branch];
    const u = Math.min(1, this.dist / len);
    const t = c.getTangentAt(u);
    const T = sk.tune;
    // Tempo: Gefälle zieht, Luft bremst, Boost geht auch hier
    let a = -T.g * t.y - T.drag * this.speed * this.speed - 0.3;
    if (inp.up) a += 1.5;
    if (inp.down) a -= 6;
    if (inp.shift && sk.boost > 0.01) { a += T.boostAccel; sk.boost = Math.max(0, sk.boost - T.boostDrain * dt); }
    this.speed = Math.max(12, Math.min(38, this.speed + a * dt));
    this.lat = Math.max(-1.2, Math.min(1.2, this.lat + inp.steer * 3.2 * dt));
    this.dist += this.speed * dt;
    if (this.dist >= len) {
      if (this.branch === 'common') {
        this.branch = this.lat > 0.25 ? 'right' : 'left';
        this.dist -= len;
      } else {
        const where = this.branch;
        this.exit(sk, c);
        this.onExit(where);
        return;
      }
    }
    if (this.branch === 'right' && !this.treasureTaken && this.dist / this.lens.right > TREASURE_U) {
      this.treasureTaken = true;
      this.onTreasure();
    }
    const cc = curves[this.branch];
    const uu = Math.min(1, this.dist / this.lens[this.branch]);
    const p = cc.getPointAt(uu), tt = cc.getTangentAt(uu);
    const right = this.tmp.crossVectors(tt, UP).normalize();
    sk.pos.copy(p).addScaledVector(right, this.lat).setY(p.y - R + 0.35 + this.lat * this.lat * 0.12);
    sk.vel.copy(tt).multiplyScalar(this.speed);
    sk.heading = Math.atan2(tt.x, tt.z);
    sk.normal.set(0, 1, 0);
    sk.speed = this.speed;
    sk.steerSm += (inp.steer - sk.steerSm) * Math.min(1, dt * 8);
    sk.tuck += ((inp.up ? 1 : 0) - sk.tuck) * Math.min(1, dt * 6);
    sk.carve = 0; sk.skid = 0; sk.boosting = inp.shift && sk.boost > 0.01;
    this.lamp.position.copy(sk.pos).addScaledVector(tt, 3).setY(sk.pos.y + 2.2);
  }

  private exit(sk: Skier, c: THREE.CatmullRomCurve3) {
    const t = c.getTangent(1);
    const p = c.getPoint(1).addScaledVector(t, 4);
    this.active = false;
    sk.external = false;
    sk.reset(p.x, p.z, Math.atan2(t.x, t.z), this.speed);
  }

  /** Punkt auf der Mittellinie, `back` Meter hinter dem Fahrer (für die Kamera). */
  centerBehind(back: number, up: number, out: THREE.Vector3) {
    let br = this.branch, d = this.dist - back;
    if (d < 0 && br !== 'common') { br = 'common'; d += this.lens.common; }
    const c = curves[br];
    const p = c.getPointAt(Math.max(0, Math.min(1, d / this.lens[br])));
    return out.copy(p).setY(p.y - R + 0.35 + up);
  }

  cancel(sk: Skier) { this.active = false; sk.external = false; }
}
