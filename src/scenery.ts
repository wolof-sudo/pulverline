// Stilisierter Look: Himmel, Licht, Schnee-Gelände, Bäume, Felsen, Kicker, Tore, Berge.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  X_MIN, X_MAX, Z_MIN, Z_MAX, PISTE_HALF, FINISH_Z,
  baseHeight, groundHeight, pathX, pistes, PIPE, PIPE_HALF, PIPE_LIP_D, pipeX, pipeHeight, nearestPiste, pathYaw, kickers, kickerHeight, gates, trees, rocks, rng,
} from './world';

export const PALETTE = {
  horizon: new THREE.Color(0xdfe9f3),
  zenith: new THREE.Color(0x3d7fd6),
  sun: new THREE.Color(0xfff0dc),
  sky: new THREE.Color(0x9ec4f5),     // Himmelslicht = blaue Schatten
  bounce: new THREE.Color(0xf2ece4),
  snow: new THREE.Color(0xf6f8fb),
  snowOff: new THREE.Color(0xe9eff8),
  rock: new THREE.Color(0x6f7a8c),
  accent: 0xff6a2b,
};
export const SUN_DIR = new THREE.Vector3(-0.45, 0.62, 0.62).normalize();

export function makeSky() {
  const geo = new THREE.SphereGeometry(4500, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      uHorizon: { value: PALETTE.horizon }, uZenith: { value: PALETTE.zenith },
      uSun: { value: SUN_DIR },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uSun; varying vec3 vDir;
      void main(){
        float h = clamp(vDir.y, -0.2, 1.0);
        vec3 c = mix(uHorizon, uZenith, pow(max(h,0.0), 0.55));
        float s = max(dot(normalize(vDir), uSun), 0.0);
        c += vec3(1.0,0.86,0.66) * (pow(s, 600.0) * 3.0 + pow(s, 12.0) * 0.18);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}

export function makeLights(scene: THREE.Scene) {
  const hemi = new THREE.HemisphereLight(PALETTE.sky, PALETTE.bounce, 1.15);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(PALETTE.sun, 2.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -45; c.right = 45; c.top = 45; c.bottom = -45; c.near = 1; c.far = 320;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  return { hemi, sun };
}

// Feine Körnung im Schnee als Normal-Map
function snowNormalMap() {
  const N = 256;
  const R = rng(3);
  const hgt = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) hgt[i] = R();
  // leicht weichzeichnen
  const blur = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) s += hgt[((y + j + N) % N) * N + ((x + i + N) % N)];
    blur[y * N + x] = s / 9;
  }
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = blur[y * N + ((x + 1) % N)] - blur[y * N + ((x - 1 + N) % N)];
    const dy = blur[((y + 1) % N) * N + x] - blur[((y - 1 + N) % N) * N + x];
    const v = new THREE.Vector3(-dx * 2.2, -dy * 2.2, 1).normalize();
    const o = (y * N + x) * 4;
    data[o] = (v.x * 0.5 + 0.5) * 255; data[o + 1] = (v.y * 0.5 + 0.5) * 255; data[o + 2] = (v.z * 0.5 + 0.5) * 255; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Schnee: Standard-Material + Glitzer, der mit dem Blickwinkel funkelt. */
export function snowMaterial(sparkle = true) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.82, metalness: 0,
    normalMap: snowNormalMap(), normalScale: new THREE.Vector2(0.45, 0.45),
  });
  if (sparkle) {
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
        .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vWPos;
          float sparkHash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
          {
            float dist = distance(cameraPosition, vWPos);
            vec3 V = normalize(cameraPosition - vWPos);
            float r = sparkHash(floor(vWPos * 28.0) + floor(V * 18.0));
            float sp = step(0.9965, r) * smoothstep(18.0, 3.0, dist);
            gl_FragColor.rgb += sp * vec3(1.0, 0.97, 0.9) * 0.7;
          }`);
    };
  }
  return mat;
}

export function makeTerrain() {
  const sx = 2.5, sz = 2.5;
  const nx = Math.round((X_MAX - X_MIN) / sx), nz = Math.round((Z_MAX - Z_MIN) / sz);
  const geo = new THREE.PlaneGeometry(X_MAX - X_MIN, Z_MAX - Z_MIN, nx, nz);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const cx = (X_MIN + X_MAX) / 2, cz = (Z_MIN + Z_MAX) / 2;
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setXYZ(i, x, baseHeight(x, z), z);
    uv.setXY(i, x / 6, z / 6);
  }
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const e = Math.abs(x - pathX(z)) - PISTE_HALF;
    const ny = nrm.getY(i);
    c.copy(PALETTE.snow).lerp(PALETTE.snowOff, Math.min(1, Math.max(0, e / 12)));
    // Fels an steilen Wänden
    const rockT = Math.min(1, Math.max(0, (0.66 - ny) / 0.12));
    c.lerp(PALETTE.rock, rockT * 0.85);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, snowMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

function colorize(g: THREE.BufferGeometry, fn: (y: number, i: number) => THREE.Color) {
  const p = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = fn(p.getY(i), i);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export function makeTrees() {
  const green = new THREE.Color(0x1d5a4a), dark = new THREE.Color(0x15403a), white = new THREE.Color(0xf2f6fb);
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.16, 0.22, 1.4, 6).translate(0, 0.7, 0).toNonIndexed();
  parts.push(colorize(trunk, () => new THREE.Color(0x5a3d2b)));
  const tiers = [[1.9, 2.8, 1.2], [1.5, 2.4, 2.6], [1.05, 2.0, 3.9]];
  for (const [r, h, y] of tiers) {
    const cone = new THREE.ConeGeometry(r, h, 7, 1).translate(0, y + h / 2, 0).toNonIndexed();
    parts.push(colorize(cone, (vy) => {
      const t = (vy - y) / h;
      return new THREE.Color().copy(dark).lerp(green, t).lerp(white, t > 0.95 ? 0.85 : t > 0.5 ? 0.12 : 0);
    }));
  }
  const geo = mergeGeometries(parts);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
  const mesh = new THREE.InstancedMesh(geo, mat, trees.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const R = rng(11);
  trees.forEach((t, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * Math.PI * 2);
    const sy = t.s * (0.9 + R() * 0.35);
    m.compose(p.set(t.x, t.y - 0.2, t.z), q, s.set(t.s, sy, t.s));
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function makeRocks() {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0x7c8698, flatShading: true, roughness: 1 });
  const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const e = new THREE.Euler();
  rocks.forEach((r, i) => {
    q.setFromEuler(e.set(r.ry * 0.3, r.ry, r.ry * 0.7));
    m.compose(p.set(r.x, r.y, r.z), q, s.set(r.s * 1.2, r.s * 0.7, r.s));
    mesh.setMatrixAt(i, m);
  });
  mesh.castShadow = true; mesh.receiveShadow = true;
  return mesh;
}

/** Pistenmarkierungen: orange Stangen links und rechts. */
export function makeMarkers() {
  const geo = new THREE.CylinderGeometry(0.05, 0.05, 1.8, 5).translate(0, 0.9, 0);
  const tip = new THREE.CylinderGeometry(0.055, 0.055, 0.5, 5).translate(0, 1.55, 0);
  const g = mergeGeometries([colorize(geo.toNonIndexed(), () => new THREE.Color(PALETTE.accent)), colorize(tip.toNonIndexed(), () => new THREE.Color(0x1a1f2b))]);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  const pts: THREE.Vector3[] = [];
  for (const p of pistes) {
    for (let z = Math.max(-40, p.z0 + 10); z < Math.min(FINISH_Z + 60, p.z1 - 20); z += 22) {
      for (const side of [-1, 1]) {
        const x = p.x(z) + side * (p.half + 2.5);
        // keine Stangen mitten in einer anderen Piste (Abzweigung, Zusammenfluss)
        if (nearestPiste(x, z).edge < 1) continue;
        pts.push(new THREE.Vector3(x, baseHeight(x, z), z));
      }
    }
  }
  const mesh = new THREE.InstancedMesh(g, mat, pts.length);
  const m = new THREE.Matrix4();
  pts.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)));
  mesh.castShadow = true;
  return mesh;
}

export function makeKickers(terrainMat?: THREE.Material) {
  const group = new THREE.Group();
  const flagPole = new THREE.CylinderGeometry(0.035, 0.035, 2.4, 5).translate(0, 1.2, 0);
  const flagTri = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(0, -0.3, 0), new THREE.Vector3(0.75, 0, 0)]);
  flagTri.computeVertexNormals();
  const flagPoleMat = new THREE.MeshStandardMaterial({ color: 0x15181f });
  const flagMatA = new THREE.MeshBasicMaterial({ color: 0xff7a1a, side: THREE.DoubleSide });
  const flagMatB = new THREE.MeshBasicMaterial({ color: 0x2f6fe4, side: THREE.DoubleSide });
  const mat = terrainMat ?? snowMaterial(true);
  const lipMat = new THREE.MeshStandardMaterial({ color: 0x2f6fe4, roughness: 0.6 });
  for (const k of kickers) {
    const ext = k.W / 2 + 2.2;
    const L = k.L + 1.2;
    const nu = Math.ceil(L / 0.2), nw = Math.ceil((ext * 2) / 0.3);
    const geo = new THREE.PlaneGeometry(1, 1, nw, nu);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const w = pos.getX(i) * ext * 2;
      const u = -k.L - 0.3 + (pos.getY(i) + 0.5) * L;
      const x = k.x + u * k.sin + w * k.cos;
      const z = k.z + u * k.cos - w * k.sin;
      const kh = kickerHeight(x, z);
      pos.setXYZ(i, x, baseHeight(x, z) + kh + (kh > 0.01 ? 0.02 : -0.08), z);
      // Lippe mit blauer Linie markiert
      const lip = Math.abs(u) < 0.25 && Math.abs(w) < k.W / 2;
      // Rampe leicht kühler und zur Lippe hin dunkler gestreift, damit die Form im hellen Schnee lesbar ist
      const ramp = kh > 0.05 ? Math.min(1, kh / k.H) : 0;
      const c = lip ? new THREE.Color(0x2f6fe4) : new THREE.Color(0xf8fafd).lerp(new THREE.Color(0xc9d6ea), ramp * 0.8 + (Math.abs(Math.abs(w) - k.W / 2) < 0.35 && kh > 0.05 ? 0.4 : 0));
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // für den Gelände-Shader: alles Piste, kein Fels
    const bl = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) bl[i * 2] = 1;
    geo.setAttribute('blend', new THREE.BufferAttribute(bl, 2));
    if (terrainMat) {
      // blaue Markierung an der Lippe
      const lip = new THREE.Mesh(new THREE.BoxGeometry(k.W, 0.05, 0.22), lipMat);
      const lx = k.x, lz = k.z;
      lip.position.set(lx, baseHeight(lx, lz) + kickerHeight(lx, lz) + 0.02, lz);
      lip.rotation.y = Math.atan2(k.sin, k.cos);
      group.add(lip);
      // Fähnchen links und rechts der Lippe: Kicker schon von weitem lesbar
      for (const side of [-1, 1]) {
        const w = side * (k.W / 2 + 0.9);
        const fx = k.x + w * k.cos, fz = k.z - w * k.sin;
        const y0 = baseHeight(fx, fz) + kickerHeight(fx, fz);
        const pole = new THREE.Mesh(flagPole, flagPoleMat); pole.position.set(fx, y0, fz);
        const fl = new THREE.Mesh(flagTri, side < 0 ? flagMatA : flagMatB);
        fl.position.set(fx, y0 + 2.1, fz); fl.rotation.y = Math.atan2(k.sin, k.cos) + Math.PI / 2 * side;
        fl.userData.noOutline = true;
        group.add(pole, fl);
      }
    }
    geo.computeVertexNormals();
    // Dreiecke zeigen nach oben?
    const idx = geo.index!;
    const n0 = geo.attributes.normal.getY(0);
    if (n0 < 0) {
      for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, a); }
      geo.computeVertexNormals();
    }
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true; mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Halfpipe: eigenes, feines Gitter über dem Gelände (das Gelände-Mesh ist dafür zu grob). */
export function makePipe(terrainMat: THREE.Material) {
  const group = new THREE.Group();
  const P = PIPE, half = PIPE_HALF + 1;
  const nz = Math.ceil((P.z1 - P.z0) / 1.0), nw = Math.ceil((half * 2) / 0.35);
  const geo = new THREE.PlaneGeometry(1, 1, nw, nz);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color(), snowC = new THREE.Color(0xf6f9fd), wallC = new THREE.Color(0xb8c8e2);
  for (let i = 0; i < pos.count; i++) {
    const w = pos.getX(i) * half * 2;
    const z = P.z0 + (pos.getY(i) + 0.5) * (P.z1 - P.z0);
    const x = pipeX(z) + w;
    const ph = pipeHeight(x, z);
    pos.setXYZ(i, x, baseHeight(x, z) + ph + (ph > 0.01 ? 0.03 : -0.1), z);
    const e = Math.abs(w) - P.B;
    // Wände kühler, steilster Teil am dunkelsten, blaue Kante an der Lippe
    const steep = e > 0 && e < PIPE_LIP_D - P.B ? Math.min(1, ph / P.D) : 0;
    c.copy(snowC).lerp(wallC, steep * 0.9);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const bl = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) bl[i * 2] = 1;
  geo.setAttribute('blend', new THREE.BufferAttribute(bl, 2));
  geo.computeVertexNormals();
  if (geo.attributes.normal.getY(0) < 0) {
    const idx = geo.index!;
    for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, a); }
    geo.computeVertexNormals();
  }
  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.receiveShadow = true;
  group.add(mesh);
  // Schmale blaue Kante (Coping) direkt auf der Lippe, je Seite ein Band 0.22 m
  const lipMat = new THREE.MeshBasicMaterial({ color: 0x2f6fe4 });
  for (const sd of [-1, 1]) {
    const v: number[] = [], ix: number[] = [];
    let k = 0;
    for (let z = P.z0; z <= P.z1; z += 1, k++) {
      for (const o of [-0.11, 0.11]) {
        const x = pipeX(z) + sd * (PIPE_LIP_D + o);
        v.push(x, baseHeight(x, z) + pipeHeight(x, z) + 0.06, z);
      }
      if (k > 0) { const a = (k - 1) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex(ix);
    const m = new THREE.Mesh(g, lipMat); m.material.side = THREE.DoubleSide;
    group.add(m);
  }
  return group;
}

function flagTexture(color: number) {
  const cv = document.createElement('canvas');
  cv.width = 64; cv.height = 64;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#' + color.toString(16).padStart(6, '0');
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.fillRect(0, 26, 64, 12);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export interface GateView { group: THREE.Group; mats: THREE.MeshStandardMaterial[]; }
export function makeGates(): GateView[] {
  const pole = new THREE.CylinderGeometry(0.045, 0.045, 2.2, 6).translate(0, 1.1, 0);
  const flag = new THREE.PlaneGeometry(1.1, 0.8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  return gates.map((g) => {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ map: flagTexture(g.color), side: THREE.DoubleSide, roughness: 0.7 });
    const mats = [mat];
    const yaw = pathYaw(g.z);
    for (const side of [-1, 1]) {
      const x = g.x + side * g.half;
      const y = groundHeight(x, g.z);
      // zwei Stangen mit Fahne dazwischen, quer zur Strecke
      const inner = new THREE.Mesh(pole, poleMat), outer = new THREE.Mesh(pole, poleMat);
      inner.position.set(x, y, g.z);
      const ox = x + side * 1.1;
      outer.position.set(ox, groundHeight(ox, g.z), g.z);
      const f = new THREE.Mesh(flag, mat);
      f.position.set(x + side * 0.55, y + 1.65, g.z);
      f.rotation.y = yaw * 0.3;
      inner.castShadow = outer.castShadow = f.castShadow = true;
      group.add(inner, outer, f);
    }
    return { group, mats };
  });
}

function bannerTexture(text: string, sub: string, bg: string) {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 160;
  const g = cv.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 160);
  g.fillStyle = '#fff';
  g.font = '700 92px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 512, 70);
  g.font = '600 30px "Barlow", sans-serif';
  g.globalAlpha = 0.8;
  g.fillText(sub, 512, 132);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeArch(z: number, text: string, sub: string, bg: string, px: (z: number) => number = pathX, halfW = PISTE_HALF) {
  const g = new THREE.Group();
  const x0 = px(z);
  const yaw = px === pathX ? pathYaw(z) : Math.atan2(px(z + 0.5) - px(z - 0.5), 1);
  const half = halfW * 0.55;
  const postGeo = new THREE.BoxGeometry(0.5, 6, 0.5).translate(0, 3, 0);
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2a3d6b, roughness: 0.6 });
  const ys: number[] = [];
  for (const side of [-1, 1]) {
    const x = x0 + side * half * Math.cos(yaw), zz = z - side * half * Math.sin(yaw);
    const y = baseHeight(x, zz);
    ys.push(y);
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(x, y - 0.3, zz);
    post.castShadow = true;
    g.add(post);
  }
  const top = Math.max(...ys) + 5.2;
  const bannerMat = new THREE.MeshStandardMaterial({ map: bannerTexture(text, sub, bg), side: THREE.DoubleSide });
  const banner = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.5, 1.6, 0.25), [postMat, postMat, postMat, postMat, bannerMat, bannerMat]);
  banner.position.set(x0, top, z);
  banner.rotation.y = yaw;
  banner.castShadow = true;
  g.add(banner);
  return g;
}

/** Ferne Berge als Kulisse, mit Dunst vorgefärbt (kein Fog, damit sie sichtbar bleiben). */
export function makeMountains() {
  const R = rng(21);
  const group = new THREE.Group();
  const center = new THREE.Vector3(0, baseHeight(0, 700) - 150, 700);
  const rockC = new THREE.Color(0x5b6d8a), snowC = new THREE.Color(0xf3f7fc);
  for (let ring = 0; ring < 3; ring++) {
    const count = 16 + ring * 5;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + R() * 0.2;
      const rad = 1500 + ring * 650 + R() * 300;
      const h = 380 + R() * 520 + ring * 220;
      const r = 600 + R() * 450;
      const ig = new THREE.ConeGeometry(r, h, 7 + Math.floor(R() * 3), 4);
      // Zacken auf dem indizierten Mesh, damit die Flächen zusammenhängend bleiben
      const ip = ig.attributes.position as THREE.BufferAttribute;
      const moved = new Map<string, [number, number, number]>();
      for (let j = 0; j < ip.count; j++) {
        const x = ip.getX(j), y = ip.getY(j), z = ip.getZ(j);
        if (y > h / 2 - 1) continue;
        const key = `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`;
        let m = moved.get(key);
        if (!m) { const k = 1 + (R() - 0.5) * 0.3; m = [x * k, y + (R() - 0.5) * h * 0.06, z * k]; moved.set(key, m); }
        ip.setXYZ(j, m[0], m[1], m[2]);
      }
      const geo = ig.toNonIndexed();
      const haze = 0.45 + ring * 0.15;
      const snowLine = -h * 0.15 + R() * h * 0.2;
      colorize(geo, (y) => new THREE.Color().copy(y > snowLine ? snowC : rockC).lerp(PALETTE.horizon, haze));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, fog: false }));
      mesh.position.set(center.x + Math.sin(a) * rad, center.y + h / 2 - 200, center.z + Math.cos(a) * rad);
      mesh.rotation.y = R() * 6;
      group.add(mesh);
    }
  }
  return group;
}

