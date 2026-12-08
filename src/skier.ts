// Eigenes, einfaches Fahrmodell (keine echte Ski-Simulation, absichtlich arcadig).
// Idee: Der Hang zieht, die Kante hält seitlich und lenkt das Tempo in Fahrtrichtung um.
import * as THREE from 'three';
import { groundHeight, groundNormal, hitTree, pathX, PISTE_HALF } from './world';

export interface Input {
  steer: number;      // -1 links … +1 rechts
  up: boolean;        // Boden: Hocke · Luft: Frontflip
  down: boolean;      // Boden: Bremsen · Luft: Backflip
  jump: boolean;      // gedrückt halten = laden, loslassen = springen
  shift: boolean;     // Boden: Boost · Luft: Grab
  flip: number;       // eigene Flip-Tasten: +1 Frontflip, -1 Backflip (nur in der Luft)
  use: boolean;       // E: Sesselbahn einsteigen
}
export const emptyInput = (): Input => ({ steer: 0, up: false, down: false, jump: false, shift: false, flip: 0, use: false });

export type SkierEvent =
  | { type: 'takeoff'; speed: number }
  | { type: 'land'; spin: number; flips: number; flipDir: number; grab: number; air: number; quality: number; switchLand: boolean; impact: number; sketchy?: boolean }
  | { type: 'crash'; reason: 'landing' | 'tree' }
  | { type: 'bump' };

export const TUNING = {
  g: 9.81,
  mu: 0.035,          // Gleitreibung
  drag: 0.0052,       // Luftwiderstand normal
  dragTuck: 0.0033,   // in der Hocke
  gripCarve: 9.5,     // wie schnell die Kante seitlichen Rutsch abbaut
  gripTuck: 6.5,
  gripBrake: 3.0,
  carveEff: 0.93,     // Anteil, der in Vorwärtstempo umgelenkt wird
  brakeDecel: 7.5,
  turnSlow: 2.7,      // rad/s bei wenig Tempo
  turnFast: 1.45,     // rad/s bei Höchsttempo
  jumpBase: 3.0,
  jumpCharge: 3.6,
  spinRate: 7.2,      // rad/s in der Luft
  flipRate: 6.0,
  boostAccel: 8.5,
  boostDrain: 0.28,   // Anteil pro Sekunde
  landTol: 0.95,      // rad (~54°) Toleranz beim Landen
  offDrag: 1.1,       // zusätzliche Bremsung im Tiefschnee neben der Piste (m/s²)
};
export type Tuning = typeof TUNING;

