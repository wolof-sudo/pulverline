// Gezeichneter Look: Toon-Licht in Stufen und dunkle Umrisslinien (Inverted Hull).
import * as THREE from 'three';
import { addFogUniforms } from './aerial';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Drei Lichtstufen: Schatten, Halbton, Licht. */
export const gradientMap = (() => {
  const data = new Uint8Array([110, 110, 110, 255, 185, 185, 185, 255, 255, 255, 255, 255]);
  const t = new THREE.DataTexture(data, 3, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

/** Weichere Stufen fürs Gelände: grosse Flächen sollen nicht an Dreieckskanten hart umspringen. */
export const softGradient = (() => {
  const v = [125, 175, 222, 242, 255, 255];
  const data = new Uint8Array(v.flatMap((x) => [x, x, x, 255]));
  const t = new THREE.DataTexture(data, v.length, 1);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

/** Ersetzt Standard-Materialien durch Toon-Materialien (gleiche Farbe, gleiche Shader-Erweiterungen). */
export function toonify(root: THREE.Object3D) {
  const cache = new Map<THREE.Material, THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.userData.outline) return;
    const conv = (m: THREE.Material) => {
      if (!(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) return m;
      let n = cache.get(m);
      if (!n) {
        const s = m as THREE.MeshStandardMaterial;
        const t = new THREE.MeshToonMaterial({
          color: s.color, map: s.map, vertexColors: s.vertexColors, side: s.side, transparent: s.transparent,
          opacity: s.opacity, depthWrite: s.depthWrite, alphaTest: s.alphaTest, emissive: s.emissive,
          emissiveIntensity: s.emissiveIntensity, gradientMap, fog: s.fog,
        });
        t.onBeforeCompile = s.onBeforeCompile;
        t.customProgramCacheKey = s.customProgramCacheKey;
        t.userData = s.userData;
        n = t;
        cache.set(m, n);
      }
      return n;
    };
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(conv) : conv(mesh.material);
  });
  return cache;
}

const OUTLINE = new THREE.Color(0x1a2233);
const mats = new Map<number, THREE.MeshBasicMaterial>();
/** Umriss-Material: schiebt Rückseiten entlang der Normale nach aussen, Dicke bleibt auf dem Bildschirm etwa gleich. */
export function outlineMaterial(px = 1) {
  let m = mats.get(px);
  if (m) return m;
  m = new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uThick = { value: px };
    addFogUniforms(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uThick;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 on = normal;
        #ifdef USE_INSTANCING
          on = mat3(instanceMatrix) * on;
        #endif
        vec3 nV = normalize(normalMatrix * on);
        mvPosition.xyz += nV * uThick * clamp(-mvPosition.z, 2.0, 400.0) * 0.0018;
        gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'outline' + px;
  mats.set(px, m);
  return m;
}

const hullCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** Geometrie mit verschweissten Ecken und weichen Normalen, damit der Umriss keine Lücken hat. */
function hullGeometry(g: THREE.BufferGeometry) {
  let h = hullCache.get(g);
  if (h) return h;
  const c = new THREE.BufferGeometry();
  c.setAttribute('position', g.attributes.position);
  if (g.index) c.setIndex(g.index);
  h = mergeVertices(c, 1e-3);
  h.computeVertexNormals();
  hullCache.set(g, h);
  return h;
}

/** Hängt an jedes passende Mesh einen Umriss an (als Kind, folgt also jeder Bewegung). */
export function addOutlines(root: THREE.Object3D, px = 1, filter: (m: THREE.Mesh) => boolean = () => true) {
  const list: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.userData.outline || m.userData.noOutline) return;
    const mat = m.material as THREE.Material;
    if (mat.transparent || (m as unknown as THREE.Points).isPoints) return;
    if (filter(m)) list.push(m);
  });
  for (const m of list) {
    const geo = hullGeometry(m.geometry);
    let o: THREE.Mesh;
    if ((m as THREE.InstancedMesh).isInstancedMesh) {
      const im = m as THREE.InstancedMesh;
      const oi = new THREE.InstancedMesh(geo, outlineMaterial(px), im.count);
      oi.instanceMatrix = im.instanceMatrix;
      oi.frustumCulled = im.frustumCulled;
      o = oi;
    } else o = new THREE.Mesh(geo, outlineMaterial(px));
    o.userData.outline = true;
    o.castShadow = false; o.receiveShadow = false;
    o.matrixAutoUpdate = true;
    m.add(o);
  }
}
