// Stilisierter Low-Poly-Look: klare Flächen (Flat Shading), Vertex-Farben statt Texturen,
// weiches Licht, Verlaufs-Himmel. Lädt nichts nach, ist scharf auf jeder Auflösung und schont die GPU.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { gradientMap, softGradient } from './toon';
import { addFogUniforms, fogUniforms } from './aerial';
import { X_MIN, X_MAX, Z_MIN, Z_MAX, baseHeight, pistes, nearestPiste, trees, rocks, rng } from './world';

export const SUN_DIR = new THREE.Vector3(-0.42, 0.72, 0.55).normalize(); // wird vom Tageslauf laufend gesetzt
export const SKY = { top: new THREE.Color(0x2b86f0), horizon: new THREE.Color(0xbfe4ff), fog: new THREE.Color(0xcfe6fa) };
const C = {
  powder: new THREE.Color(0xffffff),
  piste: new THREE.Color(0xf4f8ff),
  piste2: new THREE.Color(0xf4f8ff),
  shadeSnow: new THREE.Color(0xf2f6fd),
  rock: new THREE.Color(0x8e8188),
  rock2: new THREE.Color(0x726f84),
  rockTop: new THREE.Color(0xa69aa0),
  tree: new THREE.Color(0x23874f),
  tree2: new THREE.Color(0x3aa45c),
  trunk: new THREE.Color(0x7a4b2a),
};

// ---------- Tageslauf ----------
interface Key { p: number; top: number; hor: number; fog: number; sun: number; sunI: number; sky: number; gnd: number; hemiI: number; elev: number; }
// p: 0 Sonnenaufgang, 0.25 Mittag, 0.5 Sonnenuntergang, 0.6–0.9 Nacht
const KEYS: Key[] = [
  { p: 0.00, top: 0x4a78c8, hor: 0xffc6a0, fog: 0xead8d0, sun: 0xffc890, sunI: 1.4, sky: 0xe6e0f2, gnd: 0x6a78b8, hemiI: 1.0, elev: 6 },
  { p: 0.10, top: 0x3a86e6, hor: 0xd8e8ff, fog: 0xdbe8f8, sun: 0xfff2e2, sunI: 1.95, sky: 0xdcecff, gnd: 0x7890cf, hemiI: 0.98, elev: 32 },
  { p: 0.25, top: 0x2b86f0, hor: 0xbfe4ff, fog: 0xcfe6fa, sun: 0xfff4e0, sunI: 2.15, sky: 0xd6ecff, gnd: 0x7d9ad6, hemiI: 1.0, elev: 52 },
  { p: 0.40, top: 0x3a7ee0, hor: 0xd9e6ff, fog: 0xdce6f6, sun: 0xfff0dc, sunI: 1.95, sky: 0xdde8ff, gnd: 0x7a8ccb, hemiI: 0.98, elev: 32 },
  { p: 0.50, top: 0x5b5bb0, hor: 0xff9a6a, fog: 0xe2b8b0, sun: 0xffa070, sunI: 1.3, sky: 0xe8cad6, gnd: 0x5a5a9a, hemiI: 0.95, elev: 5 },
  { p: 0.58, top: 0x1c2452, hor: 0x5a4a86, fog: 0x4a4a78, sun: 0x9fb0ff, sunI: 0.5, sky: 0x5a64a0, gnd: 0x2a3060, hemiI: 0.8, elev: 20 },
  { p: 0.70, top: 0x0b1530, hor: 0x22345e, fog: 0x1e2c4c, sun: 0xa8c0ff, sunI: 0.6, sky: 0x3d5285, gnd: 0x1d2748, hemiI: 0.8, elev: 40 },
  { p: 0.88, top: 0x0b1530, hor: 0x22345e, fog: 0x1e2c4c, sun: 0xa8c0ff, sunI: 0.6, sky: 0x3d5285, gnd: 0x1d2748, hemiI: 0.8, elev: 40 },
  { p: 0.95, top: 0x2a3570, hor: 0xb87a8a, fog: 0x8a7890, sun: 0xffa070, sunI: 0.8, sky: 0x9a8ab0, gnd: 0x4a5490, hemiI: 0.9, elev: 2 },
  { p: 1.00, top: 0x4a78c8, hor: 0xffc6a0, fog: 0xead8d0, sun: 0xffc890, sunI: 1.4, sky: 0xe6e0f2, gnd: 0x6a78b8, hemiI: 1.0, elev: 6 },
];
const ca = new THREE.Color(), cb = new THREE.Color();
function mixHex(a: number, b: number, t: number, out: THREE.Color) { return out.copy(ca.setHex(a)).lerp(cb.setHex(b), t); }

