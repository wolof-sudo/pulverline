// Eigenes, einfaches Fahrmodell (keine echte Ski-Simulation, absichtlich arcadig).
// Idee: Der Hang zieht, die Kante hält seitlich und lenkt das Tempo in Fahrtrichtung um.
import * as THREE from 'three';
import { groundHeight, groundNormal, hitTree, nearestPiste, railAt, type Rail } from './world';

export interface Input {
  steer: number;      // -1 links … +1 rechts
  up: boolean;        // Boden: Hocke · Luft: Frontflip
  down: boolean;      // Boden: Bremsen · Luft: Backflip
  jump: boolean;      // gedrückt halten = laden, loslassen = springen
  shift: boolean;     // Boden: Boost · Luft: Grab
  flip: number;       // eigene Flip-Tasten: +1 Frontflip, -1 Backflip (nur in der Luft)
  use: boolean;       // E: Sesselbahn einsteigen
  grab: GrabKind | null; // eigene Grab-Taste (Luft) · nose/tail am Boden = Press
}
export type GrabKind = 'safety' | 'mute' | 'japan' | 'nose' | 'tail' | 'truck';
export const emptyInput = (): Input => ({ steer: 0, up: false, down: false, jump: false, shift: false, flip: 0, use: false, grab: null });
export interface GrabHold { kind: GrabKind; time: number; }

