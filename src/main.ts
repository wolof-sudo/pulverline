import { FLOWERS as _F, RINGS as _R, RADARS as _D } from './discover';
import * as THREE from 'three';
import { Skier, emptyInput, type GrabKind } from './skier';
import { lifts as worldLifts, rails, pistes, nearestPiste, LEVEL_COLOR, type Piste, gates, pathX, path2X, pathYaw, FINISH_Z, START_Z, groundHeight, Z_MAX, X_MIN, X_MAX, PIPE } from './world';
import { Discover, FLOWER_COINS, FLOWER_ALL, FLOWERS } from './discover';
const FLOWERS_N = FLOWERS.length;
import { makeMarkers, makeKickers, makeGates, makeArch, makePipe, type GateView } from './scenery';
import { Atmosphere, makeLamps, terrainMaterial, Terrain, makeFarMountains, Forest, makeRocks, updateTiles, SUN_DIR } from './stylized';
import { toonify, addOutlines } from './toon';
import { Post } from './post';
import { Controls, keyLabel, type Device } from './input';
import {
  ITEMS, item, loadProfile, saveProfile, tuningFor, CAREER, medalFor, unlocked, EGG_REWARD,
  type CareerEvent, type Item, type Slot,
} from './profile';
import { Tunnel } from './tunnel';
import { Lift, makeSigns } from './lift';
import { Minimap } from './minimap';
import { makeBuildings, updateWindows, addStations, type BuildingSet } from './buildings';
import { Npcs } from './npcs';
import { makeRails } from './park';
import { RiderModel, loadRiderParts } from './rider';
import { Thumbs } from './thumbs';
import { Spray, Snowfall, Trails, SpeedLines, Sound } from './fx';
import { TrickScorer, GRABS } from './tricks';
import { Online } from './online';
import { F_MENU, F_BOOST, F_LIFT, type ResultRow } from './net';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const hudCache = new Map<string, string>();
function setStyleW(id: string, v: string) {
  if (hudCache.get(id) === v) return;
  hudCache.set(id, v);
  $(id).style.width = v;
}
function setText(id: string, v: string) {
  if (hudCache.get(id) === v) return;
  hudCache.set(id, v);
  $(id).textContent = v;
}
const nf = (n: number) => Math.round(n).toLocaleString('de-CH');
function fmt(t: number) {
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

// Fehler sichtbar machen statt endlos im Ladebildschirm zu hängen
function showFatal(msg: string) {
  const t = document.getElementById('loadtxt');
  if (t && !document.getElementById('loading')!.classList.contains('done')) {
    t.textContent = msg;
    t.style.color = '#ffb3aa';
  }
}
window.addEventListener('error', (e) => showFatal(`Fehler beim Start: ${e.message}`));
window.addEventListener('unhandledrejection', (e) => showFatal(`Fehler beim Start: ${(e.reason && e.reason.message) || e.reason}`));
{
  const test = document.createElement('canvas');
  if (!(test.getContext('webgl2') || test.getContext('webgl'))) {
    showFatal('Dein Browser hat WebGL ausgeschaltet. Bitte Hardwarebeschleunigung aktivieren oder einen anderen Browser nehmen.');
  }
}

const isTouch = Controls.isTouchDevice();
document.body.classList.toggle('touch', isTouch);

// ---------- Renderer ----------
const canvas = $<HTMLCanvasElement>('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'default' });
renderer.info.autoReset = false;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 12000);

type Quality = 'niedrig' | 'mittel' | 'hoch';
const QUAL_KEY = 'pulverline.quality';
// Schwaches Gerät (wenig Speicher oder Kerne, z.B. ältere Handys): kleinere Sichtweite, weniger Bäume, Grafik Niedrig
const navInfo = navigator as Navigator & { deviceMemory?: number };
const weakDevice = (navInfo.deviceMemory ?? 8) <= 3 || (navigator.hardwareConcurrency ?? 8) <= 4 && isTouch;
let quality: Quality = (localStorage.getItem(QUAL_KEY) as Quality) || (weakDevice ? 'niedrig' : isTouch ? 'mittel' : 'hoch');
/** Dynamische Auflösung: wird kurz zu langsam, sinkt zuerst die Pixelzahl (bis 60 %), erst dann die Grafikstufe. */
let resScale = 1, fastFor = 0;
const QLABEL: Record<Quality, string> = { niedrig: 'Niedrig', mittel: 'Mittel', hoch: 'Hoch' };

// ---------- Spielstand ----------
const profile = loadProfile();
const controls = new Controls($('touch'));
const sound = new Sound();
const skier = new Skier();
const scorer = new TrickScorer();
let rider!: RiderModel;
let ghostModel!: RiderModel;
let post: Post;
let tunnel: Tunnel;
let lift: Lift;
const grindRecent: string[] = [];
// Kombo: Tricks, die innerhalb von COMBO_WIN Sekunden Bodenzeit aufeinander folgen, multiplizieren sich
const COMBO_WIN = 3;
let comboN = 0, comboT = 0;
const balEl = document.getElementById('bal')!, balDot = document.getElementById('balDot')!;
const allLifts: Lift[] = [];
let minimap: Minimap;
let discover!: Discover;
let promptKey = '';
let prevJumpLift = false;
let skipT = -1;
let gateViews: GateView[] = [];
let hemi: THREE.HemisphereLight, sun: THREE.DirectionalLight;
let snow: Snowfall, spray: Spray, trails: Trails;
const speedLines = new SpeedLines($<HTMLCanvasElement>('speed'));
let fogBase = 0.00026;
let atmos: Atmosphere;
const outlined: THREE.Object3D[] = [];
let farM: THREE.Mesh;
let houses: BuildingSet | null = null;
const treeHulls: THREE.Mesh[] = [];
const tileGroups: THREE.Object3D[] = [];
let forest: Forest;
let terrain: Terrain;
let tunnelHoles: THREE.Vector3[] = [];
let npcs: Npcs;
let online: Online;

// ---------- Laden ----------
async function init() {
  const bar = $('loadbar').firstElementChild as HTMLElement;
  const step = async (f: number, txt: string) => { bar.style.width = `${f}%`; $('loadtxt').textContent = txt; await new Promise((r) => setTimeout(r, 16)); };
  await loadRiderParts('./models/rider.glb');
  rider = new RiderModel();
  ghostModel = new RiderModel(undefined, true);
  ghostModel.root.visible = false;
  online = new Online({
    dress, me: () => ({ name: online.myName, eq: { ...profile.equipped } }),
    startRace: () => { if (paused) setPause(false); startRun(ONLINE_RACE); },
    results: (rows, final) => { if (state === 'done' && ev === ONLINE_RACE) showOnlineResults(rows, final); },
    note, inRace: () => ev === ONLINE_RACE && (state === 'countdown' || state === 'run'),
  });
  scene.add(online.group);
  await step(10, 'Baue den Berg …');
  atmos = new Atmosphere(scene);
  hemi = atmos.hemi; sun = atmos.sun;
  fogBase = (scene.fog as THREE.FogExp2).density;
  const tmat = terrainMaterial(true);
  const farMat = terrainMaterial(false, tmat);
  terrain = new Terrain(tmat, weakDevice ? 5 : isTouch ? 4 : 3.5, weakDevice ? 320 : isTouch ? 420 : 560);
  scene.add(terrain.group);
  await step(40, 'Setze Bäume und Felsen …');
  const far = makeFarMountains(farMat); farM = far;
  forest = new Forest(weakDevice ? 0.5 : isTouch ? 0.7 : 1, weakDevice ? 110 : isTouch ? 150 : 220, weakDevice ? 600 : isTouch ? 750 : 1000);
  const treesG = forest.group;
  const rocksM = makeRocks();
  scene.add(far, treesG, rocksM);
  try {
    houses = await makeBuildings('./models/buildings.glb');
    scene.add(houses.group); outlined.push(houses.group);
  } catch (e) { console.warn('Häuser nicht geladen', e); }
  const lamps = makeLamps();
  atmos.lamps = lamps.mat;
  scene.add(lamps.group);
  await step(70, 'Stecke die Tore …');
  const kickMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
  const markers = makeMarkers(), kickersG = makeKickers(kickMat);
  scene.add(markers, kickersG);
  gateViews = makeGates();
  gateViews.forEach((g) => scene.add(g.group));
  const arch1 = makeArch(START_Z, 'PULVERLINE', 'START', '#10233f'), arch2 = makeArch(FINISH_Z, 'ZIEL', 'PULVERLINE', '#d52b1e');
  const parkP = pistes.find((p) => p.id === 'park')!;
  const arch3 = makeArch(250, 'SNOWPARK', 'KICKER · RAILS · BOXEN', '#ff7a1a', parkP.x, parkP.half);
  const railsM = makeRails();
  const pipeM = makePipe(kickMat);
  const arch4 = makeArch(PIPE.z0 - 22, 'HALFPIPE', 'DROP IN · AIRS · SPINS', '#2f6fe0', parkP.x, parkP.half);
  scene.add(arch1, arch2, arch3, arch4, railsM, pipeM);
  outlined.push(arch3, arch4, railsM);
  outlined.push(treesG, rocksM, markers, arch1, arch2, lamps.group, ...gateViews.map((g) => g.group));

  tunnel = new Tunnel();
  scene.add(tunnel.group);
  const [h1, h2, h3] = tunnel.holes();
  tunnelHoles = [h1, h2, h3].map((h) => new THREE.Vector3(h.x, h.y, h.z));
  const u = tmat.userData.uniforms;
  u.uHole.value.copy(h1); u.uHole2.value.copy(h2); u.uHole3.value.copy(h3);
  tunnel.onTreasure = onTreasure;
  discover = new Discover(profile.found, profile.radar, {
    flower(f, n, all) {
      addCoins(FLOWER_COINS); runCoins += FLOWER_COINS;
      toast(`Edelweiss ${n}/${all}  +${FLOWER_COINS}`, f.hint, false, true);
      sound.tone(880, 0.12, 'triangle', 0.2, 1320); setTimeout(() => sound.tone(1320, 0.18, 'triangle', 0.18), 110);
      if (n === all) { addCoins(FLOWER_ALL); runCoins += FLOWER_ALL; setTimeout(() => toast(`Alle Edelweiss!  +${nf(FLOWER_ALL)}`, 'Du kennst den Berg', false, true), 1200); }
      saveProfile(profile);
    },
    radar(r, kmh) {
      const rec = profile.radar[r.id], v = Math.round(kmh);
      if (!rec || kmh > rec + 0.5) {
        const c = rec ? Math.min(300, 40 + Math.round((kmh - rec) * 8)) : 40;
        profile.radar[r.id] = kmh; addCoins(c); runCoins += c;
        toast(`Radar ${v} km/h  +${c}`, rec ? `Rekord ${r.name}, vorher ${Math.round(rec)}` : `Erster Rekord ${r.name}`, false, true);
        sound.tone(660, 0.1, 'square', 0.12, 990);
      } else note(`Radar ${r.name}: ${v} km/h · Rekord ${Math.round(rec)}`);
    },
    ring(r, hit, len) {
      skier.boost = Math.min(1, skier.boost + 0.12);
      if (skier.speed < 40) skier.vel.multiplyScalar(1.06);
      sound.tone(500 + hit * 90, 0.12, 'triangle', 0.16, 620 + hit * 90);
      camKickV += 0.6;
      if (hit === len) {
        skier.boost = 1; addCoins(100); runCoins += 100;
        toast('Ringkette komplett  +100', 'Boost voll', false, true);
      } else toast(`Ring ${hit}/${len}`, hit === 1 ? 'Alle in Folge = Bonus' : '');
    },
  });
  scene.add(discover.group);
  minimap = new Minimap($('minimap') as HTMLCanvasElement);
  window.addEventListener('resize', () => minimap.invalidate());
  lift = new Lift();
  allLifts.push(lift, ...worldLifts.slice(1).map((d) => new Lift(d)));
  for (const L of allLifts) {
    scene.add(L.group);
    if (houses) addStations(houses, L.stationSpots);
    outlined.push(L.group);
    if (L !== lift) L.onArrive = () => { toast('Bergstation', L.def.name.replace('Sesselbahn ', '')); camYaw = skier.heading; };
  }
  npcs = new Npcs(lift, isTouch ? { skiers: 5, riders: 5 } : { skiers: 7, riders: 8 });
  scene.add(npcs.group);
  const deck = makeLobbyDeck(); scene.add(deck); outlined.push(deck);
  {
    // Wegweiser zwischen den Pisten an der Abzweigung, Blick bergauf (Richtung -z)
    const fz = 150, fx = (pathX(fz) + path2X(fz)) / 2;
    const b = lift.board;
    scene.add(makeSigns({ x: fx, z: fz, yaw: Math.PI }, { x: b.x - 9, z: b.z - 22, yaw: Math.PI }));
  }
  lift.onArrive = () => { toast('Bergstation', 'Links: Waldabfahrt · Rechts: Pulverline'); camYaw = skier.heading; };
  tunnel.onExit = (where) => toast(where === 'right' ? 'Beim Wasserfall wieder draussen' : 'Zurück auf der Piste');

  spray = new Spray(); scene.add(spray.points);
  snow = new Snowfall(); scene.add(snow.points);
  trails = new Trails(); scene.add(trails.group);
  scene.add(rider.root, ghostModel.root);
  // gezeichneter Look: Toon-Licht überall, Umrisse an Objekten
  toonify(scene);
  // Fernberge ohne Umriss: am Rand des Spielbereichs schneidet ihre Hülle das Gelände und zieht lange schwarze Linien
  for (const o of outlined) addOutlines(o, 1);
  // Kicker: nur die blaue Kante umranden, sonst zieht der Umriss schwarze Linien über die Piste
  addOutlines(kickersG, 1, (m) => (m.geometry as THREE.BufferGeometry).type === 'BoxGeometry');
  addOutlines(tunnel.group, 1, (m) => !(m.geometry as THREE.BufferGeometry).type.startsWith('Tube'));
  addOutlines(rider.root, 1.2);
  // Umrisse ferner Baum-Kacheln abschalten (sieht man auf Distanz kaum, kostet aber viele Dreiecke)
  treesG.children.forEach((c) => c.children.forEach((h) => { if (h.userData.outline) treeHulls.push(h as THREE.Mesh); }));
  tileGroups.push(treesG, rocksM);
  rocksM.children.forEach((c) => c.children.forEach((h) => { if (h.userData.outline) treeHulls.push(h as THREE.Mesh); }));

  post = new Post(renderer, scene, camera);
  bar.style.width = '100%';
  applyQuality();
  applyGear();
  placeAtStart();
  terrain.update(camera.position, 99);
  terrain.update(skier.pos, 99);
  forest.update(camera.position, true);
  // Shader vorab kompilieren, damit das erste Bild nicht hängt
  renderer.compile(scene, camera);
  buildMenu();
  $('loading').classList.add('done');
  $('shell').classList.remove('hide');
  requestAnimationFrame(frame);
  const join = new URLSearchParams(location.search).get('join');
  if (join) { openPanel('pOnline'); ($('olCode') as HTMLInputElement).value = join; online.join(join); }
}

const flightN = new THREE.Vector3(0, 1, 0);
const _sr = new THREE.Vector3(), _su = new THREE.Vector3(), _sf = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
function applyQuality() {
  const dpr = window.devicePixelRatio || 1;
  const pr = quality === 'hoch' ? Math.min(dpr, 3) : quality === 'mittel' ? Math.min(dpr, 2) : Math.min(dpr, 1.25);
  renderer.setPixelRatio(Math.max(0.75, pr * resScale));
  const shadows = quality !== 'niedrig';
  if (renderer.shadowMap.enabled !== shadows) {
    renderer.shadowMap.enabled = shadows;
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
    });
  }
  const sz = quality === 'hoch' ? 4096 : 2048;
  if (sun.shadow.mapSize.x !== sz) {
    sun.shadow.mapSize.set(sz, sz);
    sun.shadow.map?.dispose(); sun.shadow.map = null;
  }
  post.enabled = quality !== 'niedrig';
  post.bloom.enabled = false;
  post.setSamples(quality === 'hoch' ? 4 : isTouch ? 2 : 4);
  snow.points.visible = quality !== 'niedrig';
  $('qualBtn').textContent = `Grafik: ${QLABEL[quality]}`;
  try { localStorage.setItem(QUAL_KEY, quality); } catch { /* egal */ }
  resize();
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  post?.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  spray?.setScale(h * renderer.getPixelRatio());
}
window.addEventListener('resize', resize);

