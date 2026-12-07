// Realistischer Look mit echten CC0-Texturen (ambientCG, Poly Haven), browser-optimiert:
// gepackte WebP-Maps, ein Shader für Schnee + Fels, instanzierte Bäume, Fern-Berge als ein Mesh.
import * as THREE from 'three';
import {
  X_MIN, X_MAX, Z_MIN, Z_MAX, PISTE_HALF, baseHeight, pathX, trees, rocks, rng,
} from './world';

export interface Tex {
  snowA: THREE.Texture; snowAN: THREE.Texture; snowB: THREE.Texture; snowBN: THREE.Texture;
  rock: THREE.Texture; rockN: THREE.Texture; bark: THREE.Texture; barkN: THREE.Texture; sky: THREE.Texture;
}

const BASE = './tex/';
export async function loadTextures(renderer: THREE.WebGLRenderer, onProgress: (f: number) => void): Promise<Tex> {
  const files: [keyof Tex, string, boolean][] = [
    ['snowA', 'snow_a_col.webp', true], ['snowAN', 'snow_a_nr.webp', false],
    ['snowB', 'snow_b_col.webp', true], ['snowBN', 'snow_b_nr.webp', false],
    ['rock', 'rock_col.webp', true], ['rockN', 'rock_nr.webp', false],
    ['bark', 'bark_col.webp', true], ['barkN', 'bark_nr.webp', false],
    ['sky', 'sky.webp', true],
  ];
  const loader = new THREE.TextureLoader();
  let done = 0;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const out = {} as Tex;
  await Promise.all(files.map(async ([k, f, srgb]) => {
    let t: THREE.Texture;
    try {
      // nach 25 s aufgeben, damit ein hängender Download das Spiel nicht blockiert
      t = await Promise.race([
        loader.loadAsync(BASE + f),
        new Promise<never>((_, rej) => setTimeout(() => rej(new Error('Zeitüberschreitung')), 25000)),
      ]);
    } catch (err) {
      console.warn('Textur fehlt, nehme Ersatz:', f, err);
      // Ersatz: 1×1 Pixel (Farbe weiss, Normal flach), Spiel läuft weiter
      const flat = srgb ? [235, 240, 246, 255] : [128, 128, 200, 255];
      t = new THREE.DataTexture(new Uint8Array(flat), 1, 1);
      t.needsUpdate = true;
    }
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    out[k] = t;
    onProgress(++done / files.length);
  }));
  out.sky.wrapS = THREE.ClampToEdgeWrapping;
  out.sky.mapping = THREE.EquirectangularReflectionMapping;
  return out;
}

// Sonne passend zum Himmelsbild: Höhe 48°, Azimut aus dem HDR (u = 0.595), um SKY_ROT gedreht
export const SKY_ROT = -0.9;
export const SUN_DIR = (() => {
  const el = (48 * Math.PI) / 180;
  const az = (0.595 - 0.5) * Math.PI * 2 - SKY_ROT;
  return new THREE.Vector3(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el)).normalize();
})();
export const FOG_COLOR = new THREE.Color(0xb9c6d8);

export function setupSky(scene: THREE.Scene, renderer: THREE.WebGLRenderer, tex: Tex) {
  scene.background = tex.sky;
  scene.backgroundRotation.set(0, SKY_ROT, 0);
  scene.backgroundIntensity = 1.0;
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromEquirectangular(tex.sky).texture;
  pm.dispose();
  scene.environment = env;
  scene.environmentRotation.set(0, SKY_ROT, 0);
  scene.environmentIntensity = 0.55;
  scene.fog = new THREE.FogExp2(FOG_COLOR, 0.00042);
}

// ---------- Gelände-Shader: zwei Schneesorten + Fels (triplanar) ----------
const TERRAIN_GLSL = /* glsl */ `
uniform sampler2D tSnowA, tSnowAN, tSnowB, tSnowBN, tRock, tRockN;
uniform vec4 uHole; // Loch fürs Stollen-Portal (xyz, Radius)
uniform vec4 uHole2;
uniform vec4 uHole3;
varying vec3 vWPos; varying vec3 vWNrm; varying vec2 vBlend;
vec3 unpackN(vec3 t){ vec2 xy = t.xy * 2.0 - 1.0; return vec3(xy, sqrt(max(0.0, 1.0 - dot(xy, xy)))); }
float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
`;

