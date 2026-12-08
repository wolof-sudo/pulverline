// Effekte: Schneespray, Schneefall, Skispuren, Speed-Lines, Ton.
import * as THREE from 'three';
import { groundHeight } from './world';

// ---------- Schneespray (ein Partikelsystem für alles) ----------
export class Spray {
  readonly points: THREE.Points;
  private n = 1600;
  private pos: Float32Array; private vel: Float32Array; private life: Float32Array; private size: Float32Array;
  private head = 0;
  constructor() {
    this.pos = new Float32Array(this.n * 3);
    this.vel = new Float32Array(this.n * 3);
    this.life = new Float32Array(this.n);
    this.size = new Float32Array(this.n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('life', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('psize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 600 } },
      vertexShader: `attribute float life; attribute float psize; varying float vLife; uniform float uScale;
        void main(){ vLife = life; vec4 mv = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix*mv;
          gl_PointSize = life > 0. ? min(48.0, psize * uScale / -mv.z * (1.4 - life*0.4)) : 0.; }`,
      fragmentShader: `varying float vLife; void main(){ vec2 d = gl_PointCoord-0.5; float r = length(d);
          if(r>0.5) discard; float a = smoothstep(0.5,0.05,r) * min(vLife*2.5,1.) * 0.7;
          gl_FragColor = vec4(vec3(0.97,0.98,1.0), a); }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }
  setScale(h: number) { (this.points.material as THREE.ShaderMaterial).uniforms.uScale.value = h * 0.9; }
  emit(p: THREE.Vector3, v: THREE.Vector3, spread: number, count: number, size = 0.25) {
    for (let k = 0; k < count; k++) {
      const i = this.head; this.head = (this.head + 1) % this.n;
      this.pos[i * 3] = p.x + (Math.random() - 0.5) * 0.4;
      this.pos[i * 3 + 1] = p.y + Math.random() * 0.15;
      this.pos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 0.4;
      this.vel[i * 3] = v.x + (Math.random() - 0.5) * spread;
      this.vel[i * 3 + 1] = v.y + Math.random() * spread * 0.8;
      this.vel[i * 3 + 2] = v.z + (Math.random() - 0.5) * spread;
      this.life[i] = 0.4 + Math.random() * 0.5;
      this.size[i] = size * (0.6 + Math.random() * 0.9);
    }
  }
  update(dt: number) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 6 * dt;
      const k = Math.exp(-2.2 * dt);
      this.vel[i * 3] *= k; this.vel[i * 3 + 2] *= k;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.life.needsUpdate = true;
    g.attributes.psize.needsUpdate = true;
  }
}

// ---------- Schneefall um die Kamera ----------
export class Snowfall {
  readonly points: THREE.Points;
  private n = 2200; private box = 70;
  private pos: Float32Array; private seed: Float32Array;
  constructor() {
    this.pos = new Float32Array(this.n * 3);
    this.seed = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      this.pos[i * 3] = (Math.random() - 0.5) * this.box;
      this.pos[i * 3 + 1] = (Math.random() - 0.5) * this.box;
      this.pos[i * 3 + 2] = (Math.random() - 0.5) * this.box;
      this.seed[i] = Math.random() * 10;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.PointsMaterial({ color: 0xffffff, size: 0.09, transparent: true, opacity: 0.85, depthWrite: false });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
  }
  update(dt: number, cam: THREE.Vector3, t: number) {
    const b = this.box, h = b / 2;
    for (let i = 0; i < this.n; i++) {
      const s = this.seed[i];
      let x = this.pos[i * 3] + Math.sin(t * 0.7 + s) * 0.4 * dt;
      let y = this.pos[i * 3 + 1] - (0.9 + (s % 1) * 0.6) * dt;
      let z = this.pos[i * 3 + 2] + Math.cos(t * 0.5 + s) * 0.4 * dt;
      // relativ zur Kamera einwickeln
      x = ((((x - cam.x + h) % b) + b) % b) - h + cam.x;
      y = ((((y - cam.y + h) % b) + b) % b) - h + cam.y;
      z = ((((z - cam.z + h) % b) + b) % b) - h + cam.z;
      this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}

// ---------- Skispuren als Bänder auf dem Schnee ----------
class Ribbon {
  readonly mesh: THREE.Mesh;
  private max = 6000;
  private count = 0;
  private pos: Float32Array;
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastSide = new THREE.Vector3();
  constructor(mat: THREE.Material) {
    this.pos = new Float32Array(this.max * 2 * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    const idx = new Uint32Array((this.max - 1) * 6);
    for (let i = 0; i < this.max - 1; i++) {
      const a = i * 2;
      idx.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6);
    }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }
  clear() { this.count = 0; this.last.set(1e9, 0, 0); this.mesh.geometry.setDrawRange(0, 0); }
  /** width 0 = Lücke (z.B. in der Luft) */
  add(p: THREE.Vector3, side: THREE.Vector3, width: number) {
    if (p.distanceToSquared(this.last) < 0.36 && width > 0) return;
    if (this.count >= this.max) {
      // ältere Hälfte verwerfen
      const keep = this.max / 2;
      this.pos.copyWithin(0, (this.max - keep) * 6, this.max * 6);
      this.count = keep;
    }
    const i = this.count * 6;
    const y = groundHeight(p.x, p.z) + 0.035;
    const w = width / 2;
    this.pos[i] = p.x - side.x * w; this.pos[i + 1] = y; this.pos[i + 2] = p.z - side.z * w;
    this.pos[i + 3] = p.x + side.x * w; this.pos[i + 4] = y; this.pos[i + 5] = p.z + side.z * w;
    this.count++;
    this.last.copy(p); this.lastSide.copy(side);
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.setDrawRange(0, Math.max(0, (this.count - 1) * 6));
  }
}

export class Trails {
  readonly group = new THREE.Group();
  private l: Ribbon; private r: Ribbon;
  private wasGround = true;
  private tmpP = new THREE.Vector3(); private side = new THREE.Vector3();
  constructor() {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xa9bcd6, transparent: true, opacity: 0.42, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.l = new Ribbon(mat); this.r = new Ribbon(mat);
    this.group.add(this.l.mesh, this.r.mesh);
  }
  clear() { this.l.clear(); this.r.clear(); }
  update(pos: THREE.Vector3, yaw: number, onGround: boolean, skid: number) {
    const side = this.side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const off = 0.14;
    // beim Bremsen querstehende Ski: breite Rutschspur
    const w = onGround ? 0.08 + skid * 0.6 : 0;
    if (!onGround && !this.wasGround) return;
    for (const [rb, s] of [[this.l, -1], [this.r, 1]] as [Ribbon, number][]) {
      this.tmpP.copy(pos).addScaledVector(side, s * off * (1 - skid * 0.5));
      rb.add(this.tmpP, side, w);
    }
    this.wasGround = onGround;
  }
}

// ---------- Speed-Lines als 2D-Overlay ----------
export class SpeedLines {
  private ctx: CanvasRenderingContext2D;
  private lines: { a: number; r: number; v: number; len: number }[] = [];
  constructor(private cv: HTMLCanvasElement) { this.ctx = cv.getContext('2d')!; }
  update(dt: number, speedKmh: number, boost: boolean) {
    const { cv, ctx } = this;
    const w = (cv.width = cv.clientWidth), h = (cv.height = cv.clientHeight);
    ctx.clearRect(0, 0, w, h);
    const k = Math.max(0, Math.min(1, (speedKmh - 55) / 55)) + (boost ? 0.5 : 0);
    if (k <= 0) { this.lines.length = 0; return; }
    const want = Math.floor(k * 46);
    while (this.lines.length < want) this.lines.push({ a: Math.random() * Math.PI * 2, r: 0.35 + Math.random() * 0.4, v: 1.4 + Math.random() * 1.6, len: 0.08 + Math.random() * 0.14 });
    const cx = w / 2, cy = h * 0.45, R = Math.hypot(w, h) / 2;
    ctx.lineCap = 'round';
    for (const l of this.lines) {
      l.r += l.v * dt;
      if (l.r > 1.1) { l.r = 0.35 + Math.random() * 0.2; l.a = Math.random() * Math.PI * 2; }
      const x1 = cx + Math.cos(l.a) * l.r * R, y1 = cy + Math.sin(l.a) * l.r * R * 0.8;
      const x2 = cx + Math.cos(l.a) * (l.r + l.len) * R, y2 = cy + Math.sin(l.a) * (l.r + l.len) * R * 0.8;
      ctx.strokeStyle = boost ? `rgba(255,196,120,${0.35 * Math.min(1, k)})` : `rgba(255,255,255,${0.28 * Math.min(1, k)})`;
      ctx.lineWidth = 1.5 + l.len * 8;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
  }
}

// ---------- Ton (alles synthetisch, keine Dateien) ----------
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private windGain!: GainNode; private windFilter!: BiquadFilterNode;
  private carveGain!: GainNode;
  private noise!: AudioBuffer;
  muted = false;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      this.master = ctx.createGain(); this.master.gain.value = 0.7; this.master.connect(ctx.destination);
      const len = ctx.sampleRate * 2;
      this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      let b = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = b * 4 + w * 0.15; }
      const src = () => { const s = ctx.createBufferSource(); s.buffer = this.noise; s.loop = true; s.start(); return s; };
      this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass'; this.windFilter.Q.value = 0.6;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      src().connect(this.windFilter).connect(this.windGain).connect(this.master);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
      this.carveGain = ctx.createGain(); this.carveGain.gain.value = 0;
      src().connect(hp).connect(this.carveGain).connect(this.master);
    } catch { this.ctx = null; }
  }
  setMuted(m: boolean) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.7; }
  update(speed: number, carve: number, skid: number, onGround: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.min(1, speed / 32);
    this.windGain.gain.setTargetAtTime(0.02 + v * v * 0.5, t, 0.1);
    this.windFilter.frequency.setTargetAtTime(250 + v * 900, t, 0.1);
    const c = onGround ? Math.min(1, carve * 0.6 + skid) * (0.2 + v) : 0;
    this.carveGain.gain.setTargetAtTime(c * 0.35, t, 0.05);
  }
  thump(strength: number) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ctx.createGain(); g.gain.setValueAtTime(Math.min(1.2, 0.3 + strength), t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + 0.4);
  }
  /** Vorbeirauschen (knapp an jemandem vorbei), pan -1 links .. 1 rechts */
  whoosh(strength: number, pan = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2200, t + 0.12); f.frequency.exponentialRampToValueAtTime(400, t + 0.4);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(Math.min(0.9, 0.25 + strength * 0.5), t + 0.1); g.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan));
    s.connect(f).connect(g).connect(p).connect(this.master); s.start(t); s.stop(t + 0.5);
  }
  tone(freq: number, dur = 0.15, type: OscillatorType = 'sine', vol = 0.25, slideTo?: number) {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  gate(ok: boolean) { if (ok) { this.tone(880, 0.12); this.tone(1320, 0.18, 'sine', 0.15); } else this.tone(220, 0.25, 'square', 0.12, 160); }
  trick() { this.tone(660, 0.1, 'triangle', 0.2); setTimeout(() => this.tone(990, 0.16, 'triangle', 0.2), 70); }
  finish() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this.tone(f, 0.35, 'triangle', 0.2), i * 110)); }
}