// ---------- Ausrüstung ----------
/** Fahrerfigur nach Ausrüstung anziehen (Spiel und Shop-Bilder). */
function dress(m: RiderModel, eq: Record<Slot, string>) {
  const suit = item(eq.suit), gog = item(eq.goggles), gear = item(eq.gear);
  if (suit.colors) m.setColors(suit.colors);
  m.setGoggle(gog.lens!.color);
  m.setBoard(!!gear.board);
  m.setSkiLook(gear.ski?.color ?? null, gear.ski?.len ?? 1);
  m.setHat(item(eq.hat).hat ?? 'helmet');
  m.setPack(item(eq.pack).pack ?? 'none');
}
const thumbs = new Thumbs(dress);
function applyGear(over?: Partial<Record<Slot, string>>) {
  const eq = { ...profile.equipped, ...over };
  const gog = item(eq.goggles), gear = item(eq.gear);
  dress(rider, eq);
  const l = gog.lens!;
  post?.setLens(l.tint, l.contrast, l.sat);
  if (scene.fog) (scene.fog as THREE.FogExp2).density = fogBase * l.fog;
  if (tunnel) tunnel.glow.visible = !!l.reveal;
  if (!over) { skier.tune = tuningFor(profile); online?.net.sendEquip(); }
  $('gearMenu').textContent = gear.name;
}
function addCoins(n: number) {
  if (n <= 0) return;
  profile.coins += n;
  saveProfile(profile);
  const w = $('wallet');
  w.classList.remove('pop'); void w.offsetWidth; w.classList.add('pop');
  refreshCoins();
}
function refreshCoins() {
  $('coins').textContent = nf(profile.coins);
  $('coinsMenu').textContent = nf(profile.coins);
  $('coinsShop').textContent = nf(profile.coins);
}

// ---------- Zustand ----------
type State = 'menu' | 'countdown' | 'run' | 'done';
let state: State = 'menu';
let paused = false;
let ev: CareerEvent | null = null;   // null = Freies Fahren
let raceT = 0, countT = 0, penalty = 0, gateIdx = 0, missed = 0, points = 0, bestTrick = 0, maxV = 0, crashes = 0, runCoins = 0;
interface Ghost { time: number; splits: number[]; s: number[]; }
const GHOST_HZ = 20;
let ghost: Ghost | null = null;
let rec: number[] = [], splits: number[] = [], recT = 0;
let runCount = 0;
/** Online-Rennen: gleiche Strecke wie die erste Abfahrt, ohne Karriere-Wertung. */
const ONLINE_RACE: CareerEvent = { ...CAREER[0], id: 'online', name: 'Online-Rennen', desc: '' };
const timed = () => !!ev && (ev.kind === 'race' || ev.kind === 'gates');

function placeAtStart(slot = 0) {
  const z = START_Z - 14;
  // Online: nebeneinander starten statt ineinander
  const off = slot === 0 ? 0 : (slot % 2 ? 1 : -1) * Math.ceil(slot / 2) * 1.6;
  skier.reset(pathX(z) + off, z, pathYaw(z), 0);
  skier.boost = 0.35;
  camYaw = skier.heading;
  camPos.copy(skier.pos).add(new THREE.Vector3(-Math.sin(camYaw) * 7, 3, -Math.cos(camYaw) * 7));
  camY = skier.pos.y;
}