export class Atmosphere {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  phase = 0.12;
  dayLength = 360;          // Sekunden für einen ganzen Tag
  night = 0;                // 0..1
  lamps: THREE.MeshBasicMaterial | null = null;
  private skyMat: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private fog: THREE.FogExp2;
  private clouds: THREE.Mesh;
  private cloudMat: THREE.MeshBasicMaterial;
  constructor(private scene: THREE.Scene) {
    fogUniforms.fogSunDir.value = SUN_DIR;
    const geo = new THREE.SphereGeometry(20000, 32, 16);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sun: { value: SUN_DIR }, sunCol: { value: new THREE.Color() }, disc: { value: 1 } },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
      fragmentShader: `uniform vec3 top, hor, sun, sunCol; uniform float disc; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          float s = max(dot(d, normalize(sun)), 0.0);
          vec3 c = mix(hor, top, pow(h, 0.45));
          // heller Dunststreifen knapp über dem Horizont, Richtung Sonne wärmer
          c = mix(c, mix(hor, sunCol, 0.25 * pow(s, 3.0)) * 1.06, exp(-h * 14.0) * 0.6);
          float disc0 = smoothstep(0.99935, 0.99955, s);
          c += sunCol * (disc0 * 1.6 * disc + pow(s, 12.0) * 0.32 + pow(s, 120.0) * 0.6);
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    const sky = new THREE.Mesh(geo, this.skyMat);
    sky.frustumCulled = false; sky.renderOrder = -10;
    sky.onBeforeRender = (_r, _s, cam) => sky.position.copy(cam.position);
    scene.add(sky);
    // Sterne
    const n = 1400, sp = new Float32Array(n * 3), R = rng(99);
    for (let i = 0; i < n; i++) {
      const u = R() * 2 - 1, a = R() * Math.PI * 2, y = Math.abs(u) * 0.95 + 0.05, r = Math.sqrt(1 - y * y);
      sp[i * 3] = Math.cos(a) * r * 15000; sp[i * 3 + 1] = y * 15000; sp[i * 3 + 2] = Math.sin(a) * r * 15000;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -9;
    this.stars.onBeforeRender = (_r, _s, cam) => this.stars.position.copy(cam.position);
    scene.add(this.stars);
    // Wolken: flache Low-Poly-Haufen weit draussen, wandern langsam mit
    this.cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.96, depthWrite: false });
    this.clouds = new THREE.Mesh(makeCloudGeometry(), this.cloudMat);
    this.clouds.frustumCulled = false; this.clouds.renderOrder = -8;
    this.clouds.onBeforeRender = (_r, _s, cam) => this.clouds.position.set(cam.position.x, cam.position.y * 0.3, cam.position.z);
    scene.add(this.clouds);
    this.fog = new THREE.FogExp2(new THREE.Color(), 0.00026);
    scene.fog = this.fog;
    scene.background = new THREE.Color();
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8899cc, 1.1);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const c = this.sun.shadow.camera;
    c.left = -50; c.right = 50; c.top = 50; c.bottom = -50; c.near = 1; c.far = 360;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.12;
    scene.add(this.hemi, this.sun, this.sun.target);
    this.update(0);
  }
  /** Name der Tageszeit, für die Anzeige. */
  get label() {
    const p = this.phase;
    return p < 0.07 || p > 0.93 ? 'Morgengrauen' : p < 0.2 ? 'Morgen' : p < 0.33 ? 'Mittag' : p < 0.46 ? 'Nachmittag' : p < 0.56 ? 'Abendrot' : 'Nacht';
  }
  update(dt: number) {
    this.phase = (this.phase + dt / this.dayLength) % 1;
    let i = 0;
    while (i < KEYS.length - 2 && this.phase > KEYS[i + 1].p) i++;
    const A = KEYS[i], B = KEYS[i + 1];
    const t = THREE.MathUtils.smoothstep(this.phase, A.p, B.p);
    const u = this.skyMat.uniforms;
    mixHex(A.top, B.top, t, u.top.value); mixHex(A.hor, B.hor, t, u.hor.value);
    mixHex(A.fog, B.fog, t, this.fog.color);
    (this.scene.background as THREE.Color).copy(u.hor.value);
    mixHex(A.sun, B.sun, t, this.sun.color); u.sunCol.value.copy(this.sun.color);
    this.sun.intensity = THREE.MathUtils.lerp(A.sunI, B.sunI, t);
    mixHex(A.sky, B.sky, t, this.hemi.color); mixHex(A.gnd, B.gnd, t, this.hemi.groundColor);
    this.hemi.intensity = THREE.MathUtils.lerp(A.hemiI, B.hemiI, t);
    // Sonne (tagsüber) bzw. Mond (nachts) wandert von Ost nach West
    const day = this.phase < 0.55 || this.phase > 0.93;
    const dp = day ? ((this.phase + 0.07) % 1) / 0.62 : (this.phase - 0.55) / 0.38;
    const elev = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(A.elev, B.elev, t));
    const az = -1.9 + dp * 2.4;
    SUN_DIR.set(Math.cos(az) * Math.cos(elev), Math.sin(elev), Math.sin(az) * Math.cos(elev) * 0.6 + 0.5).normalize();
    this.night = THREE.MathUtils.clamp(1 - (this.sun.intensity - 0.6) / 0.6, 0, 1);
    (this.stars.material as THREE.PointsMaterial).opacity = this.night;
    u.disc.value = day ? 1 : 0.6;
    fogUniforms.fogSunCol.value.copy(this.sun.color).multiplyScalar(day ? Math.min(1, this.sun.intensity / 2) : 0.15);
    // Wolken: tags weiss mit Himmelsfarbe im Schatten, abends rosa, nachts dunkel
    this.cloudMat.color.copy(this.sun.color).multiplyScalar(0.55 + 0.25 * Math.min(1, this.sun.intensity / 2)).add(ca.copy(this.hemi.color).multiplyScalar(0.35));
    this.clouds.rotation.y += dt * 0.004;
    if (this.lamps) this.lamps.color.setRGB(0.55 + this.night * 1.6, 0.5 + this.night * 1.3, 0.35 + this.night * 0.6);
  }
}

/** Wolken als ein einziges Mesh: je Wolke ein paar abgeflachte Ikosaeder, Unterseite dunkler. */
function makeCloudGeometry() {
  const R = rng(311), parts: THREE.BufferGeometry[] = [];
  const top = new THREE.Color(0xffffff), mid = new THREE.Color(0xe4ecf8), bot = new THREE.Color(0xb8c4da);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + R() * 0.3, r = 5200 + R() * 2400, y = 900 + R() * 900;
    const cx = Math.cos(a) * r, cz = Math.sin(a) * r, w = 380 + R() * 420;
    const blobs = 4 + Math.floor(R() * 4);
    for (let b = 0; b < blobs; b++) {
      const t = (b / (blobs - 1) - 0.5) * 2, rad = w * (0.55 - Math.abs(t) * 0.22) * (0.8 + R() * 0.4);
      let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(rad, 1);
      g.scale(1, 0.62, 0.85);
      g.rotateY(R() * 3);
      // entlang der Tangente aufreihen, damit die Wolke vom Zentrum aus breit wirkt
      g.translate(cx + -Math.sin(a) * t * w * 0.8, y + rad * 0.2 * (1 - Math.abs(t)) + R() * 40, cz + Math.cos(a) * t * w * 0.8);
      g.deleteAttribute('uv');
      g = g.toNonIndexed();
      colorFaces(g, (_x, cy, _z, ny, o) => o.copy(ny > 0.35 ? top : ny > -0.25 ? mid : bot).multiplyScalar(cy < y - rad * 0.2 ? 0.94 : 1));
      g.deleteAttribute('normal');
      parts.push(g);
    }
  }
  return mergeGeometries(parts)!;
}

/** Kleine Laternen an den Pistenrändern, leuchten nachts. */
export function makeLamps() {
  const pts: THREE.Vector3[] = [];
  for (const p of pistes) {
    for (let z = Math.max(-30, p.z0 + 20); z < Math.min(Z_MAX - 40, p.z1 - 30); z += 44) {
      for (const side of [-1, 1]) {
        const x = p.x(z) + side * (p.half + 3.5);
        if (nearestPiste(x, z).edge < 1) continue; // nicht in einer anderen Piste (Abzweigung, Zusammenfluss)
        pts.push(new THREE.Vector3(x, baseHeight(x, z), z));
      }
    }
  }
  const pole = new THREE.CylinderGeometry(0.06, 0.08, 3.2, 5).translate(0, 1.6, 0);
  const head = new THREE.BoxGeometry(0.4, 0.5, 0.4).translate(0, 3.35, 0);
  const poleMat = new THREE.MeshToonMaterial({ color: 0x2a2f3a });
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffe2a0 });
  const a = new THREE.InstancedMesh(pole, poleMat, pts.length), b = new THREE.InstancedMesh(head, lampMat, pts.length);
  const m = new THREE.Matrix4();
  pts.forEach((p, i) => { m.makeTranslation(p.x, p.y, p.z); a.setMatrixAt(i, m); b.setMatrixAt(i, m); });
  a.castShadow = true;
  const g = new THREE.Group(); g.add(a, b);
  return { group: g, mat: lampMat };
}

// ---------- Gelände ----------
/** Material mit Vertex-Farben und Flat Shading; schneidet Löcher für die Stollen-Mündungen aus. */
function glc(c: THREE.Color) { return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; }

/** Pistenkarte als Textur (2 m pro Pixel): seitlicher Abstand zur Pistenmitte und Abstand zum Rand. */
function pisteMap() {
  const RES = 2;
  const w = Math.ceil((X_MAX - X_MIN) / RES) + 1, h = Math.ceil((Z_MAX - Z_MIN) / RES) + 1;
  const data = new Uint16Array(w * h * 2);
  const toH = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < h; j++) {
    const z = Z_MIN + j * RES;
    for (let i = 0; i < w; i++) {
      const n = nearestPiste(X_MIN + i * RES, z);
      const k = (j * w + i) * 2;
      data[k] = toH(Math.max(-400, Math.min(400, n.across)));
      data[k + 1] = toH(Math.min(400, n.edge));
    }
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGFormat, THREE.HalfFloatType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  // Texel-Mitten liegen auf den Abtastpunkten
  const rect = new THREE.Vector4(X_MIN - RES / 2, Z_MIN - RES / 2, 1 / (w * RES), 1 / (h * RES));
  return { uPiste: { value: tex }, uPisteRect: { value: rect } } as Record<string, { value: any }>;
}

/**
 * Gelände-Material. paint=true: Farben (Piste, Tiefschnee, Fels) werden pro Pixel im Shader
 * gemalt, mit geglätteten Kanten. Vorher kamen sie pro Dreieck und ergaben Treppenstufen.
 */
export function terrainMaterial(paint = false, shared?: THREE.Material) {
  const mat = new THREE.MeshToonMaterial({ vertexColors: !paint, gradientMap: softGradient });
  const uniforms = (shared?.userData.uniforms as Record<string, { value: any }>) ?? {
    uHole: { value: new THREE.Vector4(0, -9999, 0, 0) },
    uHole2: { value: new THREE.Vector4(0, -9999, 0, 0) },
    uHole3: { value: new THREE.Vector4(0, -9999, 0, 0) },
    ...pisteMap(),
  };
  mat.userData.uniforms = uniforms;
  mat.customProgramCacheKey = () => (paint ? 'terrain-paint' : 'terrain-faces');
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    addFogUniforms(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    let frag = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWN; uniform vec4 uHole, uHole2, uHole3;
        float gSnow = 0.0;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float aastep(float t, float v) { float w = max(fwidth(v) * 0.8, 1e-4); return smoothstep(t - w, t + w, v); }
        uniform sampler2D uPiste; uniform vec4 uPisteRect;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (distance(vWPos, uHole.xyz) < uHole.w || distance(vWPos, uHole2.xyz) < uHole2.w || distance(vWPos, uHole3.xyz) < uHole3.w) discard;`);
    if (paint) {
      frag = frag.replace('#include <color_fragment>', `#include <color_fragment>
        {
          float x = vWPos.x, z = vWPos.z;
          float ny = normalize(vWN).y;
          float blob = sin(x * 0.045 + sin(z * 0.03) * 2.0) * cos(z * 0.04 + x * 0.01);
          float rock = aastep(0.0, (0.62 + blob * 0.08) - ny);
          vec3 rockCol = mix(mix(${glc(C.rock)}, ${glc(C.rockTop)}, aastep(0.5, ny)), ${glc(C.rock2)}, aastep(0.2, blob));
          // Gesteinsschichten: schräge Bänder, klar abgesetzt wie im Low-Poly-Look
          float strata = sin(vWPos.y * 0.42 + x * 0.05 + blob * 2.5);
          rockCol *= 0.93 + 0.08 * aastep(0.45, strata);
          // Schnee bleibt auf flacheren Felsbändern liegen (nur ein schmaler Saum)
          rockCol = mix(rockCol, vec3(0.86, 0.9, 0.97), aastep(0.585, ny + 0.03 * blob) * aastep(0.8, strata) * 0.8);
          // Pistenkarte: r = seitlicher Abstand zur Mitte der nächsten Piste, g = Abstand zu ihrem Rand
          vec2 pv = texture2D(uPiste, (vWPos.xz - uPisteRect.xy) * uPisteRect.zw).rg;
          float edge = pv.g;
          float piste = 1.0 - aastep(0.0, edge);
          vec3 pisteCol = mix(${glc(C.piste2)}, ${glc(C.piste)}, aastep(0.0, sin(z * 3.14159265 / 9.0)));
          // Pistenraupen-Rillen entlang der Falllinie; blenden in der Ferne aus (kein Flimmern)
          float across = pv.r;
          float fw = fwidth(across);
          float cord = smoothstep(0.35, 0.0, fw) * (0.5 + 0.5 * sin(across * 6.2831853 / 1.3));
          pisteCol *= 1.0 - 0.03 * cord;
          // Tiefschnee neben der Piste etwas bläulicher, damit man die Piste klar sieht
          vec3 snowCol = mix(vec3(0.80, 0.85, 0.93), vec3(0.90, 0.93, 0.98), aastep(0.86, ny));
          // grosse, weiche Flecken: Helligkeit variiert, das gibt Tiefe und Tempo-Gefühl
          float nA = sin(x * 0.083 + sin(z * 0.051) * 2.1) * sin(z * 0.071 + sin(x * 0.043) * 1.7);
          float nB = sin(x * 0.31 + z * 0.17) * sin(z * 0.27 - x * 0.11);
          float blotch = 0.5 + 0.5 * nA;
          snowCol *= 0.95 + 0.07 * blotch + 0.02 * nB * smoothstep(1.0, 0.0, fwidth(x) * 2.0);
          pisteCol *= 0.97 + 0.04 * blotch;
          // dunklerer Rand der Piste (Kante zum Tiefschnee)
          float band = smoothstep(2.2, 0.0, abs(edge + 0.6));
          vec3 col = mix(snowCol, pisteCol, piste) * (1.0 - 0.08 * band);
          // steilere Stellen etwas kühler und dunkler: Wellen und Hügel werden sichtbar
          col *= mix(0.84, 1.0, smoothstep(0.72, 0.98, ny));
          col = mix(col, rockCol, rock);
          gSnow = 1.0 - rock;
          diffuseColor.rgb *= col;
        }`);
    }
    if (paint) {
      frag = frag.replace('#include <opaque_fragment>', `
        {
          float lum = dot(outgoingLight, vec3(0.299, 0.587, 0.114));
          float base = max(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.05);
          float lit = smoothstep(0.55, 0.95, lum / base);
          // Schnee: Schatten kühl-blau, Sonnenseite leicht warm
          vec3 graded = mix(outgoingLight * vec3(0.84, 0.92, 1.1), outgoingLight * vec3(1.04, 1.01, 0.96), lit);
          outgoingLight = mix(outgoingLight, graded, gSnow);
          // Glitzer: einzelne Kristalle funkeln je nach Blickwinkel, nur nah und nur in der Sonne
          float dist = distance(cameraPosition, vWPos);
          vec3 V = normalize(cameraPosition - vWPos);
          vec2 cell = floor(vWPos.xz * 9.0);
          float r = h21(cell + floor(V.xz * 14.0) * 7.31);
          float spark = step(0.992, r) * smoothstep(30.0, 4.0, dist) * lit * gSnow;
          vec3 H = normalize(V + fogSunDir);
          spark *= 0.6 + 0.8 * pow(max(dot(normalize(vWN), H), 0.0), 8.0);
          outgoingLight += mix(fogSunCol, vec3(1.0), 0.6) * spark * 1.4;
        }
        #include <opaque_fragment>`);
    }
    sh.fragmentShader = frag;
  };
  return mat;
}

