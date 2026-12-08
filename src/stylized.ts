// Stilisierter Low-Poly-Look: klare Flächen (Flat Shading), Vertex-Farben statt Texturen,
// weiches Licht, Verlaufs-Himmel. Lädt nichts nach, ist scharf auf jeder Auflösung und schont die GPU.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { gradientMap, softGradient } from './toon';
import { addFogUniforms, fogUniforms } from './aerial';
import { X_MIN, X_MAX, Z_MIN, Z_MAX, PISTE_HALF, SEP_MAX, baseHeight, pathX, path2X, sep2, trees, rocks, rng } from './world';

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
  { p: 0.10, top: 0x3a86e6, hor: 0xd8e8ff, fog: 0xdbe8f8, sun: 0xfff2e2, sunI: 2.1, sky: 0xdcecff, gnd: 0x7890cf, hemiI: 1.1, elev: 32 },
  { p: 0.25, top: 0x2b86f0, hor: 0xbfe4ff, fog: 0xcfe6fa, sun: 0xfff4e0, sunI: 2.4, sky: 0xd6ecff, gnd: 0x7d9ad6, hemiI: 1.15, elev: 52 },
  { p: 0.40, top: 0x3a7ee0, hor: 0xd9e6ff, fog: 0xdce6f6, sun: 0xfff0dc, sunI: 2.1, sky: 0xdde8ff, gnd: 0x7a8ccb, hemiI: 1.1, elev: 32 },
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
  for (const px of [pathX, path2X]) {
    for (let z = -30; z < Z_MAX - 40; z += 44) {
      for (const side of [-1, 1]) {
        const x = px(z) + side * (PISTE_HALF + 3.5);
        if (Math.abs(x - pathX(z)) < PISTE_HALF + 1 || Math.abs(x - path2X(z)) < PISTE_HALF + 1) continue;
        if (px === path2X && sep2(z) < 20) continue;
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

/**
 * Gelände-Material. paint=true: Farben (Piste, Tiefschnee, Fels) werden pro Pixel im Shader
 * gemalt, mit geglätteten Kanten. Vorher kamen sie pro Dreieck und ergaben Treppenstufen.
 */
export function terrainMaterial(paint = false, shared?: THREE.Material) {
  const mat = new THREE.MeshToonMaterial({ vertexColors: !paint, gradientMap: softGradient });
  const uniforms = (shared?.userData.uniforms as Record<string, { value: THREE.Vector4 }>) ?? {
    uHole: { value: new THREE.Vector4(0, -9999, 0, 0) },
    uHole2: { value: new THREE.Vector4(0, -9999, 0, 0) },
    uHole3: { value: new THREE.Vector4(0, -9999, 0, 0) },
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
        float pathXg(float z) { return 34.0 * sin(z * 0.0062 + 0.4) + 17.0 * sin(z * 0.0151 + 1.3) - 25.0; }
        float sm01(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
        float path2g(float z) { float s = ${SEP_MAX.toFixed(1)} * sm01(20.0, 330.0, z) * (1.0 - sm01(1290.0, 1560.0, z)); return pathXg(z) + s + 16.0 * sin(z * 0.011 + 2.0) * (s / ${SEP_MAX.toFixed(1)}); }`)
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
          float d1 = x - pathXg(z), d2 = x - path2g(z);
          float dmin = min(abs(d1), abs(d2));
          float edge = dmin - ${PISTE_HALF.toFixed(1)};
          float piste = 1.0 - aastep(0.0, edge);
          vec3 pisteCol = mix(${glc(C.piste2)}, ${glc(C.piste)}, aastep(0.0, sin(z * 3.14159265 / 9.0)));
          // Pistenraupen-Rillen entlang der Falllinie; blenden in der Ferne aus (kein Flimmern)
          float across = abs(d1) < abs(d2) ? d1 : d2;
          float fw = fwidth(across);
          float cord = smoothstep(0.35, 0.0, fw) * (0.5 + 0.5 * sin(across * 6.2831853 / 1.3));
          pisteCol *= 1.0 - 0.045 * cord;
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

export function makeTerrain(mat: THREE.Material, step = 3.5) {
  const nx = Math.round((X_MAX - X_MIN) / step), nz = Math.round((Z_MAX - Z_MIN) / step);
  let geo: THREE.BufferGeometry = new THREE.PlaneGeometry(X_MAX - X_MIN, Z_MAX - Z_MIN, nx, nz);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cx = (X_MIN + X_MAX) / 2, cz = (Z_MIN + Z_MAX) / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setXYZ(i, x, baseHeight(x, z), z);
  }
  geo.deleteAttribute('uv');
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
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
export function makeTrees(density = 1) {
  const R = rng(17);
  const group = new THREE.Group();
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap });
  const variants = 3;
  const geos = Array.from({ length: variants }, () => finalize(treeGeometry(R)));
  const use = trees.filter((_, i) => i % Math.max(1, Math.round(1 / density)) === 0);
  // In Kacheln von 320 m aufteilen: so fallen Bäume ausserhalb des Blickfelds und des Schattenbereichs
  // ganz weg (vorher wurden alle 3600 Bäume in jedem Bild und nochmals für die Schatten gezeichnet).
  const CH = 320;
  const buckets = new Map<string, typeof trees>();
  use.forEach((t, i) => {
    const k = `${Math.floor(t.x / CH)},${Math.floor(t.z / CH)},${i % variants}`;
    let a = buckets.get(k); if (!a) buckets.set(k, (a = [])); a.push(t);
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const tint = new THREE.Color();
  for (const [k, list] of buckets) {
    const vi = +k.split(',')[2];
    const mesh = new THREE.InstancedMesh(geos[vi], mat, list.length);
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, R() * Math.PI * 2);
      const sc = t.s * 0.95;
      m.compose(p.set(t.x, t.y - 0.3, t.z), q, s.set(sc, sc * (0.9 + R() * 0.35), sc));
      mesh.setMatrixAt(i, m);
      // jeder Baum etwas anders: Grünton und Helligkeit leicht verschoben
      tint.setRGB(1, 1, 1).offsetHSL((R() - 0.5) * 0.05, (R() - 0.5) * 0.12, (R() - 0.55) * 0.12);
      mesh.setColorAt(i, tint);
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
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
  const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pp = new THREE.Vector3(), e = new THREE.Euler();
  const tint = new THREE.Color(), warm = new THREE.Color(0xf2e2d4);
  rocks.forEach((r, i) => {
    q.setFromEuler(e.set(r.ry * 0.2, r.ry, r.ry * 0.3));
    m.compose(pp.set(r.x, r.y, r.z), q, s.set(r.s * 1.3, r.s * 0.9, r.s * 1.1));
    mesh.setMatrixAt(i, m);
    const h = hash(r.x * 0.37, r.z * 0.37);
    tint.setRGB(1, 1, 1).multiplyScalar(0.86 + h * 0.2).lerp(warm, (hash(r.z, r.x) - 0.5) * 0.5 + 0.2);
    mesh.setColorAt(i, tint);
  });
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