function startRun(e: CareerEvent | null) {
  sound.start();
  ev = e;
  closePanels();
  $('shell').classList.add('hide');
  $('results').classList.remove('open');
  $('hud').classList.add('on');
  $('touch').classList.add('play');
  if (tunnel.active) tunnel.cancel(skier);
  lift.cancel(skier); skipT = -1; $('fade').classList.remove('on');
  tunnel.treasureTaken = false;
  placeAtStart(e === ONLINE_RACE ? Math.max(0, online.net.players.findIndex((p) => p.id === online.net.myId)) : 0);
  if (e?.piste) { const p = pistes.find((q) => q.id === e.piste); if (p) travelTo(p, true); }
  $('againBtn').hidden = false;
  $('againBtn').textContent = 'Nochmal fahren';
  trails.clear(); scorer.reset(); grindRecent.length = 0; comboN = 0; comboT = 0; updateCombo();
  raceT = 0; penalty = 0; gateIdx = 0; missed = 0; points = 0; bestTrick = 0; maxV = 0; crashes = 0; runCoins = 0;
  discover?.reset();
  rec = []; splits = []; recT = 0;
  const showGates = !!e && e.gatePenalty > 0;
  gateViews.forEach((g) => (g.group.visible = showGates));
  ghost = timed() ? (profile.ghosts[e!.id] ?? null) : null;
  ghostModel.root.visible = !!ghost;
  $('tricks').innerHTML = '';
  $('evName').textContent = e ? e.name : '';
  $('nav').classList.toggle('racing', !!e);
  $('score').lastElementChild!.textContent = e?.kind === 'bigair' ? 'Bester Trick' : 'Trick-Punkte';
  const flipHint: Record<Device, string> = {
    keyboard: 'Flip: in der Luft einmal ↑ oder ↓ tippen, der Rest geht von selbst',
    gamepad: 'Flip: in der Luft einmal LB oder LT tippen, der Rest geht von selbst',
    touch: 'Flip: in der Luft einmal Front oder Back tippen, der Rest geht von selbst',
  };
  if (runCount++ < 3) note(flipHint[controls.device]);
  if (e) { state = 'countdown'; countT = 3; skier.frozen = true; }
  else { state = 'run'; countT = 0; skier.frozen = false; $('count').textContent = ''; }
}

function toMenu() {
  if (paused) setPause(false);
  if (ev === ONLINE_RACE && (state === 'run' || state === 'countdown')) online.net.finish(online.raceN, null, missed);
  state = 'menu';
  if (tunnel.active) tunnel.cancel(skier);
  lift.cancel(skier); skipT = -1; $('fade').classList.remove('on');
  $('hud').classList.remove('on');
  $('touch').classList.remove('play');
  $('results').classList.remove('open');
  $('shell').classList.remove('hide');
  ghostModel.root.visible = false;
  saveProfile(profile);
  buildCareer();
  menuT = 0;
}

// Pause: Spiel anhalten, Karte mit Weiter / Neu starten / Hauptmenü
function setPause(on: boolean) {
  if (on && (state === 'menu' || state === 'done')) return;
  paused = on;
  $('pause').classList.toggle('open', on);
  sound.update(0, 0, 0, true);
  $('restartBtn').hidden = ev === ONLINE_RACE;
  if (on) {
    $('pTime').textContent = ev ? `${ev.name}: ${fmt(raceT + penalty)}` : 'Freies Fahren';
    const miss = discover.missing();
    $('pFoundN').textContent = `Edelweiss ${FLOWERS_N - miss.length} von ${FLOWERS_N}`;
    $('pFoundHint').textContent = miss.length ? `Tipp: ${miss[(Math.random() * miss.length) | 0].hint}` : 'Alle gefunden. Stark.';
    renderTrickList();
    showTricks(!!ev);
    $('trickBtn').hidden = !!ev;
    ($('resumeBtn') as HTMLButtonElement).focus();
  }
  else { last = performance.now(); acc = 0; }
}

function showTricks(on: boolean) {
  $('pTricks').hidden = !on;
  $('pTravel').hidden = on || !!ev;
  $('trickBtn').setAttribute('aria-pressed', String(on));
  $('trickBtn').textContent = on ? 'Pisten zeigen' : 'Trick-Liste';
}
/** Trick-Liste für das gerade benutzte Gerät: Trick, Eingabe, Punkte. */
function renderTrickList() {
  const d = controls.device;
  const K = (...c: string[]) => c.map((x) => `<kbd>${x.length === 1 || x.startsWith('Key') ? keyLabel(x.length === 1 ? 'Key' + x : x) : x}</kbd>`).join(' ');
  const grab = (k: GrabKind, kb: string, pad: string, touch: string): [string, string, string] =>
    [GRABS[k].name, d === 'keyboard' ? kb : d === 'gamepad' ? pad : touch, `${nf(GRABS[k].pts)}+`];
  const rows: ([string, string, string] | string)[] = [
    'Grabs in der Luft (länger halten = mehr)',
    grab('safety', K('Shift'), 'RT', 'Boost halten'),
    grab('mute', `${K('KeyJ')} oder ${K('KeyX')}`, 'R-Stick links', 'Boost, nach links wischen'),
    grab('nose', `${K('KeyI')} oder ${K('KeyQ')}`, 'R-Stick hoch', 'Boost, nach oben wischen'),
    grab('tail', `${K('KeyK')} oder ${K('KeyZ')}`, 'R-Stick runter', 'Boost, nach unten wischen'),
    grab('japan', `${K('KeyL')} oder ${K('KeyC')}`, 'R-Stick rechts', 'Boost, nach rechts wischen'),
    grab('truck', `${K('KeyO')}, ${K('KeyF')} oder ${K('Space')}`, 'R3 oder A', 'Sprung in der Luft'),
    'Drehungen und Flips',
    ['Spin (halten, rastet beim Loslassen ein)', d === 'keyboard' ? `${K('←')} ${K('→')}` : d === 'gamepad' ? 'L-Stick' : 'Stick links/rechts', '300 bis 12\'000'],
    ['Front-/Backflip (tippen, 2× = Double)', d === 'keyboard' ? `${K('↑')} ${K('↓')} oder ${K('Bild ↑')} ${K('Bild ↓')}` : d === 'gamepad' ? 'LB, LT' : 'Front, Back', '1\'600'],
    ['Cork (Backflip + Spin)', 'beides gleichzeitig', '×1.3'],
    ['Rodeo (Frontflip + Spin)', 'beides gleichzeitig', '×1.3'],
    'Am Boden und im Park',
    ['Nose/Tail-Press', d === 'keyboard' ? 'Nose- oder Tail-Taste' : d === 'gamepad' ? 'R-Stick hoch/runter' : 'Boost, hoch/runter wischen', '350/s'],
    ['Butter 180/360', 'Press halten und lenken', '+400/+800'],
    ['50-50, Boardslide', 'auf Rail oder Box springen', '1\'200/s'],
    ['Grab auf der Rail', 'Grab halten', '×1.3+'],
    ['Press auf der Box', 'Nose/Tail halten', '×1.4'],
    'Kombo',
    ['Tricks aneinanderreihen', `innert ${COMBO_WIN} s Bodenzeit`, 'bis ×3'],
  ];
  const box = $('pTrickList'); box.innerHTML = '';
  for (const r of rows) {
    if (typeof r === 'string') { const g = document.createElement('div'); g.className = 'g'; g.textContent = r; box.append(g); continue; }
    const a = document.createElement('span'); a.textContent = r[0];
    const b = document.createElement('span'); b.className = 'k'; b.innerHTML = r[1];
    const c = document.createElement('span'); c.className = 'p'; c.textContent = r[2];
    box.append(a, b, c);
  }
  $('pTricksHead').textContent = `Tricks (${d === 'keyboard' ? 'Tastatur' : d === 'gamepad' ? 'Controller' : 'Touch'})`;
}

/** Schnellreise: oben an den Start einer Piste. */
function travelTo(p: Piste, quiet = false) {
  if (tunnel.active) tunnel.cancel(skier);
  lift.cancel(skier); skipT = -1; $('fade').classList.remove('on');
  const z = p.id === 'pulverline' ? START_Z - 14 : Math.max(p.z0 + 26, -20);
  skier.reset(p.x(z), z, Math.atan2(p.x(z + 1) - p.x(z - 1), 2), 0);
  camYaw = skier.heading;
  camPos.copy(skier.pos).add(tmpV.set(-Math.sin(camYaw) * 7, 3, -Math.cos(camYaw) * 7));
  camY = skier.pos.y;
  trails.update(skier.pos, skier.heading, false, 0);
  terrain.update(skier.pos, 99);
  if (!quiet) toast(p.name, LEVEL_NAME[p.level]);
}
const LEVEL_NAME: Record<Piste['level'], string> = { blue: 'Blaue Piste', red: 'Rote Piste', black: 'Schwarze Piste', park: 'Kicker, Rails und Boxen' };

function respawn() {
  if (state === 'menu') return;
  if (tunnel.active) tunnel.cancel(skier);
  lift.cancel(skier); skipT = -1; $('fade').classList.remove('on');
  if (!ev) {
    // freies Fahren: auf der nächsten Piste etwas weiter oben wieder hinstellen
    const near = nearestPiste(skier.pos.x, skier.pos.z).piste;
    const z = Math.min(near.z1 - 20, Math.max(START_Z - 14, near.z0 + 10, skier.pos.z - 12));
    skier.reset(near.x(z), z, Math.atan2(near.x(z + 1) - near.x(z - 1), 2), 8);
    trails.update(skier.pos, skier.heading, false, 0);
    return;
  }
  let i = gateIdx;
  if (!ev || ev.gatePenalty === 0) { i = 0; while (i < gates.length && gates[i].z < skier.pos.z) i++; }
  const z = i > 0 ? gates[i - 1].z : START_Z - 14;
  const x = i > 0 ? gates[i - 1].x : pathX(z);
  skier.reset(x, z + 1, pathYaw(z), 10);
  trails.update(skier.pos, skier.heading, false, 0);
}