const UP = new THREE.Vector3(0, 1, 0);
const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Skier {
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  heading = 0;               // Yaw der Ski; vorwärts = (sin, 0, cos)
  normal = new THREE.Vector3(0, 1, 0);
  onGround = true;
  frozen = false;
  // Luft
  airYaw = 0; airYawVel = 0;
  airPitch = 0; airPitchVel = 0;
  airTime = 0; grabTime = 0;
  flipLock = false;
  spinLock = false;
  // Zustand / Anzeige
  charge = 0;
  crashT = 0;
  carve = 0;                 // 0..1, wie stark die Kante gerade arbeitet
  skid = 0;                  // 0..1 Bremsen/Rutschen
  steerSm = 0;
  tuck = 0;
  boosting = false;
  boost = 0.35;              // 0..1 Boost-Leiste
  landSquash = 0;
  speed = 0;
  private prevJump = false;
  events: SkierEvent[] = [];
  tune: Tuning = { ...TUNING };
  /** true = Bewegung wird von aussen gesteuert (Stollen) */
  external = false;

  private f = new THREE.Vector3();
  private s = new THREE.Vector3();
  private tmp = new THREE.Vector3();

  reset(x: number, z: number, yaw: number, speed = 0) {
    this.pos.set(x, groundHeight(x, z), z);
    this.heading = yaw;
    groundNormal(x, z, this.normal);
    // Tempo entlang der Hangfläche, sonst hebt man beim Zurücksetzen sofort ab
    this.vel.set(Math.sin(yaw), 0, Math.cos(yaw));
    this.vel.addScaledVector(this.normal, -this.vel.dot(this.normal)).normalize().multiplyScalar(speed);
    this.onGround = true; this.crashT = 0; this.airYaw = 0; this.airPitch = 0;
    this.airYawVel = 0; this.airPitchVel = 0; this.charge = 0; this.tuck = 0; this.prevJump = false;
  }

  get crashed() { return this.crashT > 0; }

  step(dt: number, inp: Input) {
    if (this.frozen) { this.speed = 0; return; }
    if (this.external) return;
    if (this.onGround) this.ground(dt, inp); else this.air(dt, inp);
    this.speed = this.vel.length();
    this.steerSm += (inp.steer - this.steerSm) * Math.min(1, dt * 8);
    this.landSquash = Math.max(0, this.landSquash - dt * 3);
  }

  private ground(dt: number, inp: Input) {
    const T = this.tune;
    const n = groundNormal(this.pos.x, this.pos.z, this.normal);
    const crashed = this.crashT > 0;
    if (crashed) {
      this.crashT -= dt;
      if (this.crashT <= 0) {
        // schnell wieder aufstehen, Ski in Fahrtrichtung
        const sp = Math.hypot(this.vel.x, this.vel.z);
        if (sp > 1) this.heading = Math.atan2(this.vel.x, this.vel.z);
      }
    }
    const f = this.f.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    f.addScaledVector(n, -f.dot(n)).normalize();
    const s = this.s.crossVectors(n, f); // zeigt nach links vom Fahrer

    // Schwerkraft entlang der Fläche
    this.vel.y -= T.g * dt;
    // Konvexe Kante (Kicker-Lippe, Buckel): zeigt das Tempo von der Fläche weg, heben wir ab
    if (this.vel.dot(n) > 1.1 && !crashed) {
      this.pos.addScaledVector(this.vel, dt);
      this.takeoff(inp);
      return;
    }
    this.vel.addScaledVector(n, -this.vel.dot(n));

    let vf = this.vel.dot(f);
    let vs = this.vel.dot(s);
    const brake = inp.down && !crashed;
    const tuck = inp.up && !crashed && !brake;
    this.tuck += ((tuck ? 1 : 0) - this.tuck) * Math.min(1, dt * 6);
    // Rutschen: Bremsen, oder wenn die Kante bei hartem Schwung nicht mehr hält
    const sp0 = Math.hypot(vf, vs);
    const slip = Math.abs(vs) / Math.max(sp0, 1);
    const skidTarget = brake ? 1 : crashed ? 0 : Math.min(0.7, Math.max(0, (slip - 0.15) * 3));
    this.skid += (skidTarget - this.skid) * Math.min(1, dt * 8);

    // Kante: seitlichen Rutsch abbauen und (beim Carven) nach vorne umlenken.
    // Bei hohem Tempo hält die Kante etwas weniger: man muss früher einlenken.
    const gripSpeed = Math.min(1, Math.max(0.6, 1.2 - sp0 / 45));
    const grip = (crashed ? 2 : brake ? T.gripBrake : tuck ? T.gripTuck : T.gripCarve) * (brake || crashed ? 1 : gripSpeed);
    const newVs = vs * Math.exp(-grip * dt);
    const removed = Math.abs(vs) - Math.abs(newVs);
    // Energie bleibt erhalten: der abgebaute Seitenanteil geht (fast) verlustfrei nach vorne
    if (!brake && !crashed) vf = Math.sign(vf || 1) * Math.sqrt(vf * vf + (vs * vs - newVs * newVs) * T.carveEff);
    vs = newVs;
    this.carve = Math.min(1, (removed / dt) / 14);

    // Reibung und Luft
    const sp = Math.hypot(vf, vs);
    let decel = T.mu * T.g * Math.max(0.3, n.y) + (tuck ? T.dragTuck : T.drag) * sp * sp;
    if (brake) decel += T.brakeDecel;
    if (crashed) decel += 6;
    if (Math.abs(this.pos.x - pathX(this.pos.z)) > PISTE_HALF + 2) decel += T.offDrag;
    if (sp > 1e-4) {
      const k = Math.max(0, sp - decel * dt) / sp;
      vf *= k; vs *= k;
    }
    // Anschieben bei wenig Tempo
    if (tuck && Math.abs(vf) < 7) vf += 3.2 * dt;
    // Boost
    this.boosting = inp.shift && this.boost > 0.01 && !crashed && !brake;
    if (this.boosting) {
      vf += T.boostAccel * dt;
      this.boost = Math.max(0, this.boost - T.boostDrain * dt);
    }
    this.vel.copy(f).multiplyScalar(vf).addScaledVector(s, vs);

    // Lenken
    if (!crashed) {
      const t = Math.min(1, sp / 30);
      let rate = T.turnSlow + (T.turnFast - T.turnSlow) * t;
      if (tuck) rate *= 0.55;
      if (brake) rate *= 1.2;
      this.heading -= inp.steer * rate * dt;
    }

    // Springen: halten = laden, loslassen = Absprung
    let jumped = false;
    if (inp.jump && !crashed) this.charge = Math.min(1, this.charge + dt / 0.45);
    else {
      if (this.prevJump && this.charge > 0.05 && !crashed) {
        this.vel.addScaledVector(n, T.jumpBase + T.jumpCharge * this.charge);
        jumped = true;
      }
      this.charge = 0;
    }
    this.prevJump = inp.jump;

    this.pos.addScaledVector(this.vel, dt);
    const h = groundHeight(this.pos.x, this.pos.z);
    const gap = this.pos.y - h;
    if (!jumped && gap < 0.3) {
      this.pos.y = h;
    } else {
      this.takeoff(inp);
    }

    this.treeCheck();
  }

  private treeCheck() {
    if (this.crashT > 0) return;
    const t = hitTree(this.pos.x, this.pos.z, this.pos.y);
    if (!t) return;
    // aus dem Baum herausschieben, sonst gibt es Dauer-Stürze
    const dx = this.pos.x - t.x, dz = this.pos.z - t.z;
    const d = Math.hypot(dx, dz) || 1;
    this.pos.x = t.x + (dx / d) * (t.r + 0.5);
    this.pos.z = t.z + (dz / d) * (t.r + 0.5);
    this.pos.y = Math.max(this.pos.y, groundHeight(this.pos.x, this.pos.z));
    // Streifschuss: nur abprallen statt stürzen
    const nx = dx / d, nz = dz / d;
    const hsp = Math.hypot(this.vel.x, this.vel.z);
    const into = hsp > 0.5 ? -(this.vel.x * nx + this.vel.z * nz) / hsp : 1;
    if (into < 0.45) {
      const vn = this.vel.x * nx + this.vel.z * nz;
      if (vn < 0) { this.vel.x -= vn * nx; this.vel.z -= vn * nz; }
      this.vel.x *= 0.8; this.vel.z *= 0.8;
      this.events.push({ type: 'bump' });
      return;
    }
    this.crash('tree');
  }

  private takeoff(inp: Input) {
    this.onGround = false;
    this.airYaw = 0; this.airPitch = 0; this.airYawVel = 0; this.airPitchVel = 0;
    this.airTime = 0; this.grabTime = 0;
    // Tasten, die beim Absprung schon gedrückt sind, lösen keinen Trick aus (erst neu drücken)
    this.flipLock = inp.up || inp.down;
    this.spinLock = inp.steer !== 0;
    this.boosting = false;
    this.events.push({ type: 'takeoff', speed: this.vel.length() });
  }

  private air(dt: number, inp: Input) {
    const T = this.tune;
    this.airTime += dt;
    this.vel.y -= T.g * dt;
    const sp = this.vel.length();
    this.vel.multiplyScalar(Math.max(0, 1 - 0.0025 * sp * dt));
    if (!inp.up && !inp.down) this.flipLock = false;
    if (inp.steer === 0) this.spinLock = false;
    const crashed = this.crashT > 0;
    if (crashed) this.crashT -= dt;
    const flipIn = crashed ? 0 : inp.flip !== 0 ? inp.flip : this.flipLock ? 0 : (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
    const spinIn = crashed || this.spinLock ? 0 : -inp.steer;
    this.airYawVel += (spinIn * T.spinRate - this.airYawVel) * Math.min(1, dt * 10);
    this.airPitchVel += (flipIn * T.flipRate - this.airPitchVel) * Math.min(1, dt * 10);
    this.airYaw += this.airYawVel * dt;
    this.airPitch += this.airPitchVel * dt;
    if (inp.shift && !crashed) this.grabTime += dt;
    this.tuck += ((inp.shift ? 1 : 0.35) - this.tuck) * Math.min(1, dt * 8);

    this.pos.addScaledVector(this.vel, dt);
    const h = groundHeight(this.pos.x, this.pos.z);
    if (this.pos.y <= h) {
      this.pos.y = h;
      this.land();
    }
    this.treeCheck();
  }

  private land() {
    const T = this.tune;
    const n = groundNormal(this.pos.x, this.pos.z, this.normal);
    this.onGround = true;
    const impact = Math.max(0, -this.vel.dot(n));
    this.vel.addScaledVector(n, -this.vel.dot(n));
    if (this.crashT > 0) { this.airYaw = 0; this.airPitch = 0; return; }
    const hsp = Math.hypot(this.vel.x, this.vel.z);
    const skiYaw = this.heading + this.airYaw;
    const velYaw = hsp > 2.5 ? Math.atan2(this.vel.x, this.vel.z) : skiYaw;
    let yawRes = Math.abs(wrapPi(skiYaw - velYaw));
    const switchLand = yawRes > Math.PI / 2;
    if (switchLand) yawRes = Math.PI - yawRes;
    const pitchRes = Math.abs(wrapPi(this.airPitch));
    const worst = Math.max(pitchRes, yawRes);
    const sketchy = worst >= T.landTol;
    const quality = sketchy ? 0 : 1 - worst / T.landTol;
    if (worst >= T.landTol * 1.45) {
      this.crash('landing');
      return;
    }
    // knapp daneben: wackelige Landung, kostet Tempo, aber kein Sturz
    if (sketchy) this.vel.multiplyScalar(0.7);
    // verzeihend: automatisch in Fahrtrichtung ausrichten
    this.heading = velYaw;
    const spin = Math.round(Math.abs(this.airYaw) / Math.PI) * 180;
    const flips = Math.round(Math.abs(this.airPitch) / (Math.PI * 2));
    this.landSquash = sketchy ? 1 : Math.min(1, 0.3 + impact / 10);
    this.events.push({
      type: 'land', spin, flips, flipDir: Math.sign(this.airPitch), grab: this.grabTime,
      air: this.airTime, quality, switchLand, impact, sketchy,
    });
    this.airYaw = 0; this.airPitch = 0;
  }

  crash(reason: 'landing' | 'tree') {
    this.crashT = 1.0;
    this.vel.multiplyScalar(reason === 'tree' ? 0.15 : 0.45);
    if (reason === 'tree') this.vel.y = Math.max(this.vel.y, 0);
    this.boosting = false;
    // Luft-Drehung zurücksetzen, sonst steht der Fahrer nach dem Sturz schräg
    this.airYaw = 0; this.airPitch = 0; this.airYawVel = 0; this.airPitchVel = 0;
    this.grabTime = 0; this.spinLock = false; this.flipLock = false;
    this.events.push({ type: 'crash', reason });
  }

  /** Visuelle Ausrichtung des Fahrers. */
  orientation(out: THREE.Quaternion, alignSmooth: THREE.Vector3) {
    const qa = new THREE.Quaternion().setFromUnitVectors(UP, alignSmooth);
    const yawVis = this.heading + this.airYaw + this.skid * 1.15 * (this.steerSm >= 0 ? 1 : -1);
    const qy = new THREE.Quaternion().setFromAxisAngle(UP, yawVis);
    const qp = new THREE.Quaternion().setFromAxisAngle(this.tmp.set(1, 0, 0), this.airPitch);
    const lean = this.onGround && !this.crashed ? this.steerSm * Math.min(0.75, 0.15 + this.speed / 28) * (1 - this.skid * 0.6) : 0;
    const qr = new THREE.Quaternion().setFromAxisAngle(this.tmp.set(0, 0, 1), lean);
    return out.copy(qa).multiply(qy).multiply(qp).multiply(qr);
  }
}