function hash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Färbt jedes Dreieck nach Steilheit und Lage (Piste, Tiefschnee, Fels). */
function colorFaces(geo: THREE.BufferGeometry, pick: (cx: number, cy: number, cz: number, ny: number, out: THREE.Color) => void) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3();
  const color = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(t.subVectors(a, b)).normalize();
    if (n.y < 0) n.negate();
    pick((a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3, n.y, color);
    for (let k = 0; k < 3; k++) { col[(i + k) * 3] = color.r; col[(i + k) * 3 + 1] = color.g; col[(i + k) * 3 + 2] = color.b; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

/** Ecken gleicher Farbe verschweissen: weiche Schattierung innerhalb einer Fläche, harte Farbkanten dazwischen. */
function finalize(g: THREE.BufferGeometry) {
  if (g.attributes.normal) g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-3);
  m.computeVertexNormals();
  return m;
}

/**
 * Gelände in Kacheln mit zwei Detailstufen. Grob gibt es alles sofort, fein wird nur rund um die Kamera
 * gebaut (eine Kachel pro Bild, nächste zuerst). Schürzen am Kachelrand verdecken Spalten zwischen den Stufen.
 */
export class Terrain {
  group = new THREE.Group();
  private chunks: { cx: number; cz: number; coarse: THREE.Mesh; far: THREE.Mesh; fine: THREE.Mesh | null }[] = [];
  static SIZE = 240;
  constructor(private mat: THREE.Material, private step = 3.5, private fineR = 560) {
    const S = Terrain.SIZE;
    for (let z = Z_MIN; z < Z_MAX; z += S) for (let x = X_MIN; x < X_MAX; x += S) {
      const coarse = this.build(x, z, Math.min(S, X_MAX - x), Math.min(S, Z_MAX - z), step * 3);
      const far = this.build(x, z, Math.min(S, X_MAX - x), Math.min(S, Z_MAX - z), step * 7);
      this.group.add(coarse, far);
      this.chunks.push({ cx: x, cz: z, coarse, far, fine: null });
    }
  }
  private build(x0: number, z0: number, w: number, d: number, step: number) {
    const nx = Math.max(1, Math.round(w / step)), nz = Math.max(1, Math.round(d / step));
    const sx = w / nx, sz = d / nz;
    // Höhen mit einem Rand von einer Zelle: daraus die Normalen, nahtlos über Kachelgrenzen
    const W = nx + 3, H = nz + 3;
    const hs = new Float32Array(W * H);
    for (let j = 0; j < H; j++) { const z = z0 + (j - 1) * sz; for (let i = 0; i < W; i++) hs[j * W + i] = baseHeight(x0 + (i - 1) * sx, z); }
    const vx = nx + 1, vz = nz + 1, border = 2 * (nx + nz);
    const pos = new Float32Array((vx * vz + border) * 3), nor = new Float32Array((vx * vz + border) * 3);
    const n = new THREE.Vector3();
    const setN = (i: number, j: number, o: number) => {
      const c = (j + 1) * W + (i + 1);
      n.set(-(hs[c + 1] - hs[c - 1]) / (2 * sx), 1, -(hs[c + W] - hs[c - W]) / (2 * sz)).normalize();
      nor[o] = n.x; nor[o + 1] = n.y; nor[o + 2] = n.z;
    };
    for (let j = 0; j < vz; j++) for (let i = 0; i < vx; i++) {
      const o = (j * vx + i) * 3;
      pos[o] = x0 + i * sx; pos[o + 1] = hs[(j + 1) * W + i + 1]; pos[o + 2] = z0 + j * sz;
      setN(i, j, o);
    }
    const idx: number[] = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * vx + i, b = a + 1, c = a + vx, e = c + 1;
      idx.push(a, c, b, b, c, e);
    }
    // Schürze: Randpunkte ringsum, 3 Zellen tief nach unten gezogen
    const ring: [number, number][] = [];
    for (let i = 0; i < nx; i++) ring.push([i, 0]);
    for (let j = 0; j < nz; j++) ring.push([nx, j]);
    for (let i = nx; i > 0; i--) ring.push([i, nz]);
    for (let j = nz; j > 0; j--) ring.push([0, j]);
    const drop = step * 1.5;
    ring.forEach(([i, j], k) => {
      const v = vx * vz + k, o = v * 3, src = (j * vx + i) * 3;
      pos[o] = pos[src]; pos[o + 1] = pos[src + 1] - drop; pos[o + 2] = pos[src + 2];
      nor[o] = nor[src]; nor[o + 1] = nor[src + 1]; nor[o + 2] = nor[src + 2];
    });
    for (let k = 0; k < ring.length; k++) {
      const [i, j] = ring[k], [i2, j2] = ring[(k + 1) % ring.length];
      const a = j * vx + i, b = j2 * vx + i2, a2 = vx * vz + k, b2 = vx * vz + ((k + 1) % ring.length);
      idx.push(a, b, a2, b, b2, a2, a, a2, b, b, a2, b2); // beidseitig, Richtung egal
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, this.mat);
    m.receiveShadow = true;
    m.userData.noOutline = true;
    return m;
  }
  /** Feine Kacheln nachladen und Stufen umschalten. budget = wie viele Kacheln dieses Bild gebaut werden dürfen. */
  update(cam: THREE.Vector3, budget = 1): boolean {
    const S = Terrain.SIZE, R = this.fineR;
    let want: (typeof this.chunks)[number] | null = null, wantD = Infinity;
    for (const c of this.chunks) {
      const dx = Math.max(0, c.cx - cam.x, cam.x - (c.cx + S)), dz = Math.max(0, c.cz - cam.z, cam.z - (c.cz + S));
      const d = Math.hypot(dx, dz);
      const near = d < R;
      if (near && !c.fine && d < wantD) { want = c; wantD = d; }
      if (c.fine) c.fine.visible = d < R + 60;
      const mid = !(c.fine && c.fine.visible);
      c.coarse.visible = mid && d < R * 2;
      c.far.visible = mid && !c.coarse.visible;
    }
    if (want && budget > 0) {
      want.fine = this.build(want.cx, want.cz, Math.min(S, X_MAX - want.cx), Math.min(S, Z_MAX - want.cz), this.step);
      this.group.add(want.fine);
      want.fine.visible = false;
      return this.update(cam, budget - 1);
    }
    return !!want;
  }
}