function finish() {
  const e = ev!;
  state = 'done';
  sound.finish();
  const total = raceT + penalty;
  if (e === ONLINE_RACE) {
    online.net.finish(online.raceN, total, missed);
    addCoins(50); runCoins += 50;
    $('rTitle').textContent = e.name;
    $('rMain').textContent = fmt(total);
    showOnlineResults(online.results, online.resultsFinal);
    setTimeout(() => { if (state === 'done') { $('results').classList.add('open'); ($('againBtn').hidden ? $('backBtn') : $('againBtn')).focus(); } }, 1100);
    return;
  }
  const value = timed() ? total : e.kind === 'bigair' ? bestTrick : points;
  const medal = medalFor(e, value);
  const rec0 = profile.career[e.id] ?? {};
  const better = rec0.best === undefined || (timed() ? value < rec0.best : value > rec0.best);
  let prize = 0;
  if (medal > (rec0.medal ?? 0)) prize = e.reward[medal - 1] - (rec0.medal ? e.reward[rec0.medal - 1] : 0);
  profile.career[e.id] = { best: better ? value : rec0.best, medal: Math.max(medal, rec0.medal ?? 0) as 0 | 1 | 2 | 3 };
  if (timed() && (!ghost || total < ghost.time)) {
    profile.ghosts[e.id] = { time: total, splits: splits.slice(), s: rec.map((v) => Math.round(v * 1000) / 1000) };
  }
  const finishBonus = 50;
  addCoins(prize + finishBonus);
  runCoins += prize + finishBonus;
  saveProfile(profile);

  $('rTitle').textContent = e.name;
  $('rMain').textContent = timed() ? fmt(total) : `${nf(value)} Pkt`;
  const names = ['Keine Medaille', 'Bronze', 'Silber', 'Gold'];
  const cols = ['transparent', '#b07a43', '#a9b4c0', '#d9a400'];
  const goalV = e.medals[Math.min(2, medal)];
  const next = medal < 3 ? `Für ${names[medal + 1]}: ${timed() ? fmt(goalV) : nf(goalV) + ' Pkt'}` : '';
  $('rMedal').innerHTML = '';
  if (medal > 0) { const d = document.createElement('span'); d.className = 'disc'; d.style.background = cols[medal]; $('rMedal').append(d); }
  const txt = document.createElement('span');
  txt.textContent = medal > 0 ? `${names[medal]}${prize > 0 ? `. Preisgeld ${nf(prize)}` : ''}` : next;
  $('rMedal').append(txt);
  const rows: [string, string][] = [];
  if (timed()) {
    rows.push(['Fahrzeit', fmt(raceT)], ['Verpasste Tore', `${missed} (+${nf(penalty)} s)`]);
    rows.push(['Bestzeit', better ? 'Neu!' : fmt(rec0.best!)]);
  } else {
    rows.push(['Fahrzeit', fmt(raceT)], [e.kind === 'bigair' ? 'Trick-Punkte gesamt' : 'Bester Trick', nf(e.kind === 'bigair' ? points : bestTrick)]);
    rows.push(['Bestwert', better ? 'Neu!' : nf(rec0.best!)]);
  }
  if (medal > 0 && next) rows.push(['Nächstes Ziel', next.replace(/^Für /, '')]);
  rows.push(['Münzen verdient', nf(runCoins)], ['Top-Speed', `${Math.round(maxV * 3.6)} km/h`], ['Stürze', String(crashes)]);
  const tb = $('rRows'); tb.innerHTML = '';
  for (const [a, b] of rows) {
    const tr = document.createElement('tr');
    const td1 = document.createElement('td'), td2 = document.createElement('td');
    td1.textContent = a; td2.textContent = b; tr.append(td1, td2); tb.append(tr);
  }
  setTimeout(() => { if (state === 'done') { $('results').classList.add('open'); $('againBtn').focus(); } }, 1100);
}

/** Ergebnisliste eines Online-Rennens (wird live nachgeführt, bis alle im Ziel sind). */
function showOnlineResults(rows: ResultRow[], final: boolean) {
  const me = online.net.myId;
  const mine = rows.findIndex((r) => r.id === me);
  $('rMedal').textContent = final ? (mine >= 0 && rows[mine].time !== null ? `Platz ${mine + 1} von ${rows.length}` : 'Rennen beendet') : 'Warte auf die anderen …';
  const tb = $('rRows'); tb.innerHTML = '';
  rows.forEach((r, i) => {
    const tr = document.createElement('tr');
    const td1 = document.createElement('td'), td2 = document.createElement('td');
    td1.textContent = `${r.time !== null ? `${i + 1}. ` : ''}${r.name}`;
    td2.textContent = r.time !== null ? fmt(r.time) + (r.missed ? ` (${r.missed} Tore)` : '') : r.done ? 'nicht im Ziel' : 'fährt noch';
    if (r.id === me) { td1.className = td2.className = 'me'; }
    tr.append(td1, td2); tb.append(tr);
  });
  const again = $('againBtn');
  again.hidden = !online.net.isHost;
  again.textContent = 'Neues Rennen für alle';
}

function onTreasure() {
  if (!profile.egg) {
    profile.egg = true;
    addCoins(EGG_REWARD);
    runCoins += EGG_REWARD;
    toast(`Schatz gefunden  +${nf(EGG_REWARD)}`, 'Folge dem Stollen bis zum Ende', false, true);
    sound.finish();
  } else toast('Die Truhe ist leer', 'Du warst schon hier');
}

// ---------- Anzeigen ----------
function toast(text: string, small = '', bad = false, gold = false) {
  const d = document.createElement('div');
  d.className = 'trick' + (bad ? ' bad' : '') + (gold ? ' gold' : '');
  d.textContent = text;
  if (small) { const s = document.createElement('small'); s.textContent = small; d.appendChild(s); }
  const box = $('tricks');
  box.appendChild(d);
  while (box.children.length > 3) box.firstChild!.remove();
  setTimeout(() => d.remove(), gold ? 3000 : 1700);
}
function note(text: string) {
  const d = document.createElement('div');
  d.className = 'toast'; d.textContent = text;
  $('toasts').append(d);
  setTimeout(() => d.remove(), 3300);
}
let splitTimer = 0;
function showSplit(text: string, good: boolean) {
  const el = $('split');
  el.textContent = text;
  el.style.color = good ? '#7be3b0' : '#ffb3aa';
  el.classList.add('show');
  splitTimer = 1.6;
}

// ---------- Menü ----------
const panels = ['pCareer', 'pShop', 'pOnline', 'pCtrl'];
function openPanel(id: string) {
  panels.forEach((p) => $(p).classList.toggle('open', p === id));
  document.querySelectorAll('.mode').forEach((m) => m.classList.toggle('cur', (m as HTMLElement).dataset.panel === id));
  if (id === 'pShop') { shopSel = profile.equipped[shopSlot]; renderShop(); }
  if (id === 'pCareer') buildCareer();
  if (id === 'pCtrl') renderCtrl();
}
function closePanels() {
  const wasShop = $('pShop').classList.contains('open');
  panels.forEach((p) => $(p).classList.remove('open'));
  document.querySelectorAll('.mode').forEach((m) => m.classList.remove('cur'));
  if (wasShop) applyGear(); // Vorschau zurücksetzen
}

function buildMenu() {
  $('mCareer').dataset.panel = 'pCareer';
  $('mShop').dataset.panel = 'pShop';
  $('mOnline').dataset.panel = 'pOnline';
  $('mCareer').addEventListener('click', () => openPanel('pCareer'));
  $('mShop').addEventListener('click', () => openPanel('pShop'));
  $('mOnline').addEventListener('click', () => openPanel('pOnline'));
  $('ctrlBtn').addEventListener('click', () => openPanel('pCtrl'));
  $('mFree').addEventListener('click', () => startRun(null));
  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closePanels));
  $('qualBtn').addEventListener('click', () => {
    quality = quality === 'hoch' ? 'niedrig' : quality === 'niedrig' ? 'mittel' : 'hoch'; resScale = 1;
    applyQuality();
  });
  $('muteBtn').addEventListener('click', toggleMute);
  $('pausebtn').addEventListener('click', () => setPause(true));
  $('resumeBtn').addEventListener('click', () => setPause(false));
  $('trickBtn').addEventListener('click', () => showTricks(!!$('pTricks').hidden));
  $('restartBtn').addEventListener('click', () => { setPause(false); startRun(ev); });
  // Schnellreise-Knöpfe in Pisten-Nummern-Reihenfolge (die Nummer steht im Schild)
  for (const p of pistes) {
    const btn = document.createElement('button');
    btn.className = 'travel';
    const no = pistes.indexOf(p) + 1;
    btn.innerHTML = `<span class="sign" style="background:${LEVEL_COLOR[p.level]}${p.level === 'park' ? ';border-radius:8px' : ''}" aria-hidden="true">${no}</span><span></span><small></small>`;
    btn.querySelector('span:not(.sign)')!.textContent = p.name;
    btn.querySelector('small')!.textContent = ({ blue: 'Blau', red: 'Rot', black: 'Schwarz', park: 'Park' } as const)[p.level];
    btn.addEventListener('click', () => { setPause(false); travelTo(p); });
    $('pTravelList').append(btn);
  }
  $('quitBtn').addEventListener('click', toMenu);
  $('againBtn').addEventListener('click', () => { if (ev === ONLINE_RACE) { if (online.net.isHost) online.net.startRace(); } else startRun(ev); });
  $('backBtn').addEventListener('click', toMenu);
  document.querySelectorAll<HTMLElement>('#pShop [data-slot]').forEach((b) => b.addEventListener('click', () => {
    shopSlot = b.dataset.slot as Slot;
    document.querySelectorAll('#pShop [data-slot]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    shopSel = profile.equipped[shopSlot];
    applyGear();
    renderShop();
  }));
  $('dBuy').addEventListener('click', buyOrEquip);
  refreshCoins();
  buildCareer();
}
function toggleMute() {
  sound.setMuted(!sound.muted);
  $('muteBtn').textContent = sound.muted ? 'Ton aus' : 'Ton an';
}

