import * as THREE from 'three';
import { Skier, emptyInput, type Input } from './skier';
import { gates, pathX, pathYaw, FINISH_Z, START_Z, groundHeight, Z_MAX, X_MIN, X_MAX } from './world';
import {
  makeSky, makeLights, makeTerrain, makeTrees, makeRocks, makeMarkers, makeKickers, makeGates, makeArch,
  makeMountains, PALETTE, SUN_DIR,
} from './scenery';
import { RiderModel } from './rider';
import { Spray, Snowfall, Trails, SpeedLines, Sound } from './fx';
import { TrickScorer } from './tricks';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- Renderer & Szene ----------
const canvas = $<HTMLCanvasElement>('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(PALETTE.horizon, 140, 1100);
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 6000);
scene.add(makeSky());
const { sun } = makeLights(scene);
scene.add(makeTerrain(), makeTrees(), makeRocks(), makeMarkers(), makeKickers(), makeMountains());
const gateViews = makeGates();
gateViews.forEach((g) => scene.add(g.group));
scene.add(makeArch(START_Z, 'PULVERLINE', 'START', '#0d1b3d'));
scene.add(makeArch(FINISH_Z, 'ZIEL', 'PULVERLINE', '#ff6a2b'));

const spray = new Spray(); scene.add(spray.points);
const snow = new Snowfall(); scene.add(snow.points);
const trails = new Trails(); scene.add(trails.group);
const speedLines = new SpeedLines($<HTMLCanvasElement>('speed'));
const sound = new Sound();

const skier = new Skier();
const rider = new RiderModel(); scene.add(rider.root);
const ghostModel = new RiderModel(undefined, true); scene.add(ghostModel.root); ghostModel.root.visible = false;
const scorer = new TrickScorer();

// ---------- Qualität ----------
let quality: 'hoch' | 'niedrig' = 'hoch';
function applyQuality() {
  const pr = quality === 'hoch' ? Math.min(window.devicePixelRatio, 2) : Math.min(window.devicePixelRatio, 1) * 0.8;
  renderer.setPixelRatio(pr);
  renderer.shadowMap.enabled = quality === 'hoch';
  scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) m.needsUpdate = true; });
  snow.points.visible = quality === 'hoch';
  $('qualBtn').textContent = `Grafik: ${quality === 'hoch' ? 'Hoch' : 'Niedrig'}`;
  resize();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  spray.setScale(h * renderer.getPixelRatio());
}
window.addEventListener('resize', resize);