// ---------- Fern-Berge ----------
function ridged(x: number, z: number) {
  let s = 0, a = 1, f = 1 / 900, norm = 0;
  for (let o = 0; o < 5; o++) {
    const n = Math.sin(x * f * 1.7 + o * 3.1 + Math.sin(z * f * 1.3)) * Math.cos(z * f * 1.9 - o * 1.7 + Math.sin(x * f));
    const r = 1 - Math.abs(n);
    s += r * r * a; norm += a;
    a *= 0.5; f *= 2.03;
  }
  return s / norm;
}
export function farHeight(x: number, z: number) {
  const zc = Math.min(Math.max(z, Z_MIN), Z_MAX);
  const base = baseHeight(Math.min(Math.max(x, X_MIN), X_MAX), zc);
  const dx = Math.max(0, Math.abs(x) - (X_MAX - 30));
  const dz = Math.max(0, Z_MIN - z, z - Z_MAX);
  const d = Math.hypot(dx, dz);
  const ramp = Math.min(1, d / 600);
  const r = ridged(x, z);
  return base + 20 + d * 0.12 + ramp * (r * 1100 - 150) + (z - zc) * -0.2;
}
export function makeFarMountains(mat: THREE.Material) {
  const size = 9000, seg = 150;
  let geo: THREE.BufferGeometry = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, (Z_MIN + Z_MAX) / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    // innerhalb des Spielbereichs unter das Gelände drücken
    const inside = x > X_MIN + 4 && x < X_MAX - 4 && z > Z_MIN + 4 && z < Z_MAX - 4;
    pos.setY(i, inside ? baseHeight(x, z) - 30 : farHeight(x, z));
  }
  geo.deleteAttribute('uv');
  geo = geo.toNonIndexed();
  const lo = baseHeight(0, Z_MAX);
  colorFaces(geo, (x, y, z, ny, out) => {
    const snowLine = lo + 380 + (hash(x * 0.01, z * 0.01) - 0.5) * 160;
    if (ny < 0.62 || (y < snowLine && ny < 0.8)) out.copy(hash(x, z) > 0.5 ? C.rock : C.rock2);
    else out.copy(ny > 0.85 ? C.powder : C.shadeSnow);
  });
  geo = finalize(geo);
  const m = new THREE.Mesh(geo, mat);
  m.receiveShadow = false;
  return m;
}

