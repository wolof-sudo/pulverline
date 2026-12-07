// Stilisierter Low-Poly-Look: klare Flächen (Flat Shading), Vertex-Farben statt Texturen,
// weiches Licht, Verlaufs-Himmel. Lädt nichts nach, ist scharf auf jeder Auflösung und schont die GPU.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { X_MIN, X_MAX, Z_MIN, Z_MAX, PISTE_HALF, baseHeight, baseNormal, pathX, trees, rocks, rng } from './world';

export const SUN_DIR = new THREE.Vector3(-0.42, 0.72, 0.55).normalize();
export const SKY = { top: new THREE.Color(0x3d8fe0), horizon: new THREE.Color(0xd7ebfa), fog: new THREE.Color(0xd2e5f6) };
const C = {
  powder: new THREE.Color(0xfbfdff),
  piste: new THREE.Color(0xe6eef9),
  shadeSnow: new THREE.Color(0xdbe6f5),
  rock: new THREE.Color(0x7a8399),
  rock2: new THREE.Color(0x8f8a99),
  tree: new THREE.Color(0x2f6e52),
  tree2: new THREE.Color(0x3f8560),
  trunk: new THREE.Color(0x6e4a33),
};

// ---------- Himmel ----------
export function setupSky(scene: THREE.Scene) {
  const geo = new THREE.SphereGeometry(20000, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: SKY.top }, hor: { value: SKY.horizon }, sun: { value: SUN_DIR } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: `uniform vec3 top, hor, sun; varying vec3 vDir;
      void main(){
        float h = max(vDir.y, 0.0);
        vec3 c = mix(hor, top, pow(h, 0.55));
        float s = max(dot(normalize(vDir), normalize(sun)), 0.0);
        c += vec3(1.0, 0.93, 0.8) * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(geo, mat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  sky.onBeforeRender = (_r, _s, cam) => sky.position.copy(cam.position);
  scene.add(sky);
  scene.background = SKY.horizon.clone();
  scene.fog = new THREE.FogExp2(SKY.fog, 0.00026);

  const hemi = new THREE.HemisphereLight(0xdcecff, 0x9aa9bf, 1.45);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -50; c.right = 50; c.top = 50; c.bottom = -50; c.near = 1; c.far = 340;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.06;
  sun.shadow.radius = 3;
  scene.add(hemi, sun, sun.target);
  return { hemi, sun };
}

// ---------- Gelände ----------
/** Material mit Vertex-Farben und Flat Shading; schneidet Löcher für die Stollen-Mündungen aus. */
export function terrainMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, metalness: 0 });
  const uniforms = {
    uHole: { value: new THREE.Vector4(0, -9999, 0, 0) },
    uHole2: { value: new THREE.Vector4(0, -9999, 0, 0) },
    uHole3: { value: new THREE.Vector4(0, -9999, 0, 0) },
  };
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; uniform vec4 uHole, uHole2, uHole3;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (distance(vWPos, uHole.xyz) < uHole.w || distance(vWPos, uHole2.xyz) < uHole2.w || distance(vWPos, uHole3.xyz) < uHole3.w) discard;`);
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
  geo = geo.toNonIndexed();
  colorFaces(geo, (x, _y, z, _ny, out) => {
    // glatte Normale statt Dreiecks-Normale: keine Zebra-Streifen an der Fels-Grenze
    const ny = baseNormal(x, z).y;
    const e = Math.abs(x - pathX(z)) - PISTE_HALF;
    const j = (hash(x, z) - 0.5) * 0.035;
    const blob = Math.sin(x * 0.045 + Math.sin(z * 0.03) * 2) * Math.cos(z * 0.04 + x * 0.01);
    const rockT = ny < 0.62 + blob * 0.08;
    if (rockT) out.copy(hash(x * 0.3, z * 0.3) > 0.5 ? C.rock : C.rock2);
    else if (e < 0) {
      out.copy(C.piste);
      // gewalzte Spur: leichte Streifen quer zur Fahrrichtung
      if (Math.floor(z / 7) % 2 === 0) out.offsetHSL(0, 0, -0.012);
    } else out.copy(C.powder).lerp(C.shadeSnow, Math.min(1, Math.max(0, (0.92 - ny) * 3)));
    out.offsetHSL(0, 0, j);
  });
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
    if (ny < 0.62 || (y < snowLine && ny < 0.8)) out.copy(hash(x, z) > 0.5 ? C.rock : C.rock2).offsetHSL(0, 0, 0.04);
    else out.copy(C.powder).lerp(C.shadeSnow, Math.min(1, (0.95 - ny) * 2.5));
    out.offsetHSL(0, 0, (hash(z, x) - 0.5) * 0.04);
  });
  geo.computeVertexNormals();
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
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
  const variants = 3;
  const geos = Array.from({ length: variants }, () => { const g = treeGeometry(R); g.computeVertexNormals(); return g; });
  const use = trees.filter((_, i) => i % Math.max(1, Math.round(1 / density)) === 0);
  const buckets: typeof trees[] = Array.from({ length: variants }, () => []);
  use.forEach((t, i) => buckets[i % variants].push(t));
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  buckets.forEach((list, vi) => {
    const mesh = new THREE.InstancedMesh(geos[vi], mat, list.length);
    list.forEach((t, i) => {
      q.setFromAxisAngle(up, R() * Math.PI * 2);
      const sc = t.s * 0.95;
      m.compose(p.set(t.x, t.y - 0.3, t.z), q, s.set(sc, sc * (0.9 + R() * 0.35), sc));
      mesh.setMatrixAt(i, m);
    });
    mesh.castShadow = true; mesh.receiveShadow = true;
    group.add(mesh);
  });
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
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pp = new THREE.Vector3(), e = new THREE.Euler();
  rocks.forEach((r, i) => {
    q.setFromEuler(e.set(r.ry * 0.2, r.ry, r.ry * 0.3));
    m.compose(pp.set(r.x, r.y, r.z), q, s.set(r.s * 1.3, r.s * 0.9, r.s * 1.1));
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}