// ---------- Eingabe ----------
const keys = new Set<string>();
const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'ShiftLeft', 'ShiftRight'];
window.addEventListener('keydown', (e) => {
  if (GAME_KEYS.includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Enter') { if (state !== 'menu') startRace(); else { sound.start(); startRace(); } }
  if (e.code === 'KeyR' && (state === 'race' || state === 'done')) respawn();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyQ') { quality = quality === 'hoch' ? 'niedrig' : 'hoch'; applyQuality(); }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());
function readInput(): Input {
  const i = emptyInput();
  const k = (c: string) => keys.has(c);
  i.steer = (k('ArrowRight') || k('KeyD') ? 1 : 0) - (k('ArrowLeft') || k('KeyA') ? 1 : 0);
  i.up = k('ArrowUp') || k('KeyW');
  i.down = k('ArrowDown') || k('KeyS');
  i.jump = k('Space');
  i.shift = k('ShiftLeft') || k('ShiftRight') || k('KeyE');
  return i;
}

// ---------- Ghost / Bestzeit ----------
interface Ghost { time: number; splits: number[]; s: number[]; }
const GHOST_HZ = 20;
let ghost: Ghost | null = null;
try { const raw = localStorage.getItem('pulverline.ghost.v1'); if (raw) ghost = JSON.parse(raw); } catch { ghost = null; }
let rec: number[] = [];
let splits: number[] = [];

// ---------- Rennzustand ----------
type State = 'menu' | 'countdown' | 'race' | 'done';
let state: State = 'menu';
let raceT = 0, countT = 0, penalty = 0, gateIdx = 0, missed = 0, points = 0, maxV = 0, crashes = 0;
let lastGateZ = START_Z - 14;
let recT = 0;

function placeAtStart() {
  const z = START_Z - 14;
  skier.reset(pathX(z), z, pathYaw(z), 0);
  skier.boost = 0.35;
  camYaw = skier.heading;
  camPos.copy(skier.pos).add(new THREE.Vector3(-Math.sin(camYaw) * 7, 3, -Math.cos(camYaw) * 7));
  camY = skier.pos.y;
}
function startRace() {
  $('menu').classList.add('hide');
  $('results').classList.add('hide');
  $('hud').classList.add('on');
  placeAtStart();
  trails.clear(); scorer.reset();
  state = 'countdown'; countT = 3;
  raceT = 0; penalty = 0; gateIdx = 0; missed = 0; points = 0; maxV = 0; crashes = 0;
  lastGateZ = START_Z - 14; rec = []; splits = []; recT = 0;
  skier.frozen = true;
  gateViews.forEach((g) => g.group.visible = true);
  ghostModel.root.visible = !!ghost;
  $('tricks').innerHTML = '';
  updateBest();
}
function respawn() {
  const z = lastGateZ;
  const x = gateIdx > 0 ? gates[gateIdx - 1].x : pathX(z);
  skier.reset(x, z + 1, pathYaw(z), 10);
  trails.update(skier.pos, skier.heading, false, 0);
}
function finish() {
  state = 'done';
  const total = raceT + penalty;
  sound.finish();
  let pb = false;
  if (!ghost || total < ghost.time) {
    pb = true;
    ghost = { time: total, splits: splits.slice(), s: rec.map((v) => Math.round(v * 1000) / 1000) };
    try { localStorage.setItem('pulverline.ghost.v1', JSON.stringify(ghost)); } catch { /* egal */ }
  }
  $('rTime').textContent = fmt(total);
  $('rPb').textContent = pb ? 'Neue Bestzeit! Dein Geist fährt ab jetzt diese Linie.' : `Bestzeit ${fmt(ghost!.time)} (+${(total - ghost!.time).toFixed(2)} s)`;
  $('rRaw').textContent = fmt(raceT);
  $('rMiss').textContent = `${missed} (+${penalty.toFixed(0)} s)`;
  $('rPts').textContent = points.toLocaleString('de-CH');
  $('rMax').textContent = `${Math.round(maxV * 3.6)} km/h`;
  $('rCrash').textContent = `${crashes}`;
  setTimeout(() => { if (state === 'done') $('results').classList.remove('hide'); }, 1200);
  updateBest();
}
function fmt(t: number) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
function updateBest() { $('bestv').textContent = ghost ? fmt(ghost.time) : '–'; }

function toast(text: string, small = '', bad = false) {
  const d = document.createElement('div');
  d.className = 'trick' + (bad ? ' bad' : '');
  d.textContent = text;
  if (small) { const s = document.createElement('small'); s.textContent = small; d.appendChild(s); }
  const box = $('tricks');
  box.appendChild(d);
  while (box.children.length > 3) box.firstChild!.remove();
  setTimeout(() => d.remove(), 1700);
}
let splitTimer = 0;
function showSplit(text: string, good: boolean) {
  const el = $('split');
  el.textContent = text;
  el.style.color = good ? 'var(--ok)' : 'var(--bad)';
  el.classList.add('show');
  splitTimer = 1.6;
}

// ---------- Menü-Knöpfe ----------
$('startBtn').addEventListener('click', () => { sound.start(); startRace(); });
$('againBtn').addEventListener('click', () => { sound.start(); startRace(); });
$('qualBtn').addEventListener('click', () => { quality = quality === 'hoch' ? 'niedrig' : 'hoch'; applyQuality(); });
function toggleMute() { sound.setMuted(!sound.muted); $('muteBtn').textContent = `Ton: ${sound.muted ? 'Aus' : 'An'}`; }
$('muteBtn').addEventListener('click', toggleMute);
if (!matchMedia('(pointer: coarse)').matches) $('touchNote').textContent = 'Auch WASD geht. M = Ton, Q = Grafik.';

// ---------- Kamera ----------
let camYaw = 0, camY = 0, fov = 70, shake = 0;
const camPos = new THREE.Vector3();
const alignN = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

function updateCamera(dt: number, t: number) {
  const hsp = Math.hypot(skier.vel.x, skier.vel.z);
  const travelYaw = hsp > 2 ? Math.atan2(skier.vel.x, skier.vel.z) : skier.heading;
  let d = travelYaw - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  camYaw += d * Math.min(1, dt * (skier.onGround ? 3.2 : 1.2));
  // Höhe nachziehen lassen: Sprünge wirken grösser
  camY += (skier.pos.y - camY) * Math.min(1, dt * (skier.onGround ? 6 : 2.2));
  const v = skier.speed;
  const dist = 6.0 + Math.min(2.6, v * 0.08);
  const height = 2.3 + Math.min(1.2, v * 0.02);
  const want = tmpV.set(skier.pos.x - Math.sin(camYaw) * dist, camY + height, skier.pos.z - Math.cos(camYaw) * dist);
  const gh = groundHeight(want.x, want.z) + 1.2;
  if (want.y < gh) want.y = gh;
  camPos.lerp(want, Math.min(1, dt * 10));
  camera.position.copy(camPos);
  // Wackeln bei hohem Tempo
  shake = Math.max(0, (v - 20) / 15) * (skier.onGround ? 1 : 0.2) + (skier.boosting ? 0.6 : 0);
  if (shake > 0) {
    camera.position.x += (Math.sin(t * 43) + Math.sin(t * 71)) * 0.012 * shake;
    camera.position.y += (Math.sin(t * 57) + Math.sin(t * 89)) * 0.012 * shake;
  }
  const look = tmpV.set(skier.pos.x + Math.sin(camYaw) * 5, (skier.onGround ? skier.pos.y : camY * 0.5 + skier.pos.y * 0.5) + 1.1, skier.pos.z + Math.cos(camYaw) * 5);
  camera.lookAt(look);
  const wantFov = 68 + Math.max(0, Math.min(1, (v - 8) / 26)) * 20 + (skier.boosting ? 6 : 0);
  fov += (wantFov - fov) * Math.min(1, dt * 3);
  camera.fov = fov; camera.updateProjectionMatrix();
}

// ---------- Spielschleife ----------
const STEP = 1 / 120;
let acc = 0, last = performance.now(), time = 0;
let frameAvg = 16, slowFor = 0;
const sideV = new THREE.Vector3(), emitV = new THREE.Vector3(), emitP = new THREE.Vector3();

function handleEvents() {
  for (const e of skier.events) {
    if (e.type === 'land') {
      sound.thump(e.impact / 8);
      if (e.air > 0.35) spray.emit(skier.pos, emitV.set(0, 1.5, 0), 4, 40 + Math.round(e.impact * 6), 0.4);
      const r = scorer.score(e);
      if (r && state === 'race') {
        points += r.points;
        skier.boost = Math.min(1, skier.boost + r.points / 6000);
        toast(`${r.name}  +${r.points.toLocaleString('de-CH')}`, r.tags.join(' · '));
        sound.trick();
      } else if (r) toast(r.name, r.tags.join(' · '));
    } else if (e.type === 'crash') {
      if (state === 'race') crashes++;
      spray.emit(skier.pos, emitV.copy(skier.vel).multiplyScalar(0.3).setY(2), 5, 90, 0.5);
      sound.thump(0.9);
      toast(e.reason === 'tree' ? 'Baum!' : 'Sturz', 'gleich geht\'s weiter', true);
    }
  }
  skier.events.length = 0;
}

function raceLogic(dt: number, prevZ: number) {
  if (state === 'countdown') {
    const before = Math.ceil(countT);
    countT -= dt;
    const now = Math.ceil(countT);
    $('count').textContent = countT > 0 ? String(now) : 'LOS!';
    if (now !== before && countT > 0) sound.tone(520, 0.12, 'square', 0.12);
    if (countT <= 0 && skier.frozen) { skier.frozen = false; state = 'race'; sound.tone(1040, 0.3, 'square', 0.14); }
    return;
  }
  if (countT > -1) { countT -= dt; if (countT <= -0.8) $('count').textContent = ''; }
  if (state !== 'race') return;
  raceT += dt;
  const g = gates[gateIdx];
  if (g && prevZ < g.z && skier.pos.z >= g.z) {
    const ok = Math.abs(skier.pos.x - g.x) <= g.half;
    gateIdx++;
    lastGateZ = g.z;
    splits.push(raceT + penalty);
    gateViews[gateIdx - 1].group.visible = false;
    if (!ok) { missed++; penalty += 2; showSplit('Tor verpasst +2 s', false); }
    else if (ghost && ghost.splits[gateIdx - 1] !== undefined) {
      const dlt = raceT + penalty - ghost.splits[gateIdx - 1];
      showSplit(`${dlt <= 0 ? '−' : '+'}${Math.abs(dlt).toFixed(2)}`, dlt <= 0);
    }
    sound.gate(ok);
  }
  if (prevZ < FINISH_Z && skier.pos.z >= FINISH_Z) finish();
}

function recordGhost(dt: number) {
  if (state !== 'race') return;
  recT += dt;
  while (recT >= 1 / GHOST_HZ) {
    recT -= 1 / GHOST_HZ;
    const q = rider.root.quaternion;
    rec.push(skier.pos.x, skier.pos.y, skier.pos.z, q.x, q.y, q.z, q.w);
  }
}
const gq1 = new THREE.Quaternion(), gq2 = new THREE.Quaternion();
function updateGhost() {
  if (!ghost || !ghostModel.root.visible) return;
  const s = ghost.s, n = s.length / 7;
  const f = Math.max(0, state === 'countdown' ? 0 : raceT * GHOST_HZ);
  const i = Math.min(n - 2, Math.floor(f)), t = Math.min(1, f - i);
  if (i < 0 || n < 2) return;
  const a = i * 7, b = (i + 1) * 7;
  ghostModel.root.position.set(s[a] + (s[b] - s[a]) * t, s[a + 1] + (s[b + 1] - s[a + 1]) * t, s[a + 2] + (s[b + 2] - s[a + 2]) * t);
  gq1.set(s[a + 3], s[a + 4], s[a + 5], s[a + 6]); gq2.set(s[b + 3], s[b + 4], s[b + 5], s[b + 6]);
  ghostModel.root.quaternion.slerpQuaternions(gq1, gq2, t);
  ghostModel.pose(0.4, 0, 0, 0, time, 0);
}

let manual = false; // Tests steuern die Zeit selbst
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!manual) tick(dt, true);
}
function tick(dt: number, render: boolean) {
  time += dt;
  // automatisch runterschalten, wenn's ruckelt
  frameAvg += (dt * 1000 - frameAvg) * 0.05;
  if (quality === 'hoch' && state === 'race' && frameAvg > 24) { slowFor += dt; if (slowFor > 3) { quality = 'niedrig'; applyQuality(); toast('Grafik reduziert', 'Q schaltet zurück'); } }
  else slowFor = 0;

  const inp = state === 'menu' ? emptyInput() : readInput();
  if (state === 'done') { inp.down = skier.speed > 3; inp.shift = false; }
  acc += dt;
  const prevZ = skier.pos.z;
  while (acc >= STEP) { skier.step(STEP, inp); acc -= STEP; }
  handleEvents();
  raceLogic(dt, prevZ);
  if (skier.pos.z > Z_MAX - 15 || skier.pos.x < X_MIN + 10 || skier.pos.x > X_MAX - 10) respawn();
  maxV = Math.max(maxV, state === 'race' ? skier.speed : 0);

  // Fahrer ausrichten
  alignN.lerp(skier.onGround ? skier.normal : tmpV.set(0, 1, 0), Math.min(1, dt * 10)).normalize();
  skier.orientation(tmpQ, alignN);
  rider.root.position.copy(skier.pos);
  rider.root.quaternion.slerp(tmpQ, skier.onGround ? Math.min(1, dt * 18) : 1);
  rider.pose(skier.onGround ? Math.max(skier.tuck, skier.charge * 0.8) : skier.tuck * 0.6, !skier.onGround && inp.shift ? 1 : 0, skier.landSquash, skier.crashT, time, skier.steerSm);
  recordGhost(dt);
  updateGhost();

  // Effekte
  if (skier.onGround && skier.speed > 3 && !skier.frozen) {
    const amount = skier.carve * 0.8 + skier.skid * 1.2 + (skier.crashed ? 1 : 0);
    const n = Math.floor(amount * skier.speed * dt * 14 + Math.random());
    if (n > 0) {
      sideV.set(Math.cos(skier.heading), 0, -Math.sin(skier.heading)).multiplyScalar(-Math.sign(skier.steerSm || 1));
      emitV.copy(skier.vel).multiplyScalar(0.35).addScaledVector(sideV, 2 + skier.speed * 0.12).setY(1.5 + skier.speed * 0.05);
      emitP.copy(skier.pos).addScaledVector(skier.vel, 0.02);
      spray.emit(emitP, emitV, 1.6, n, 0.22 + skier.skid * 0.15);
    }
  }
  if (skier.boosting && Math.random() < 0.6) spray.emit(skier.pos, emitV.copy(skier.vel).multiplyScalar(-0.1).setY(1), 1, 2, 0.18);
  spray.update(dt);
  trails.update(skier.pos, skier.heading, skier.onGround && !skier.crashed && !skier.frozen, skier.skid);
  updateCamera(dt, time);
  snow.update(dt, camera.position, time);
  speedLines.update(dt, skier.speed * 3.6, skier.boosting);
  sound.update(skier.speed, skier.carve, skier.skid, skier.onGround);

  // Sonne folgt dem Fahrer, damit die Schattenkarte scharf bleibt
  sun.position.copy(skier.pos).addScaledVector(SUN_DIR, 150);
  sun.target.position.copy(skier.pos);

  // HUD
  $('time').textContent = fmt(state === 'race' || state === 'done' ? raceT + penalty : 0);
  $('sub').textContent = `Tor ${gateIdx}/${gates.length}${penalty > 0 ? ` · +${penalty.toFixed(0)} s` : ''}`;
  $('kmh').textContent = String(Math.round(skier.speed * 3.6));
  $('pts').textContent = points.toLocaleString('de-CH');
  $('boostfill').style.width = `${Math.round(skier.boost * 100)}%`;
  $('boostbox').classList.toggle('full', skier.boost > 0.98);
  const ch = $('charge');
  ch.style.opacity = skier.charge > 0.02 ? '1' : '0';
  (ch.firstElementChild as HTMLElement).style.width = `${skier.charge * 100}%`;
  if (splitTimer > 0) { splitTimer -= dt; if (splitTimer <= 0) $('split').classList.remove('show'); }

  if (render) renderer.render(scene, camera);
}

applyQuality();
placeAtStart();
requestAnimationFrame(frame);
// für automatisierte Tests
(window as unknown as { __pl: unknown }).__pl = {
  skier, keys, startRace,
  get state() { return state; },
  /** Testhilfe: Zeit in festen Schritten vorspulen, dann ein Bild rendern. */
  advance(sec: number, fn?: (s: Skier, k: Set<string>) => void) {
    manual = true;
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) { fn?.(skier, keys); tick(1 / 60, i === n - 1); }
  },
  resume() { manual = false; },
};