// ---------- Bäume: gestapelte Kegel mit Schnee auf den Spitzen ----------
function treeGeometry(R: () => number) {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.18, 0.28, 2.2, 5).translate(0, 1.1, 0).toNonIndexed();
  colorFaces(trunk, (_x, _y, _z, _n, o) => o.copy(C.trunk));
  parts.push(trunk);
  const tiers = 3 + (R() > 0.6 ? 1 : 0);
  let y = 1.3;
  for (let i = 0; i < tiers; i++) {
    const r = (1.75 - i * 0.38) * (0.9 + R() * 0.2), h = 2.6 - i * 0.3;
    const cone = new THREE.ConeGeometry(r, h, 7, 1).translate(0, y + h / 2, 0).rotateY(R() * 3).toNonIndexed();
    const top = y + h;
    const green = R() > 0.5 ? C.tree : C.tree2;
    colorFaces(cone, (_x, cy, _z, ny, o) => {
      if (ny < 0) { o.copy(green).offsetHSL(0, 0, -0.08); return; }
      o.copy(cy > top - h * 0.42 ? C.powder : green);
    });
    parts.push(cone);
    y += h * 0.55;
  }
  return mergeGeometries(parts.map((g) => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); return g; }))!;
}
/**
 * Wald: weit weg einfache Kegel in Kacheln (eine Draw-Call pro Kachel), nah um die Kamera
 * volle Bäume. Die nahen werden neu einsortiert, sobald sich die Kamera ein Stück bewegt hat.
 */