/** Nächstes Karriere-Ziel: erstes offenes Event ohne Medaille, sonst das erste ohne Gold. */
function nextEvent(): number {
  const med = (i: number) => profile.career[CAREER[i].id]?.medal ?? 0;
  for (let i = 0; i < CAREER.length; i++) if (unlocked(profile, i) && med(i) === 0) return i;
  for (let i = 0; i < CAREER.length; i++) if (unlocked(profile, i) && med(i) < 3) return i;
  return -1;
}
function buildBib(n: number) {
  const bib = $('bib');
  bib.hidden = n < 0;
  if (n < 0) return;
  const e = CAREER[n], med: number = Math.min(2, profile.career[e.id]?.medal ?? 0);
  const t = e.kind === 'race' || e.kind === 'gates';
  const target = (e.medals as number[])[med] ?? 0;
  $('bibNo').textContent = String(n + 1);
  $('bibName').textContent = e.name;
  const g = $('bibGoal'); g.innerHTML = `<i style="background:${['#b07a43', '#a9b4c0', '#d9a400'][med]}"></i><span></span>`;
  g.querySelector('span')!.textContent = `${['Bronze', 'Silber', 'Gold'][med]} ${t ? `unter ${fmt(target)}` : `ab ${nf(target)} Pkt`}`;
  $('bibGo').onclick = () => startRun(e);
}
function buildCareer() {
  const list = $('evList'); list.innerHTML = '';
  const signs: Record<string, string> = { race: 'red', tricks: 'blue', gates: 'red', bigair: 'black' };
  const nx = nextEvent();
  buildBib(nx);
  ($('mCareer').querySelector('span:not(.sign)') as HTMLElement).textContent = `${CAREER.length} Events, Medaillen, Preisgeld.`;
  CAREER.forEach((e, i) => {
    const open = unlocked(profile, i);
    const b = document.createElement('button');
    b.className = 'ev' + (i === nx ? ' next' : ''); b.disabled = !open;
    const rec0 = profile.career[e.id];
    const med = rec0?.medal ?? 0;
    const t = e.kind === 'race' || e.kind === 'gates';
    const goal = (v: number) => (t ? fmt(v) : `${nf(v)} Pkt`);
    b.innerHTML = `<span class="sign ${signs[e.kind]}" aria-hidden="true">${i + 1}</span><b></b><span class="d"></span>
      <span class="m"><span class="medals"><i class="${med >= 1 ? 'b' : ''}"></i><i class="${med >= 2 ? 's' : ''}"></i><i class="${med >= 3 ? 'g' : ''}"></i></span><span class="goal"></span></span>`;
    b.querySelector('b')!.textContent = e.name;
    b.querySelector('.d')!.textContent = open ? e.desc : 'Hol Bronze im Event davor.';
    b.querySelector('.goal')!.textContent = med >= 3 ? `Best ${goal(rec0!.best!)}` : `Gold ${goal(e.medals[2])}`;
    b.setAttribute('aria-label', `${e.name}, ${['keine Medaille', 'Bronze', 'Silber', 'Gold'][med]}`);
    b.addEventListener('click', () => startRun(e));
    list.append(b);
  });
}

// ---------- Shop ----------
let shopSlot: Slot = 'gear';
let shopSel = profile.equipped.gear;
const STAT_ROWS: [string, (t: ReturnType<typeof tuningFor>) => number][] = [
  ['Tempo', (t) => 1 / t.drag],
  ['Kantengriff', (t) => t.gripCarve],
  ['Wendigkeit', (t) => t.turnSlow + t.turnFast],
  ['Spin', (t) => t.spinRate],
  ['Flip', (t) => t.flipRate],
  ['Landung', (t) => t.landTol],
  ['Tiefschnee', (t) => 2 - t.offDrag],
];
function tuneWith(id: string) { return tuningFor({ ...profile, equipped: { ...profile.equipped, gear: id } }); }
function swatch(it: Item) {
  if (it.colors) return [it.colors.jacket2 ?? it.colors.jacket, it.colors.jacket, it.colors.pants, it.colors.helmet];
  if (it.lens) return [it.lens.color, it.lens.color, 0x161a22];
  const map: Record<string, number[]> = {
    ski_allround: [0xff6a2b, 0xf4f4f4], ski_race: [0xd52b1e, 0x10233f], ski_twin: [0x1f5fbf, 0xd4ff2a],
    ski_powder: [0xf5f8fb, 0x8fa1b5, 0x1f5fbf], board_carve: [0x10233f, 0xff7a1a, 0x10233f],
    ski_slalom: [0xd52b1e, 0xf4f4f4], ski_downhill: [0x10233f, 0xd9a400], board_park: [0xff2fa0, 0x1fc8c0],
  };
  return map[it.id] ?? [0xcccccc];
}
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
function renderShop() {
  const rack = $('rack'); rack.innerHTML = '';
  for (const it of ITEMS.filter((i) => i.slot === shopSlot)) {
    const b = document.createElement('button');
    b.className = 'tag';
    b.setAttribute('aria-pressed', String(it.id === shopSel));
    const sw = document.createElement('span'); sw.className = 'sw';
    for (const c of swatch(it)) { const i = document.createElement('i'); i.style.background = hex(c); sw.append(i); }
    const pic = document.createElement('span'); pic.className = 'pic';
    pic.append(sw);
    thumbs.get(it, profile.equipped, (url) => {
      if (!url) return;
      const img = new Image(); img.src = url; img.alt = ''; img.decoding = 'async';
      pic.append(img); pic.classList.add('ready');
    });
    const name = document.createElement('b'); name.textContent = it.name;
    const st = document.createElement('span'); st.className = 'st';
    const owned = profile.owned.includes(it.id), eq = profile.equipped[it.slot] === it.id;
    st.textContent = eq ? 'Ausgerüstet' : owned ? 'Gekauft' : '';
    if (eq) st.classList.add('on');
    const price = document.createElement('span'); price.className = 'price';
    if (!owned) { price.innerHTML = '<span class="coin"></span>'; price.append(it.price ? nf(it.price) : 'Gratis'); }
    b.append(pic, name, st, price);
    b.addEventListener('click', () => {
      shopSel = it.id;
      applyGear({ [it.slot]: it.id });  // Vorschau am Fahrer
      renderShop();
    });
    rack.append(b);
  }
  renderDetail();
}
function renderDetail() {
  const it = item(shopSel);
  $('dDesc').textContent = it.desc;
  const btn = $<HTMLButtonElement>('dBuy');
  const owned = profile.owned.includes(it.id), eq = profile.equipped[it.slot] === it.id;
  btn.disabled = eq || (!owned && profile.coins < it.price);
  btn.textContent = eq ? 'Ausgerüstet' : owned ? 'Ausrüsten' : profile.coins >= it.price ? `Kaufen für ${nf(it.price)}` : `Noch ${nf(it.price - profile.coins)} Münzen`;
  const box = $('dStats'); box.innerHTML = '';
  // bar: [Wert, Vergleichswert] als Anteil 0..1 der Spannweite aller Ausrüstungen
  const row = (label: string, val: string, cls = '', bar?: [number, number]) => {
    const d = document.createElement('div'); d.className = 'stat' + (bar ? '' : ' solo');
    const a = document.createElement('span'); a.textContent = label;
    const b = document.createElement('span'); b.textContent = val; if (cls) b.className = cls;
    d.append(a);
    if (bar) {
      const t = document.createElement('span'); t.className = 'bar';
      const f = document.createElement('i'); f.style.width = `${Math.round(8 + bar[0] * 92)}%`;
      const u = document.createElement('u'); u.style.left = `${Math.round(8 + bar[1] * 92)}%`;
      t.append(f, u); d.append(t);
    }
    d.append(b); box.append(d);
  };
  if (it.slot === 'gear') {
    const now = tuneWith(profile.equipped.gear), cand = tuneWith(it.id);
    const all = ITEMS.filter((i) => i.slot === 'gear').map((i) => tuneWith(i.id));
    for (const [label, f] of STAT_ROWS) {
      const d = Math.round((f(cand) / f(now) - 1) * 100);
      const vs = all.map(f), lo = Math.min(...vs), hi = Math.max(...vs), k = (v: number) => (hi > lo ? (v - lo) / (hi - lo) : 0.5);
      row(label, d === 0 ? 'gleich' : `${d > 0 ? '+' : '−'}${Math.abs(d)} %`, d > 0 ? 'up' : d < 0 ? 'dn' : '', [k(f(cand)), k(f(now))]);
    }
  } else if (it.slot === 'goggles') {
    const cur = item(profile.equipped.goggles).lens!, l = it.lens!;
    const sight = Math.round((cur.fog / l.fog - 1) * 100), con = Math.round((l.contrast / cur.contrast - 1) * 100);
    row('Sichtweite', sight === 0 ? 'gleich' : `${sight > 0 ? '+' : '−'}${Math.abs(sight)} %`, sight > 0 ? 'up' : sight < 0 ? 'dn' : '');
    row('Kontrast', con === 0 ? 'gleich' : `${con > 0 ? '+' : '−'}${Math.abs(con)} %`, con > 0 ? 'up' : con < 0 ? 'dn' : '');
    if (l.reveal) row('Besonderes', '???', 'up');
  } else row('Fahrwerte', 'Nur Optik');
}
function buyOrEquip() {
  const it = item(shopSel);
  if (!profile.owned.includes(it.id)) {
    if (profile.coins < it.price) return;
    profile.coins -= it.price;
    profile.owned.push(it.id);
    refreshCoins();
    note(`${it.name} gekauft`);
  }
  profile.equipped[it.slot] = it.id;
  saveProfile(profile);
  applyGear();
  renderShop();
}

function renderCtrl() {
  const d: Record<Device, string> = {
    keyboard: 'Erkannt: Tastatur. Ein Controller wird automatisch übernommen, sobald du einen Knopf drückst.',
    touch: 'Erkannt: Touchscreen. Linker Daumen lenkt, rechts sind Sprung und Boost.',
    gamepad: 'Erkannt: Controller. Tastatur geht weiterhin.',
  };
  $('ctrlNow').textContent = d[controls.device];
}
controls.onDevice = (d) => { if ($('pCtrl').classList.contains('open')) renderCtrl(); if (d === 'gamepad') note('Controller verbunden'); };
controls.onButton = (b) => {
  if (b === 'respawn') respawn();
  else if (b === 'menu') { if (state === 'done') toMenu(); else if (state !== 'menu') setPause(!paused); }
  else if (b === 'start') { if (state === 'done') { if (ev !== ONLINE_RACE) startRun(ev); } else if (state === 'menu') startRun(null); }
};
// Tab gewechselt oder App im Hintergrund: automatisch pausieren statt blind weiterfahren
document.addEventListener('visibilitychange', () => { if (document.hidden && (state === 'run' || state === 'countdown') && !paused) setPause(true); });
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  if (e.code === 'Escape') {
    if (state === 'menu') closePanels();
    else if (state === 'done') toMenu();
    else setPause(!paused);
    return;
  }
  if (paused) return;
  if (e.code === 'Enter' && state === 'done' && ev !== ONLINE_RACE) startRun(ev);
  if (e.code === 'KeyR' && (state === 'run' || state === 'done')) respawn();
  if (e.code === 'KeyM') toggleMute();
});