export function terrainMaterial(tex: Tex) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
  const uniforms = {
    tSnowA: { value: tex.snowA }, tSnowAN: { value: tex.snowAN }, tSnowB: { value: tex.snowB }, tSnowBN: { value: tex.snowBN },
    tRock: { value: tex.rock }, tRockN: { value: tex.rockN },
    uHole: { value: new THREE.Vector4(0, -9999, 0, 0) }, uHole2: { value: new THREE.Vector4(0, -9999, 0, 0) },
    uHole3: { value: new THREE.Vector4(0, -9999, 0, 0) },
  };
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 blend;\nvarying vec3 vWPos; varying vec3 vWNrm; varying vec2 vBlend;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWNrm = normalize(mat3(modelMatrix) * objectNormal);
        vBlend = blend;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + TERRAIN_GLSL)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (distance(vWPos, uHole.xyz) < uHole.w || distance(vWPos, uHole2.xyz) < uHole2.w || distance(vWPos, uHole3.xyz) < uHole3.w) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 N0 = normalize(vWNrm);
        float camD = distance(cameraPosition, vWPos);
        // Schnee: zwei Massstäbe gegen sichtbare Kacheln
        vec2 uv1 = vWPos.xz / 3.5;
        vec2 uv2 = vec2(vWPos.x * 0.8 - vWPos.z * 0.6, vWPos.x * 0.6 + vWPos.z * 0.8) / 13.0;
        float macro = vnoise(vWPos.xz / 40.0);
        float mixS = smoothstep(0.35, 0.65, vnoise(vWPos.xz / 22.0 + 3.0));
        vec3 sA = mix(texture2D(tSnowA, uv1).rgb, texture2D(tSnowA, uv2).rgb, mixS);
        vec3 sB = mix(texture2D(tSnowB, uv1 * 0.8).rgb, texture2D(tSnowB, uv2).rgb, mixS);
        vec4 nA = mix(texture2D(tSnowAN, uv1), texture2D(tSnowAN, uv2), mixS);
        vec4 nB = mix(texture2D(tSnowBN, uv1 * 0.8), texture2D(tSnowBN, uv2), mixS);
        float piste = clamp(vBlend.x, 0.0, 1.0);
        vec3 snowCol = mix(sB, sA, piste) * (0.94 + macro * 0.1);
        vec4 snowNR = mix(nB, nA, piste);
        // Fels triplanar
        vec3 w = pow(abs(N0), vec3(4.0)); w /= (w.x + w.y + w.z);
        vec3 p = vWPos / 7.0;
        vec3 rc = texture2D(tRock, p.zy).rgb * w.x + texture2D(tRock, p.xz).rgb * w.y + texture2D(tRock, p.xy).rgb * w.z;
        vec4 rnx = texture2D(tRockN, p.zy), rny = texture2D(tRockN, p.xz), rnz = texture2D(tRockN, p.xy);
        float rockT = smoothstep(0.74, 0.58, N0.y + (vnoise(vWPos.xz / 9.0) - 0.5) * 0.18) + vBlend.y;
        rockT = clamp(rockT, 0.0, 1.0);
        diffuseColor.rgb = mix(snowCol, rc * 1.35, rockT);
        float roughMix = mix(snowNR.b, rnx.b * w.x + rny.b * w.y + rnz.b * w.z, rockT);
        // Normal in Weltkoordinaten zusammensetzen
        vec3 tnS = unpackN(snowNR.rgb);
        vec3 nS = normalize(N0 + vec3(tnS.x, 0.0, -tnS.y) * 0.9 * smoothstep(120.0, 10.0, camD));
        vec3 tx = unpackN(rnx.rgb), ty = unpackN(rny.rgb), tz = unpackN(rnz.rgb);
        vec3 nR = normalize(N0 + (vec3(0.0, tx.y, tx.x) * w.x + vec3(ty.x, 0.0, ty.y) * w.y + vec3(tz.x, tz.y, 0.0) * w.z) * 1.2);
        vec3 nWorld = normalize(mix(nS, nR, rockT));
      `)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(0.55, 1.0, roughMix);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(nWorld, 0.0)).xyz);`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        {
          vec3 V = normalize(cameraPosition - vWPos);
          vec3 c = floor(vWPos * 30.0);
          float r = fract(sin(dot(c + floor(V * 20.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
          float sp = step(0.997, r) * smoothstep(16.0, 3.0, camD) * (1.0 - rockT);
          gl_FragColor.rgb += sp * vec3(1.0, 0.97, 0.9) * 0.8;
        }`);
  };
  return mat;
}

/** Hauptgelände mit Blend-Attribut (Piste vs. Tiefschnee, Fels-Bias). */
export function makeTerrain(mat: THREE.Material, step = 2.5) {
  const nx = Math.round((X_MAX - X_MIN) / step), nz = Math.round((Z_MAX - Z_MIN) / step);
  const geo = new THREE.PlaneGeometry(X_MAX - X_MIN, Z_MAX - Z_MIN, nx, nz);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const cx = (X_MIN + X_MAX) / 2, cz = (Z_MIN + Z_MAX) / 2;
  const blend = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setXYZ(i, x, baseHeight(x, z), z);
    const e = Math.abs(x - pathX(z)) - PISTE_HALF;
    blend[i * 2] = 1 - Math.min(1, Math.max(0, (e + 2) / 8));
    blend[i * 2 + 1] = 0;
  }
  geo.setAttribute('blend', new THREE.BufferAttribute(blend, 2));
  geo.computeVertexNormals();
  geo.deleteAttribute('uv');
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

// ---------- Fern-Berge: ein grosses Mesh um die Strecke herum ----------
function ridged(x: number, z: number) {
  let s = 0, a = 1, f = 1 / 900, norm = 0;
  for (let o = 0; o < 6; o++) {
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
  const dx = Math.max(0, Math.abs(x) - X_MAX + 20), dz = Math.max(0, Z_MIN - z, z - Z_MAX);
  const d = Math.hypot(dx, dz);
  const ramp = Math.min(1, d / 1400);
  const inside = x > X_MIN + 10 && x < X_MAX - 10 && z > Z_MIN + 10 && z < Z_MAX - 10;
  if (inside) return base - 80;
  const r = ridged(x, z);
  return base + 20 + d * 0.12 + ramp * (r * 1100 - 150) + (z - zc) * -0.2;
}
export function makeFarMountains(mat: THREE.Material) {
  const size = 9000, seg = 220;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, (Z_MIN + Z_MAX) / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const blend = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    pos.setY(i, farHeight(x, z));
    blend[i * 2] = 0; blend[i * 2 + 1] = 0;
  }
  geo.setAttribute('blend', new THREE.BufferAttribute(blend, 2));
  geo.computeVertexNormals();
  // Fels erst ab grösserer Steilheit, damit die Gipfel verschneit bleiben
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) blend[i * 2 + 1] = nrm.getY(i) < 0.55 ? 0.25 : -0.15;
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  return mesh;
}

// ---------- Fichten: prozedural, Nadeln als Karten, Rinde als echte Textur ----------
function needleTexture() {
  const W = 256, H = 128;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d')!;
  const R = rng(5);
  g.clearRect(0, 0, W, H);
  // Hauptzweig von links nach rechts, Seitenzweige mit Nadeln
  const drawTwig = (x0: number, y0: number, x1: number, y1: number, depth: number) => {
    g.strokeStyle = '#3b2c20'; g.lineWidth = depth === 0 ? 2.2 : 1.1;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.floor(len / 1.6);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
      for (const side of [-1, 1]) {
        const a = Math.atan2(y1 - y0, x1 - x0) + side * (0.9 + R() * 0.5);
        const l = (5 + R() * 4) * (1 - t * 0.45) * (depth === 0 ? 1.15 : 0.85);
        const shade = 28 + R() * 30;
        g.strokeStyle = `rgb(${shade * 0.55 | 0},${(shade + 22) | 0},${(shade * 0.8 + 8) | 0})`;
        g.lineWidth = 1.05;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
      }
    }
    if (depth === 0) {
      for (let i = 1; i < 7; i++) {
        const t = i / 7.5;
        const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
        for (const side of [-1, 1]) {
          const l = (1 - t) * 52 + 12;
          drawTwig(x, y, x + l * 0.75, y + side * l * 0.5, 1);
        }
      }
    }
  };
  drawTwig(4, H / 2, W - 6, H / 2 + 4, 0);
  // Schnee oben auf den Nadeln
  const img = g.getImageData(0, 0, W, H);
  for (let y = 1; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, above = ((y - 2) * W + x) * 4;
    if (img.data[o + 3] > 0 && (y < 3 || img.data[above + 3] === 0) && R() < 0.75) {
      img.data[o] = 236; img.data[o + 1] = 242; img.data[o + 2] = 250;
    }
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function spruceGeometry(R: () => number) {
  const parts: THREE.BufferGeometry[] = [];
  const height = 9;
  const whorls = 16;
  for (let i = 0; i < whorls; i++) {
    const t = i / whorls;
    const y = 1.0 + t * (height - 1.2);
    const reach = (1 - t) * 3.0 + 0.35;
    const count = Math.max(4, Math.round(8 - t * 4));
    for (let j = 0; j < count; j++) {
      const a = (j / count) * Math.PI * 2 + R() * 0.6 + i * 0.7;
      const card = new THREE.PlaneGeometry(reach, reach * 0.55);
      card.translate(reach / 2, 0, 0);
      card.rotateX(Math.PI / 2 - 0.35 + R() * 0.2); // flach, leicht hängend
      card.rotateZ(-0.28 - t * 0.1);
      card.rotateY(a);
      card.translate(0, y, 0);
      parts.push(card);
    }
  }
  const top = new THREE.PlaneGeometry(0.9, 1.6);
  top.translate(0, height + 0.3, 0);
  parts.push(top, top.clone().rotateY(Math.PI / 2));
  const g = mergeGeos(parts);
  g.computeVertexNormals();
  // Normalen nach aussen/oben biegen, damit die Karten wie ein Volumen beleuchtet werden
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3(p.getX(i), (p.getY(i) - height * 0.45) * 0.5, p.getZ(i)).normalize();
    v.y += 0.6;
    v.normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
function mergeGeos(list: THREE.BufferGeometry[]) {
  let count = 0;
  for (const g of list) count += g.index ? g.index.count : g.attributes.position.count;
  const pos = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  let o = 0;
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    uv.set(g.attributes.uv.array as Float32Array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

export function makeSpruces(tex: Tex, density = 1) {
  const R = rng(17);
  const group = new THREE.Group();
  const needleMat = new THREE.MeshStandardMaterial({
    map: needleTexture(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, color: 0xe8efe8,
  });
  const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: needleMat.map, alphaTest: 0.45 });
  const trunkMat = new THREE.MeshStandardMaterial({ map: tex.bark, roughness: 0.95 });
  const variants = 3;
  const crowns = Array.from({ length: variants }, () => spruceGeometry(R));
  const trunk = new THREE.CylinderGeometry(0.1, 0.3, 9.5, 7, 1, true).translate(0, 4.75, 0);
  trunk.attributes.uv.array.forEach((_, i, a) => { if (i % 2 === 1) (a as Float32Array)[i] *= 4; });
  const use = trees.filter((_, i) => i % Math.round(1 / density) === 0);
  const buckets: typeof trees[] = Array.from({ length: variants }, () => []);
  use.forEach((t, i) => buckets[i % variants].push(t));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  buckets.forEach((list, vi) => {
    const crown = new THREE.InstancedMesh(crowns[vi], needleMat, list.length);
    crown.customDepthMaterial = depthMat;
    const tr = new THREE.InstancedMesh(trunk, trunkMat, list.length);
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, R() * Math.PI * 2);
      const sc = t.s * 0.85;
      m.compose(p.set(t.x, t.y - 0.3, t.z), q, s.set(sc, sc * (0.9 + R() * 0.3), sc));
      crown.setMatrixAt(i, m); tr.setMatrixAt(i, m);
    });
    crown.castShadow = true; crown.receiveShadow = true;
    tr.castShadow = true;
    group.add(crown, tr);
  });
  return group;
}

// ---------- Felsen: verformte Kugeln mit Fels-Textur ----------
export function makeRocks(tex: Tex) {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const p = geo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 3.1 + v.y * 1.7) * Math.cos(v.z * 2.3 - v.y) * 0.18 + Math.sin(v.x * 7 + v.z * 5) * 0.05;
    v.multiplyScalar(1 + n);
    v.y *= v.y < 0 ? 0.5 : 0.8;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: tex.rock, roughness: 0.95, color: 0xb8bcc4 });
  // Schnee oben auf den Felsen
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92,0.94,0.97), smoothstep(0.55, 0.8, normalize(vWN).y));');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pp = new THREE.Vector3();
  const e = new THREE.Euler();
  rocks.forEach((r, i) => {
    q.setFromEuler(e.set(r.ry * 0.2, r.ry, r.ry * 0.3));
    m.compose(pp.set(r.x, r.y, r.z), q, s.set(r.s * 1.3, r.s * 0.9, r.s * 1.1));
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = true; mesh.receiveShadow = true;
  // UVs für die Kugel: grob sphärisch
  return mesh;
}