export class Forest {
  group = new THREE.Group();
  private tiles: { mesh: THREE.InstancedMesh; ids: number[]; cx: number; cz: number }[] = [];
  private near: THREE.InstancedMesh[] = [];
  private mid: THREE.InstancedMesh;
  private list: typeof trees;
  private mats: THREE.Matrix4[] = [];
  private cols: THREE.Color[] = [];
  private variant: number[] = [];
  private last = new THREE.Vector3(1e9, 0, 0);
  static TILE = 400;
  constructor(density = 1, private nearR = 220, private cullR = 1000) {
    const R = rng(17);
    const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap });
    const variants = 3;
    const geos = Array.from({ length: variants }, () => finalize(treeGeometry(R)));
    let farGeo: THREE.BufferGeometry = new THREE.ConeGeometry(1.7, 6.8, 6, 1).translate(0, 4.3, 0).toNonIndexed();
    farGeo.deleteAttribute('uv');
    colorFaces(farGeo, (_x, cy, _z, ny, o) => o.copy(ny < 0 ? C.tree : cy > 5.6 ? C.powder : C.tree));
    farGeo = finalize(farGeo);
    this.list = trees.filter((_, i) => i % Math.max(1, Math.round(1 / density)) === 0);
    const q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    this.list.forEach((t, i) => {
      q.setFromAxisAngle(up, R() * Math.PI * 2);
      const k = t.s * 0.95;
      this.mats.push(new THREE.Matrix4().compose(p.set(t.x, t.y - 0.3, t.z), q, sc.set(k, k * (0.9 + R() * 0.35), k)));
      // jeder Baum etwas anders: Grünton und Helligkeit leicht verschoben
      this.cols.push(new THREE.Color(1, 1, 1).offsetHSL((R() - 0.5) * 0.05, (R() - 0.5) * 0.12, (R() - 0.55) * 0.12));
      this.variant.push(i % variants);
    });
    const T = Forest.TILE, buckets = new Map<string, number[]>();
    this.list.forEach((t, i) => { const k = `${Math.floor(t.x / T)},${Math.floor(t.z / T)}`; let a = buckets.get(k); if (!a) buckets.set(k, (a = [])); a.push(i); });
    for (const [k, ids] of buckets) {
      const m = new THREE.InstancedMesh(farGeo, mat, ids.length);
      ids.forEach((id, j) => { m.setMatrixAt(j, this.mats[id]); m.setColorAt(j, this.cols[id]); });
      m.computeBoundingSphere();
      m.userData.noOutline = true;
      const [cx, cz] = k.split(',').map(Number);
      this.tiles.push({ mesh: m, ids, cx: cx * T, cz: cz * T });
      this.group.add(m);
    }
    // nahe Bäume (pro Form ein Mesh) und Kegel für den Rest der nahen Kacheln
    const cap = Math.max(...this.tiles.map((t) => t.ids.length)) * 6;
    for (const g of geos) {
      const m = new THREE.InstancedMesh(g, mat, cap);
      m.count = 0; m.castShadow = true; m.receiveShadow = true;
      m.setColorAt(0, this.cols[0] ?? new THREE.Color());
      this.near.push(m); this.group.add(m);
    }
    this.mid = new THREE.InstancedMesh(farGeo, mat, cap);
    this.mid.count = 0; this.mid.userData.noOutline = true;
    this.mid.setColorAt(0, new THREE.Color());
    this.group.add(this.mid);
  }
  update(cam: THREE.Vector3, force = false) {
    const T = Forest.TILE, reach = this.nearR + 40;
    const moved = force || this.last.distanceToSquared(cam) > 25 * 25;
    if (moved) this.last.copy(cam);
    let nMid = 0;
    const n = [0, 0, 0];
    for (const t of this.tiles) {
      const dx = Math.max(0, t.cx - cam.x, cam.x - (t.cx + T)), dz = Math.max(0, t.cz - cam.z, cam.z - (t.cz + T));
      const d = Math.hypot(dx, dz);
      const isNear = d < reach;
      t.mesh.visible = !isNear && d < this.cullR;
      if (!isNear || !moved) continue;
      for (const id of t.ids) {
        const e = this.mats[id].elements;
        const dd = Math.hypot(e[12] - cam.x, e[14] - cam.z);
        if (dd < reach) {
          const v = this.variant[id], m = this.near[v];
          m.setMatrixAt(n[v], this.mats[id]); m.setColorAt(n[v], this.cols[id]); n[v]++;
        } else { this.mid.setMatrixAt(nMid, this.mats[id]); this.mid.setColorAt(nMid, this.cols[id]); nMid++; }
      }
    }
    if (!moved) return;
    const fix = (m: THREE.InstancedMesh, c: number) => {
      m.count = c;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      m.computeBoundingSphere();
      for (const h of m.children) { const hi = h as THREE.InstancedMesh; hi.count = c; hi.boundingSphere = m.boundingSphere; }
    };
    this.near.forEach((m, v) => fix(m, n[v]));
    fix(this.mid, nMid);
  }
}