export type SkierEvent =
  | { type: 'takeoff'; speed: number }
  | { type: 'land'; spin: number; flips: number; flipDir: number; grab: number; grabs: GrabHold[]; air: number; quality: number; switchLand: boolean; impact: number; sketchy?: boolean }
  | { type: 'press'; dir: 1 | -1; time: number; spin: number }
  | { type: 'crash'; reason: 'landing' | 'tree' }
  | { type: 'bump' }
  | { type: 'grind'; kind: 'rail' | 'box'; time: number; side: boolean; balance: number; bail: boolean; grab: GrabHold | null; press: number; pressDir: number };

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
  grabs: GrabHold[] = [];      // Grabs dieses Sprungs in Reihenfolge
  curGrab: GrabKind | null = null;
  // Press/Butter am Boden: 1 = Nose, -1 = Tail
  press = 0; pressT = 0; pressSm = 0; butterYaw = 0;
  private trickJump = false;
  // Flip-Hilfe: jeder Druck auf eine Flip-Taste bestellt genau einen ganzen Flip, der sicher fertig dreht
  pitchTarget = 0;
  private prevFlipIn = 0;
  private landEta = 1; private etaT = 0;   // Sprung-Taste in der Luft neu gedrückt = Truck Driver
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
  private coyote = 0;           // Sekunden, in denen ein Absprung nach Verlassen der Kante noch zählt
  private spinLockT = 0;
  events: SkierEvent[] = [];
  tune: Tuning = { ...TUNING };
  /** true = Bewegung wird von aussen gesteuert (Stollen) */
  external = false;
  // Grind (Rail/Box): Position entlang, Balance -1..1 (bei ±1 fällt man runter)
  grind: { r: Rail; s: number; v: number; side: boolean; t: number; worst: number; grabs: Map<GrabKind, number>; press: number; pdir: number } | null = null;
  balance = 0;
  private balDrift = 0;
  private grindCool = 0;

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
    this.grind = null; this.balance = 0;
    this.press = 0; this.pressT = 0; this.butterYaw = 0; this.grabs = []; this.curGrab = null;
  }

  /** Welcher Grab gerade gehalten wird: eigene Taste, Sprung in der Luft (Truck Driver) oder Shift (Safety). */
  private grabOf(inp: Input): GrabKind | null {
    if (inp.grab) return inp.grab;
    if (this.trickJump && inp.jump) return 'truck';
    return inp.shift ? 'safety' : null;
  }

  get crashed() { return this.crashT > 0; }

  step(dt: number, inp: Input) {
    if (this.frozen) { this.speed = 0; return; }
    if (this.external) return;
    this.grindCool = Math.max(0, this.grindCool - dt);
    if (this.grind) this.grinding(dt, inp);
    else if (this.onGround) this.ground(dt, inp); else this.air(dt, inp);
    if (!this.grind && this.crashT <= 0 && this.grindCool <= 0) this.tryGrind(inp);
    this.speed = this.vel.length();
    this.steerSm += (inp.steer - this.steerSm) * Math.min(1, dt * 8);
    this.landSquash = Math.max(0, this.landSquash - dt * 3);
    // Press-Neigung und Butter-Drehung weich nachführen; losgelassen dreht der Butter in die nächste ganze Runde
    this.pressSm += (this.press - this.pressSm) * Math.min(1, dt * 10);
    if (!this.press && this.butterYaw) {
      const tgt = Math.round(this.butterYaw / (Math.PI * 2)) * Math.PI * 2;
      this.butterYaw += (tgt - this.butterYaw) * Math.min(1, dt * 9);
      if (Math.abs(tgt - this.butterYaw) < 0.01) this.butterYaw = 0;
    }
  }

  /** Nose-/Tail-Press am Boden, mit Lenken wird daraus ein Butter (Drehung auf dem Schnee). */
  private pressing(dt: number, inp: Input) {
    const want = this.crashT > 0 || this.speed < 3 ? 0 : inp.grab === 'nose' ? 1 : inp.grab === 'tail' ? -1 : 0;
    if (want && want === this.press) {
      this.pressT += dt;
      if (inp.steer) this.butterYaw -= inp.steer * 5.5 * dt;
    } else {
      this.endPress();
      if (want) { this.press = want; this.pressT = 0; this.butterYaw = 0; }
    }
  }
  private endPress() {
    if (!this.press) return;
    const spin = Math.round(Math.abs(this.butterYaw) / Math.PI - 0.15) * 180;
    if (this.pressT >= 0.5 || spin >= 180) this.events.push({ type: 'press', dir: this.press as 1 | -1, time: this.pressT, spin: Math.max(0, spin) });
    this.press = 0; this.pressT = 0;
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
    if (nearestPiste(this.pos.x, this.pos.z).edge > 2) decel += T.offDrag;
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
    this.pressing(dt, inp);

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
      if (jumped) { this.coyote = 0; this.charge = 0; }
    }

    this.treeCheck();
  }

  /** Auf eine Rail oder Box aufsetzen? Von oben (Sprung) oder bei der Box flach von hinten. */
  private tryGrind(inp: Input) {
    const hit = railAt(this.pos.x, this.pos.z);
    if (!hit) return;
    const r = hit.rail;
    const hsp = Math.hypot(this.vel.x, this.vel.z);
    if (hsp < 3) return;
    const along = (this.vel.x * r.dir.x + this.vel.z * r.dir.z) / hsp;
    if (along < 0.75) return;                       // nur in Richtung der Rail
    const dy = this.pos.y - hit.y;
    if (dy < -0.45 || dy > 0.6) return;              // zu tief (daneben) oder zu hoch (drüber)
    if (r.kind === 'rail' && this.onGround && dy < -0.1) return; // auf Rails muss man springen
    if (this.vel.y > 2.5) return;                    // noch im Steigflug
    // Haltung: quer (Boardslide) wenn Ski stark verdreht sind, sonst längs (50-50)
    const skiYaw = this.heading + this.airYaw;
    const rel = Math.abs(wrapPi(skiYaw - r.yaw));
    const side = rel > Math.PI / 4 && rel < Math.PI * 3 / 4;
    const s = hit.t * r.len;
    this.endPress();
    this.grind = { r, s, v: Math.max(4, hsp * along), side, t: 0, worst: 0, grabs: new Map(), press: 0, pdir: 0 };
    this.heading = side ? r.yaw + (wrapPi(skiYaw - r.yaw) > 0 ? Math.PI / 2 : -Math.PI / 2) : r.yaw;
    this.airYaw = 0; this.airPitch = 0; this.airYawVel = 0; this.airPitchVel = 0;
    this.onGround = true;
    this.balance = (Math.random() - 0.5) * 0.2;
    this.balDrift = (Math.random() - 0.5) * 0.6;
    this.landSquash = 0.5;
    this.charge = 0;
    this.prevJump = inp.jump;
  }

  private grinding(dt: number, inp: Input) {
    const T = this.tune, g = this.grind!, r = g.r;
    g.t += dt;
    // Hangabtrieb entlang der Rail, wenig Reibung (Box etwas mehr)
    const slope = (r.a.y - r.b.y) / r.len;
    g.v += (T.g * slope - (r.kind === 'box' ? 0.09 : 0.05) * T.g - T.drag * g.v * g.v) * dt;
    g.v = Math.max(1.5, g.v);
    g.s += g.v * dt;
    // Balance: kippt von selbst immer stärker weg, Lenken hält dagegen
    this.balDrift += (Math.random() - 0.5) * 3.2 * dt;
    this.balDrift *= Math.exp(-dt * 0.8);
    this.balance += (this.balance * 1.6 + this.balDrift * 1.4 + (g.side ? 0.15 : 0) * Math.sign(this.balance || 1)) * dt;
    this.balance -= inp.steer * 2.6 * dt;
    g.worst = Math.max(g.worst, Math.abs(this.balance));
    // Tricks auf der Rail: Grab halten; auf der Box Nose/Tail-Press
    const gk = inp.grab ?? (inp.shift ? 'safety' : null);
    this.curGrab = null; this.press = 0;
    if (r.kind === 'box' && (gk === 'nose' || gk === 'tail')) { g.press += dt; this.press = gk === 'nose' ? 1 : -1; g.pdir += this.press * dt; }
    else if (gk) { g.grabs.set(gk, (g.grabs.get(gk) ?? 0) + dt); this.curGrab = gk; }
    this.tuck += (0.5 - this.tuck) * Math.min(1, dt * 6);
    this.steerSm = -this.balance;
    this.pos.lerpVectors(r.a, r.b, Math.min(1, g.s / r.len));
    this.vel.copy(r.dir).multiplyScalar(g.v);
    this.normal.set(0, 1, 0);
    // Absprung von der Rail: halten und loslassen wie am Boden
    let ollie = false;
    if (inp.jump) this.charge = Math.min(1, this.charge + dt / 0.45);
    else { if (this.prevJump && this.charge > 0.05) ollie = true; this.charge = 0; }
    this.prevJump = inp.jump;
    if (Math.abs(this.balance) >= 1) {
      // runtergefallen: seitlich weg, kurzer Sturz
      const sd = Math.sign(this.balance);
      this.vel.x += -r.dir.z * sd * 2.5; this.vel.z += r.dir.x * sd * 2.5;
      this.endGrind(true, inp);
      this.crash('landing');
      return;
    }
    if (ollie || g.s >= r.len) {
      this.vel.y += ollie ? T.jumpBase + T.jumpCharge * this.charge * 0.6 + 1 : 1.2;
      this.endGrind(false, inp);
    }
  }

  private endGrind(bail: boolean, inp: Input) {
    const g = this.grind!;
    this.grind = null;
    this.grindCool = 0.35;
    let best: GrabHold | null = null;
    for (const [kind, time] of g.grabs) if (time >= 0.3 && (!best || time > best.time)) best = { kind, time };
    this.events.push({ type: 'grind', kind: g.r.kind, time: g.t, side: g.side, balance: 1 - g.worst, bail, grab: best, press: g.t > 0 ? g.press / g.t : 0, pressDir: Math.sign(g.pdir) });
    this.press = 0; this.curGrab = null;
    this.balance = 0;
    this.pos.y += 0.05;
    this.takeoff(inp);
    this.coyote = 0;
    if (g.side) this.heading = g.r.yaw; // aus dem Boardslide wieder geradeaus in die Luft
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
    this.endPress(); this.butterYaw = 0;
    this.grabs = []; this.curGrab = null;
    this.trickJump = false;
    this.pitchTarget = 0; this.etaT = 0; this.landEta = 1; this.prevFlipIn = inp.flip;
    // Tasten, die beim Absprung schon gedrückt sind, lösen keinen Trick aus (erst neu drücken)
    this.flipLock = inp.up || inp.down;
    this.spinLock = inp.steer !== 0; this.spinLockT = 0;
    // Kante verpasst? Kurz nach dem Abheben zählt Loslassen noch als Absprung
    this.coyote = 0.15;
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
    // gehaltene Lenkung vom Absprung sperrt Spins nur kurz, dann dreht sie wie neu gedrückt
    this.spinLockT += dt;
    if (inp.steer === 0 || this.spinLockT > 0.28) this.spinLock = false;
    const crashed = this.crashT > 0;
    if (this.coyote > 0) {
      this.coyote -= dt;
      if (inp.jump && !crashed) this.charge = Math.min(1, this.charge + dt / 0.45);
      else {
        if (this.prevJump && this.charge > 0.05 && !crashed) {
          this.vel.y = Math.max(this.vel.y, 0) + T.jumpBase + T.jumpCharge * this.charge * 0.9;
          this.coyote = 0;
        }
        this.charge = 0;
      }
      this.prevJump = inp.jump;
      if (this.coyote <= 0) this.charge = 0;
    }
    if (crashed) this.crashT -= dt;
    this.etaT -= dt;
    const flipIn = crashed ? 0 : inp.flip !== 0 ? inp.flip : this.flipLock ? 0 : (inp.up ? 1 : 0) - (inp.down ? 1 : 0);
    const spinIn = crashed || this.spinLock ? 0 : -inp.steer;
    // Flips: Tippen = ein ganzer Flip (nochmal tippen = Double). Tempo so, dass er vor der Landung fertig ist.
    if (this.etaT <= 0 || (flipIn !== 0 && flipIn !== this.prevFlipIn)) { this.landEta = this.timeToLand(); this.etaT = 0.05; }
    // nur annehmen, wenn die Zeit bis zur Landung für den ganzen Flip reicht (sonst wäre der Sturz sicher)
    const left = Math.abs(this.pitchTarget - this.airPitch) + Math.PI * 2;
    if (flipIn !== 0 && flipIn !== this.prevFlipIn && left / Math.max(0.01, this.landEta - 0.1) <= T.flipRate * 2.2 && left < Math.PI * 5) {
      const base = Math.round(this.airPitch / (Math.PI * 2)) * Math.PI * 2;
      this.pitchTarget = (Math.sign(this.pitchTarget - this.airPitch) === flipIn ? this.pitchTarget : base) + flipIn * Math.PI * 2;
    }
    this.prevFlipIn = flipIn;
    if (crashed) this.pitchTarget = this.airPitch;
    const rem = this.pitchTarget - this.airPitch;
    if (Math.abs(rem) > 1e-3) {
      const need = Math.abs(rem) / Math.max(0.18, this.landEta - 0.1);
      const rate = Math.min(T.flipRate * 2.2, Math.max(T.flipRate, need));
      this.airPitchVel = Math.sign(rem) * Math.min(rate, Math.abs(rem) / dt);
    } else { this.airPitchVel = 0; this.airPitch = this.pitchTarget; }
    // Spins: halten = drehen, loslassen = rastet auf die nächste halbe Drehung ein (in Drehrichtung)
    if (spinIn !== 0) this.airYawVel += (spinIn * T.spinRate - this.airYawVel) * Math.min(1, dt * 10);
    else {
      const dir = Math.sign(this.airYawVel), q = this.airYaw / Math.PI;
      const tgt = (dir === 0 ? Math.round(q) : dir > 0 ? (q - Math.floor(q) > 0.25 ? Math.ceil(q) : Math.floor(q)) : (Math.ceil(q) - q > 0.25 ? Math.floor(q) : Math.ceil(q))) * Math.PI;
      const want = Math.max(-T.spinRate, Math.min(T.spinRate, (tgt - this.airYaw) * 9));
      this.airYawVel += (want - this.airYawVel) * Math.min(1, dt * 14);
    }
    this.airYaw += this.airYawVel * dt;
    this.airPitch += this.airPitchVel * dt;
    if (!inp.jump) this.trickJump = true;           // erst loslassen, dann zählt Sprung als Grab
    const gk = crashed ? null : this.grabOf(inp);
    this.curGrab = gk;
    if (gk) {
      this.grabTime += dt;
      const last = this.grabs[this.grabs.length - 1];
      if (last && last.kind === gk) last.time += dt; else this.grabs.push({ kind: gk, time: dt });
    }
    this.tuck += ((gk ? 1 : 0.35) - this.tuck) * Math.min(1, dt * 8);

    this.pos.addScaledVector(this.vel, dt);
    const h = groundHeight(this.pos.x, this.pos.z);
    if (this.pos.y <= h) {
      this.pos.y = h;
      this.land();
    }
    this.treeCheck();
  }

  /** Grobe Restflugzeit: Flugbahn vorausrechnen, bis sie unter den Boden geht. */
  private timeToLand() {
    const g = this.tune.g;
    for (let t = 0.05; t < 4; t += 0.05) {
      const x = this.pos.x + this.vel.x * t, z = this.pos.z + this.vel.z * t;
      const y = this.pos.y + this.vel.y * t - 0.5 * g * t * t;
      if (y <= groundHeight(x, z)) return t;
    }
    return 4;
  }

  private land() {
    this.coyote = 0;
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
      type: 'land', spin, flips, flipDir: Math.sign(this.airPitch), grab: this.grabTime, grabs: this.grabs.filter((g) => g.time >= 0.2),
      air: this.airTime, quality, switchLand, impact, sketchy,
    });
    this.airYaw = 0; this.airPitch = 0; this.curGrab = null;
  }

  crash(reason: 'landing' | 'tree') {
    this.crashT = 1.0;
    this.vel.multiplyScalar(reason === 'tree' ? 0.15 : 0.45);
    if (reason === 'tree') this.vel.y = Math.max(this.vel.y, 0);
    this.boosting = false;
    // Luft-Drehung zurücksetzen, sonst steht der Fahrer nach dem Sturz schräg
    this.airYaw = 0; this.airPitch = 0; this.airYawVel = 0; this.airPitchVel = 0;
    this.grabTime = 0; this.spinLock = false; this.flipLock = false;
    this.press = 0; this.pressT = 0; this.butterYaw = 0; this.curGrab = null; this.grabs = [];
    this.events.push({ type: 'crash', reason });
  }

  /** Visuelle Ausrichtung des Fahrers. */
  orientation(out: THREE.Quaternion, alignSmooth: THREE.Vector3) {
    const qa = new THREE.Quaternion().setFromUnitVectors(UP, alignSmooth);
    const yawVis = this.heading + this.airYaw + this.butterYaw + this.skid * 1.15 * (this.steerSm >= 0 ? 1 : -1);
    const qy = new THREE.Quaternion().setFromAxisAngle(UP, yawVis);
    const qp = new THREE.Quaternion().setFromAxisAngle(this.tmp.set(1, 0, 0), this.airPitch + this.pressSm * 0.22);
    const lean = this.onGround && !this.crashed ? this.steerSm * Math.min(0.75, 0.15 + this.speed / 28) * (1 - this.skid * 0.6) : 0;
    const qr = new THREE.Quaternion().setFromAxisAngle(this.tmp.set(0, 0, 1), lean);
    return out.copy(qa).multiply(qy).multiply(qp).multiply(qr);
  }
}