// ---------- Kamera ----------
let camYaw = 0, camY = 0, fov = 70, menuT = 0;
const camPos = new THREE.Vector3();
const alignN = new THREE.Vector3(0, 1, 0);
const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

let camKick = 0, camKickV = 0, camRoll = 0; // Landung federt die Kamera, Kurven rollen sie leicht
let camOverride: number[] | null = null; // Tests: feste Kamera [px,py,pz,tx,ty,tz]
function updateCamera(dt: number, t: number) {
  if (camOverride) { const c = camOverride; camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); return; }
  if (state === 'menu') {
    // Lobby: der eigene Fahrer steht oben am Start, die Kamera schwebt langsam vor ihm
    menuT += dt;
    const T = tmpV.copy(rider.root.position); T.y += 0.95;
    const phi = Math.sin(menuT * 0.12) * 0.45 + 0.25;
    const dist = 4.4 + Math.sin(menuT * 0.07) * 0.3;
    camera.position.set(T.x + Math.sin(phi) * dist, T.y + 0.55 + Math.sin(menuT * 0.09) * 0.15, T.z - Math.cos(phi) * dist);
    camera.lookAt(T.x, T.y + 0.05, T.z);
    if (camera.fov !== 40) { camera.fov = 40; camera.updateProjectionMatrix(); }
    lobbyFrame();
    camPos.copy(camera.position);
    return;
  }
  if (lift.riding) {
    // hinter und etwas über dem Sessel, Blick bergauf
    camYaw = skier.heading;
    // seitlich nach aussen versetzt, damit das Seil nicht durchs Bild läuft
    const sx = -Math.cos(camYaw), sz = Math.sin(camYaw);
    const want = tmpV.set(skier.pos.x - Math.sin(camYaw) * 5.5 - sx * 2.2, skier.pos.y + 2.2, skier.pos.z - Math.cos(camYaw) * 5.5 - sz * 2.2);
    camPos.lerp(want, Math.min(1, dt * 4));
    camera.position.copy(camPos);
    camera.lookAt(skier.pos.x + Math.sin(camYaw) * 14, skier.pos.y + 1.2, skier.pos.z + Math.cos(camYaw) * 14);
    fov += (66 - fov) * Math.min(1, dt * 3);
    camera.fov = fovFor(fov); camera.updateProjectionMatrix();
    camY = skier.pos.y;
    return;
  }
  const hsp = Math.hypot(skier.vel.x, skier.vel.z);
  const travelYaw = hsp > 2 ? Math.atan2(skier.vel.x, skier.vel.z) : skier.heading;
  let d = travelYaw - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  const inT = tunnel.active;
  camYaw += d * Math.min(1, dt * (inT ? 6 : skier.onGround ? 3.2 : 1.2));
  camY += (skier.pos.y - camY) * Math.min(1, dt * (skier.onGround ? 6 : 2.2));
  const v = skier.speed;
  const dist = inT ? 3.6 : 6.0 + Math.min(2.6, v * 0.08);
  const height = inT ? 1.0 : 2.3 + Math.min(1.2, v * 0.02);
  const want = tmpV.set(skier.pos.x - Math.sin(camYaw) * dist, camY + height, skier.pos.z - Math.cos(camYaw) * dist);
  if (inT) tunnel.centerBehind(dist, 1.9, want);
  else {
    const gh = groundHeight(want.x, want.z) + 1.2;
    if (want.y < gh) want.y = gh;
  }
  camPos.lerp(want, Math.min(1, dt * (inT ? 14 : 10)));
  camera.position.copy(camPos);
  const shake = Math.max(0, (v - 20) / 15) * (skier.onGround ? 1 : 0.2) + (skier.boosting ? 0.6 : 0);
  if (shake > 0) {
    camera.position.x += (Math.sin(t * 43) + Math.sin(t * 71)) * 0.012 * shake;
    camera.position.y += (Math.sin(t * 57) + Math.sin(t * 89)) * 0.012 * shake;
  }
  camKickV += (-camKick * 140 - camKickV * 13) * Math.min(dt, 0.05);
  camKick += camKickV * Math.min(dt, 0.05);
  camera.position.y += camKick;
  const look = tmpV.set(skier.pos.x + Math.sin(camYaw) * 5, (skier.onGround ? skier.pos.y : camY * 0.5 + skier.pos.y * 0.5) + (inT ? 0.8 : 1.1), skier.pos.z + Math.cos(camYaw) * 5);
  camera.lookAt(look);
  const wantRoll = inT || !skier.onGround || skier.crashT > 0 ? 0 : -skier.steerSm * 0.055 * Math.min(1, v / 18);
  camRoll += (wantRoll - camRoll) * Math.min(1, dt * 4);
  camera.rotateZ(camRoll);
  const wantFov = 68 + Math.max(0, Math.min(1, (v - 8) / 26)) * 20 + (skier.boosting ? 6 : 0);
  fov += (wantFov - fov) * Math.min(1, dt * 3);
  camera.fov = fovFor(fov); camera.updateProjectionMatrix();
}
/** Hochformat: gleiche Breite im Bild wie quer, sonst sieht man am Handy hochkant nur einen Schlitz. */
function fovFor(f: number) {
  const a = camera.aspect;
  if (a >= 1.25) return f;
  const h = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(f) / 2) * 1.25);
  return Math.min(95, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(h / 2) / a)));
}

/** Fahrer in der Lobby in den freien Bereich zwischen Menü und offenem Fenster schieben. */
let lobbyOff = 0;
function lobbyFrame() {
  const W = window.innerWidth, H = window.innerHeight;
  let left = 0, right = W;
  if (W > 760) {
    left = $('side').getBoundingClientRect().right;
    const open = panels.map((p) => $(p)).find((el) => el.classList.contains('open'));
    if (open) right = Math.min(right, open.getBoundingClientRect().left);
  }
  const want = right - left > 160 ? (left + right) / 2 : W / 2;
  lobbyOff += (W / 2 - want - lobbyOff) * 0.12;
  camera.setViewOffset(W, H, lobbyOff, 0, W, H);
}
const LOBBY_Z = -24, LOBBY_X = pathX(LOBBY_Z) - 3;
let lobbyY = 0;
/** Holzpodest für die Lobby, damit der Fahrer eben steht. */
function makeLobbyDeck() {
  let top = -Infinity;
  for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) top = Math.max(top, groundHeight(LOBBY_X + dx, LOBBY_Z + dz));
  lobbyY = top + 0.25;
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a36 }), snowM = new THREE.MeshStandardMaterial({ color: 0xf4f8ff });
  const low = Math.min(groundHeight(LOBBY_X - 2, LOBBY_Z - 2), groundHeight(LOBBY_X + 2, LOBBY_Z + 2), groundHeight(LOBBY_X - 2, LOBBY_Z + 2), groundHeight(LOBBY_X + 2, LOBBY_Z - 2)) - 0.5;
  const h = lobbyY - low;
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.3, h, 10), wood); deck.position.set(LOBBY_X, low + h / 2 - 0.04, LOBBY_Z);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.05, 2.1, 0.08, 10), snowM); cap.position.set(LOBBY_X, lobbyY - 0.03, LOBBY_Z);
  deck.castShadow = deck.receiveShadow = cap.receiveShadow = true;
  g.add(deck, cap);
  return g;
}
function placeInLobby() {
  rider.root.position.set(LOBBY_X, lobbyY, LOBBY_Z);
  rider.root.quaternion.setFromAxisAngle(tmpV.set(0, 1, 0), Math.PI - 0.15);
}

// ---------- Spiel ----------
const STEP = 1 / 120;
let acc = 0, last = performance.now(), time = 0;
let frameAvg = 16, slowFor = 0;
const sideV = new THREE.Vector3(), emitV = new THREE.Vector3(), emitP = new THREE.Vector3();

let frameNo = 0;
const PROMPTS: Record<string, Record<Device, string>> = {
  board: { keyboard: '<kbd>E</kbd> In die Sesselbahn', gamepad: '<kbd>A</kbd> In die Sesselbahn', touch: '' },
  ride: { keyboard: '<kbd>Leertaste</kbd> Überspringen · <kbd>Shift</kbd> schneller', gamepad: '<kbd>A</kbd> Überspringen · <kbd>RT</kbd> schneller', touch: 'Sprung: überspringen · Boost: schneller' },
};
function updatePrompt() {
  const near = state === 'run' && !ev && !tunnel.active && !lift.riding && lift.canBoard(skier);
  const key = state === 'menu' ? '' : lift.riding ? 'ride' : near ? 'board' : '';
  const k2 = key + controls.device;
  if (k2 === promptKey) return;
  promptKey = k2;
  const el = $('prompt');
  const html = key ? PROMPTS[key][controls.device] : '';
  if (html) el.innerHTML = html;
  el.classList.toggle('on', !!html);
  $('tlift').classList.toggle('show', key === 'board' && controls.device === 'touch');
}