/** Baum- und Felskacheln: nah volle Form, weiter weg der einfache Kegel, ganz weit weg nichts. */
export function updateTiles(group: THREE.Object3D, cam: THREE.Vector3, lod: number, cull: number) {
  for (const c of group.children) {
    const m = c as THREE.InstancedMesh;
    if (!m.isInstancedMesh || (m.userData.noOutline && !m.userData.rock)) continue; // ferne Kegel schaltet ihr Partner
    const bs = m.boundingSphere;
    const d = bs ? bs.center.distanceTo(cam) - bs.radius : 0;
    const far = m.userData.far as THREE.InstancedMesh | undefined;
    if (far) { m.visible = d < lod; far.visible = d >= lod && d < cull; }
    else m.visible = d < cull;
  }
}

// ---------- Felsen ----------
export function makeRocks() {
  let geo: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 0);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const R = rng(5);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.8 + R() * 0.4), p.getY(i) * (p.getY(i) < 0 ? 0.5 : 0.75), p.getZ(i) * (0.8 + R() * 0.4));
  geo.deleteAttribute('uv');
  geo = geo.toNonIndexed();
  colorFaces(geo, (x, _y, z, ny, o) => o.copy(ny > 0.75 ? C.powder : hash(x, z) > 0.5 ? C.rock : C.rock2));
  geo = finalize(geo);
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap });
  // wie die Bäume in Kacheln, damit ferne Felsen wegfallen
  const CH = 320, buckets = new Map<string, typeof rocks>();
  for (const r of rocks) { const k = `${Math.floor(r.x / CH)},${Math.floor(r.z / CH)}`; let a = buckets.get(k); if (!a) buckets.set(k, (a = [])); a.push(r); }
  const group = new THREE.Group();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pp = new THREE.Vector3(), e = new THREE.Euler();
  const tint = new THREE.Color(), warm = new THREE.Color(0xf2e2d4);
  for (const list of buckets.values()) {
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((r, i) => {
      q.setFromEuler(e.set(r.ry * 0.2, r.ry, r.ry * 0.3));
      m.compose(pp.set(r.x, r.y, r.z), q, s.set(r.s * 1.3, r.s * 0.9, r.s * 1.1));
      mesh.setMatrixAt(i, m);
      const h = hash(r.x * 0.37, r.z * 0.37);
      tint.setRGB(1, 1, 1).multiplyScalar(0.86 + h * 0.2).lerp(warm, (hash(r.z, r.x) - 0.5) * 0.5 + 0.2);
      mesh.setColorAt(i, tint);
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