// Andere Skifahrer: knapp vorbei = Rauschen + etwas Boost, zu nah = Rempler
const npcNear: { m: unknown; pos: THREE.Vector3; d: number; id: number }[] = [];
// pro NPC in Reichweite: kleinster Abstand, Seite, schon gerempelt?
const npcTrack = new Map<number, { min: number; side: number; hit: boolean; seen: number }>();
function checkNpcs() {
  if (skier.crashT > 0) { npcTrack.clear(); return; }
  for (const n of npcs.nearby(skier.pos, 2.6, npcNear as never)) {
    let t = npcTrack.get(n.id);
    if (!t) npcTrack.set(n.id, (t = { min: 9, side: 0, hit: false, seen: time }));
    t.seen = time;
    const rx = Math.cos(skier.heading), rz = -Math.sin(skier.heading);
    t.side = Math.sign((n.pos.x - skier.pos.x) * -rx + (n.pos.z - skier.pos.z) * -rz);
    t.min = Math.min(t.min, n.d);
    if (n.d < 1.0 && !t.hit && skier.speed > 4) {
      t.hit = true;
      npcs.shove(n.id);
      skier.vel.multiplyScalar(0.8);
      skier.events.push({ type: 'bump' });
      camKickV -= 2.5;
      toast('Rempler!', 'Pass auf die anderen auf', true);
    }
  }
  // wer nicht mehr in Reichweite ist: knapp vorbei?
  for (const [id, t] of npcTrack) {
    if (t.seen === time) continue;
    npcTrack.delete(id);
    if (!t.hit && t.min < 2.2 && skier.speed > 8) {
      sound.whoosh(Math.min(1, skier.speed / 25), t.side * 0.7);
      skier.boost = Math.min(1, skier.boost + 0.05);
      note('Knapp vorbei');
    }
  }
}

function handleEvents() {
  for (const e of skier.events) {
    if (e.type === 'land') {
      sound.thump(e.impact / 8);
      camKickV -= Math.min(3.2, e.impact * 0.28);
      if (e.air > 0.35) spray.emit(skier.pos, emitV.set(0, 1.5, 0), 4, 40 + Math.round(e.impact * 6), 0.4);
      const r = scorer.score(e);
      if (r) award(r.name, r.points, r.tags);
    } else if (e.type === 'press') {
      const r = scorer.press(e.dir, e.time, e.spin);
      award(r.name, r.points, r.tags);
    } else if (e.type === 'crash') {
      if (state === 'run') crashes++;
      camKickV -= 3;
      spray.emit(skier.pos, emitV.copy(skier.vel).multiplyScalar(0.3).setY(2), 5, 90, 0.5);
      sound.thump(0.9);
      toast(e.reason === 'tree' ? 'Baum!' : 'Sturz', comboN > 1 ? `Kombo ×${comboN} verloren` : 'gleich geht\'s weiter', true);
      comboN = 0; comboT = 0; updateCombo();
    } else if (e.type === 'grind') {
      if (e.bail) { toast('Abgerutscht', 'Lenken hält die Balance', true); continue; }
      if (e.time < 0.25) continue;
      const pressed = e.kind === 'box' && e.press > 0.5;
      const name = pressed ? `${e.pressDir >= 0 ? 'Nose' : 'Tail'} Press Box`
        : `${e.side ? 'Boardslide' : '50-50'} ${e.kind === 'rail' ? 'Rail' : 'Box'}${e.grab ? ` mit ${GRABS[e.grab.kind].name}` : ''}`;
      const reps = grindRecent.filter((n) => n === name).length;
      grindRecent.push(name); if (grindRecent.length > 5) grindRecent.shift();
      const base = e.time * (e.kind === 'rail' ? 1200 : 800) * (e.side ? 1.5 : 1) * (0.7 + 0.6 * e.balance) * (pressed ? 1.4 : 1) * (e.grab ? 1.25 + GRABS[e.grab.kind].pts / 2000 : 1);
      const pts = Math.round(base * Math.pow(0.7, reps) / 10) * 10;
      const tags = [`${e.time.toFixed(1)} s`];
      if (e.balance > 0.6) tags.push('Ruhig');
      if (reps) tags.push(`Wiederholt ×${Math.pow(0.7, reps).toFixed(2)}`);
      award(name, pts, tags);
    } else if (e.type === 'bump') {
      sound.thump(0.5);
      spray.emit(skier.pos, emitV.set(0, 1.5, 0), 3, 25, 0.3);
    }
  }
  skier.events.length = 0;
}

/** Trick verbuchen: Kombo anwenden, Punkte, Boost, Münzen, Anzeige. */
function award(name: string, base: number, tags: string[]) {
  if (base <= 0) return;
  comboN = comboT > 0 ? comboN + 1 : 1;
  comboT = COMBO_WIN;
  const mult = Math.min(3, 1 + 0.25 * (comboN - 1));
  const pts = Math.round(base * mult / 10) * 10;
  if (comboN > 1) tags = [...tags, `Kombo ×${mult.toFixed(2).replace(/\.?0+$/, '')}`];
  updateCombo();
  if (state !== 'run') { toast(name, tags.join(' · ')); return; }
  points += pts;
  bestTrick = Math.max(bestTrick, pts);
  skier.boost = Math.min(1, skier.boost + pts / 6000);
  const c = Math.round(pts / 8);
  addCoins(c); runCoins += c;
  toast(`${name}  +${nf(pts)}`, [...tags, `${nf(c)} Münzen`].join(' · '));
  sound.trick();
}
function updateCombo() {
  const el = $('combo');
  el.classList.toggle('on', comboN > 1);
  el.textContent = comboN > 1 ? `Kombo ${comboN}` : '';
  el.style.setProperty('--t', String(Math.max(0, comboT / COMBO_WIN)));
}

function runLogic(dt: number, prevZ: number) {
  if (state === 'countdown') {
    const before = Math.ceil(countT);
    countT -= dt;
    const now = Math.ceil(countT);
    $('count').textContent = countT > 0 ? String(now) : 'Los!';
    if (now !== before && countT > 0) sound.tone(520, 0.12, 'square', 0.12);
    if (countT <= 0 && skier.frozen) { skier.frozen = false; state = 'run'; sound.tone(1040, 0.3, 'square', 0.14); }
    return;
  }
  if (countT > -1) { countT -= dt; if (countT <= -0.8) $('count').textContent = ''; }
  if (state !== 'run') return;
  raceT += dt;
  if (ev && ev.gatePenalty > 0) {
    const g = gates[gateIdx];
    if (g && prevZ < g.z && skier.pos.z >= g.z) {
      const ok = Math.abs(skier.pos.x - g.x) <= g.half && !tunnel.active;
      gateIdx++;
      splits.push(raceT + penalty);
      gateViews[gateIdx - 1].group.visible = false;
      if (!ok) { missed++; penalty += ev.gatePenalty; showSplit(`Tor verpasst +${ev.gatePenalty} s`, false); }
      else if (ghost && ghost.splits[gateIdx - 1] !== undefined) {
        const dlt = raceT + penalty - ghost.splits[gateIdx - 1];
        showSplit(`${dlt <= 0 ? '−' : '+'}${Math.abs(dlt).toFixed(2)}`, dlt <= 0);
      }
      sound.gate(ok);
    }
  }
  if (prevZ < FINISH_Z && skier.pos.z >= FINISH_Z) {
    if (ev) finish();
    else note('Ziel. Unten links wartet die Sesselbahn');
  }
}

function recordGhost(dt: number) {
  if (state !== 'run' || !timed()) return;
  recT += dt;
  while (recT >= 1 / GHOST_HZ) {
    recT -= 1 / GHOST_HZ;
    const q = rider.root.quaternion;
    rec.push(skier.pos.x, skier.pos.y, skier.pos.z, q.x, q.y, q.z, q.w);
  }
}
const myPose = [0, 0];
/** eigener Zustand fürs Netz */
function mySnap() {
  const p = rider.root.position, q = rider.root.quaternion;
  const r3 = (v: number) => Math.round(v * 1000) / 1000;
  const flags = (state === 'menu' ? F_MENU : 0) | (skier.boosting ? F_BOOST : 0) | (lift.riding ? F_LIFT : 0);
  return [r3(performance.now() / 1000), r3(p.x), r3(p.y), r3(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w),
    r3(myPose[0]), myPose[1], r3(skier.landSquash), r3(skier.crashT), r3(skier.steerSm), flags];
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
// Bildrate begrenzen: 60 fps im Spiel, 30 im Menü (spart Akku auf 120-Hz-Bildschirmen)
function frame(now: number) {
  requestAnimationFrame(frame);
  const minGap = state === 'menu' || state === 'done' ? 1000 / 30 : 1000 / 60;
  if (now - last < minGap - 2) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!manual) tick(dt, true);
}
function tick(dt: number, render: boolean) {
  if (paused) { controls.read(); if (render) post.render(scene, camera); return; }
  time += dt;
  frameAvg += (dt * 1000 - frameAvg) * 0.05;
  if (state === 'run' && !manual && frameAvg > 21) {
    slowFor += dt; fastFor = 0;
    if (slowFor > 1.5 && resScale > 0.62) { resScale = Math.max(0.6, resScale - 0.1); applyQuality(); slowFor = 0; frameAvg = 16; }
    else if (slowFor > 3 && quality !== 'niedrig') { quality = quality === 'hoch' ? 'mittel' : 'niedrig'; resScale = 0.8; applyQuality(); note(`Grafik auf ${QLABEL[quality]} gestellt, damit es flüssig läuft`); slowFor = 0; frameAvg = 16; }
  } else if (state === 'run' && !manual && frameAvg < 17.5 && resScale < 1) {
    // läuft wieder locker: Schärfe langsam zurückholen
    fastFor += dt; slowFor = 0;
    if (fastFor > 6) { resScale = Math.min(1, resScale + 0.1); applyQuality(); fastFor = 0; }
  } else { slowFor = 0; fastFor = 0; }

  const inp = state === 'menu' ? emptyInput() : controls.read();
  if (state === 'menu') controls.read(); // Controller-Knöpfe auch im Menü
  if (state === 'done') { inp.down = skier.speed > 3; inp.shift = false; inp.steer = 0; inp.jump = false; }
  acc += dt;
  const prevZ = skier.pos.z;
  if (state !== 'menu' && lift.riding) {
    acc = 0;
    // Leertaste: Fahrt überspringen (kurz abblenden)
    if (inp.jump && !prevJumpLift && skipT < 0) { $('fade').classList.add('on'); skipT = 0.18; }
    prevJumpLift = inp.jump;
    if (skipT >= 0) {
      skipT -= dt;
      if (skipT < 0) { lift.skip(skier); $('fade').classList.remove('on'); }
    }
    lift.update(dt, skier, inp);
  } else if (state !== 'menu') {
    while (acc >= STEP) {
      if (tunnel.active) tunnel.update(STEP, skier, inp, time);
      else { skier.step(STEP, inp); tunnel.tryEnter(skier); }
      acc -= STEP;
    }
    // die nächste Talstation ist die aktive Bahn
    let bd = Infinity;
    for (const L of allLifts) { const d = Math.hypot(skier.pos.x - L.board.x, skier.pos.z - L.board.z); if (d < bd) { bd = d; lift = L; } }
    if (state === 'run' && !ev && !tunnel.active && lift.canBoard(skier) && inp.use) {
      lift.start(skier);
      prevJumpLift = true;
      trails.update(skier.pos, skier.heading, false, 0);
    }
  } else { acc = 0; }
  for (const L of allLifts) if (L !== lift || !L.riding) L.update(dt, null, null);
  if (!tunnel.active) tunnel.update(dt, skier, inp, time); // Wasserfall, Licht ausblenden
  handleEvents();
  discover.update(dt, time, skier.pos, skier.speed, state === 'run' && !lift.riding && !tunnel.active && skier.crashT <= 0);
  runLogic(dt, prevZ);
  updatePrompt();
  {
    const on = !!skier.grind && state !== 'menu';
    balEl.classList.toggle('on', on);
    if (on) balDot.style.transform = `translateX(${(-skier.balance * 70).toFixed(1)}px)`;
  }
  if (state !== 'menu' && (frameNo++ & 1) === 0) minimap.draw(skier.pos.x, skier.pos.z, skier.heading, null, online.others());
  if (state !== 'menu' && !tunnel.active && (skier.pos.z > Z_MAX - 15 || skier.pos.x < X_MIN + 10 || skier.pos.x > X_MAX - 10)) {
    if (!ev && skier.pos.z > Z_MAX - 15) { placeAtStart(); skier.speed = 0; note('Zurück am Start'); }
    else respawn();
  }
  if (state === 'run') maxV = Math.max(maxV, skier.speed);

  // Fahrer
  // in der Luft parallel zur Flugbahn bleiben statt aufzurichten: sonst kippt der Fahrer
  // beim Absprung nach hinten und landet mit den Skispitzen im Schnee
  if (skier.onGround) alignN.lerp(skier.normal, Math.min(1, dt * 10)).normalize();
  else {
    const v = tmpV.copy(skier.vel); const l = v.length();
    if (l > 1) { v.divideScalar(l); const vy = Math.max(-0.6, Math.min(0.6, v.y)); flightN.set(-v.x * vy, 1 - vy * vy, -v.z * vy).normalize(); }
    else flightN.set(0, 1, 0);
    alignN.lerp(flightN, Math.min(1, dt * 4)).normalize();
  }
  if (state === 'menu') {
    // Lobby: ruhig stehen, leicht wippen
    placeInLobby();
    rider.pose(0.08 + Math.sin(time * 1.3) * 0.04, 0, 0, 0, time, Math.sin(time * 0.5) * 0.15);
    rider.flicker(time, 0.4);
  } else {
    skier.orientation(tmpQ, alignN);
    rider.root.position.copy(skier.pos);
    rider.root.quaternion.slerp(tmpQ, skier.onGround ? Math.min(1, dt * 12) : 1);
    myPose[0] = lift.riding ? 1 : skier.onGround ? Math.max(skier.tuck, skier.charge * 0.8) : skier.tuck * 0.6;
    myPose[1] = skier.curGrab ? 1 : 0;
    rider.pose(myPose[0], myPose[1], skier.landSquash, skier.crashT, time, skier.steerSm, skier.curGrab ?? 'safety', skier.pressSm);
    rider.flicker(time, skier.boosting ? 1.3 : 0.35);
  }
  rider.root.visible = true;
  if (state !== 'menu' && camera.view?.enabled) { camera.clearViewOffset(); lobbyOff = 0; }
  recordGhost(dt);
  updateGhost();
  online.update(dt, time, mySnap);

  // Effekte
  if (skier.onGround && skier.speed > 3 && !skier.frozen && !tunnel.active && state !== 'menu') {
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
  trails.update(skier.pos, skier.heading, skier.onGround && !skier.crashed && !skier.frozen && !tunnel.active && state !== 'menu', skier.skid);
  updateCamera(dt, time);
  npcs.update(dt, time, camera.position);
  if (state === 'run' && !lift.riding && !tunnel.active) checkNpcs();
  // Stollen liegt unter der Erde: nur zeichnen, wenn man drin ist oder nah an einem Eingang (spart ~120 Draw Calls)
  if ((frameNo & 7) === 0) tunnel.group.visible = tunnel.active || tunnelHoles.some((h) => h.distanceToSquared(camera.position) < 140 * 140);
  terrain.update(camera.position, 1);
  forest.update(camera.position);
  // ferne Baum- und Felskacheln ganz weglassen (die grosse Karte hat über 15'000 Bäume)
  if ((frameNo & 7) === 4) {
    updateTiles(tileGroups[1], camera.position, 0, isTouch ? 350 : 500);
  }
  if ((frameNo & 7) === 0) for (const h of treeHulls) {
    const bs = (h.parent as THREE.InstancedMesh).boundingSphere;
    h.visible = !!bs && bs.center.distanceTo(camera.position) - bs.radius < 240;
  }
  snow.points.visible = quality !== 'niedrig' && tunnel.darkness < 0.5;
  snow.update(dt, camera.position, time);
  speedLines.update(dt, state === 'menu' ? 0 : skier.speed * 3.6, skier.boosting);
  sound.update(state === 'menu' ? 0 : skier.speed, skier.carve, skier.skid, skier.onGround);

  // Licht: Sonne folgt dem Fahrer (scharfe Schatten), im Stollen wird's dunkel
  const focus = state === 'menu' ? rider.root.position : skier.pos;
  // auf Schatten-Texel einrasten: sonst flimmern Schattenkanten bei jeder Bewegung
  {
    const texel = (sun.shadow.camera.right - sun.shadow.camera.left) / sun.shadow.mapSize.x;
    _sr.crossVectors(_up, SUN_DIR).normalize(); _su.crossVectors(SUN_DIR, _sr);
    const a = Math.round(focus.dot(_sr) / texel) * texel, b = Math.round(focus.dot(_su) / texel) * texel, c = focus.dot(SUN_DIR);
    _sf.copy(_sr).multiplyScalar(a).addScaledVector(_su, b).addScaledVector(SUN_DIR, c);
  }
  sun.position.copy(_sf).addScaledVector(SUN_DIR, 150);
  sun.target.position.copy(_sf);
  const dk = tunnel.darkness;
  atmos.update(dt);
  if (houses) updateWindows(houses, atmos.night);
  sun.intensity *= 1 - dk * 0.97;
  hemi.intensity *= 1 - dk * 0.9;
  post.grade.uniforms.uDark.value = dk;

  // HUD
  if (state !== 'menu') {
    const tShow = state === 'run' || state === 'done' ? raceT + penalty : 0;
    setText('time', fmt(tShow));
    if (ev) setText('sub', ev.gatePenalty > 0 ? `Tor ${gateIdx}/${gates.length}${penalty > 0 ? `, +${nf(penalty)} s` : ''}`
      : ev.kind === 'bigair' ? `Gold ab ${nf(ev.medals[2])}` : `Gold ab ${nf(ev.medals[2])} Pkt`);
    setText('kmh', String(Math.round(skier.speed * 3.6)));
    setText('pts', nf(ev?.kind === 'bigair' ? bestTrick : points));
    setStyleW('boostfill', `${Math.round(skier.boost * 100)}%`);
    $('boostbox').classList.toggle('full', skier.boost > 0.98);
    setText('boostlbl', skier.boost > 0.98 ? 'Boost voll' : 'Boost lädt mit Tricks');
    const chOn = skier.charge > 0.02;
    if (hudCache.get('chOn') !== String(chOn)) { hudCache.set('chOn', String(chOn)); $('charge').style.opacity = chOn ? '1' : '0'; }
    if (chOn) ($('charge').firstElementChild as HTMLElement).style.width = `${Math.round(skier.charge * 100)}%`;
    if (comboT > 0 && skier.onGround && !skier.grind && !skier.press) {
      comboT -= dt;
      if (comboT <= 0) { comboN = 0; comboT = 0; updateCombo(); } else $('combo').style.setProperty('--t', String(comboT / COMBO_WIN));
    }
    if (splitTimer > 0) { splitTimer -= dt; if (splitTimer <= 0) $('split').classList.remove('show'); }
  }

  if (render) { renderer.info.reset(); post.render(scene, camera); }
}

init().catch((e) => { console.error(e); showFatal(`Fehler beim Start: ${e?.message ?? e}`); });

// für automatisierte Tests
(window as unknown as { __pl: unknown }).__pl = {
  skier, profile, controls, rails, pistes, travelTo, terrain: () => terrain, ground: groundHeight,
  get keys() { return controls.keys; },
  get tunnel() { return tunnel; },
  get lift() { return lift; },
  get scene() { return scene; },
  get far() { return farM; },
  riderQuat: () => rider.root.quaternion.toArray(),
  riderRoot: () => rider.root.position.clone(),
  camPos: () => camera.position.toArray(),
  get atmos() { return atmos; },
  get state() { return state; },
  get paused() { return paused; },
  debugCam(c: number[] | null) { camOverride = c; },
  get npcs() { return npcs; },
  get discover() { return discover; }, disc: { F: _F, R: _R, D: _D },
  get online() { return online; },
  finishZ: FINISH_Z, pathX,
  info: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries }),
  setPause,
  get ready() { return !!tunnel; },
  startRun: (i: number | null) => startRun(i === null ? null : CAREER[i]),
  openPanel, toMenu,
  setQuality(q: Quality) { quality = q; applyQuality(); },
  advance(sec: number, fn?: (s: Skier, k: Set<string>) => void) {
    manual = true;
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) { fn?.(skier, controls.keys); tick(1 / 60, i === n - 1); }
  },
  resume() { manual = false; },
};
