// Häuser aus Blender (blender/buildings.py): Bergrestaurant und Blockhütten, an den Stellen aus world.ts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildings } from './world';

export interface BuildingSet { group: THREE.Group; windowGlow: THREE.Color[]; src: THREE.Object3D }

function signTexture(text: string) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 84;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#f3ead8'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = '#5a3418';
  g.font = '800 54px "Archivo", "Arial Black", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, cv.width / 2, cv.height / 2 + 3, cv.width - 30);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
let glassMat: THREE.MeshStandardMaterial | null = null;
function bakeObject(src: THREE.Object3D) {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const body: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [];
  src.traverse((o) => {
    const me = o as THREE.Mesh;
    if (!me.isMesh) return;
    const m = me.material as THREE.MeshStandardMaterial;
    const g = me.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, me.matrixWorld));
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (m.name === 'window') { glassMat = m; glass.push(g.index ? g.toNonIndexed() : g); return; }
    const n = g.index ? g.toNonIndexed() : g;
    const c = new Float32Array(n.attributes.position.count * 3);
    for (let i = 0; i < c.length; i += 3) { c[i] = m.color.r; c[i + 1] = m.color.g; c[i + 2] = m.color.b; }
    n.setAttribute('color', new THREE.BufferAttribute(c, 3));
    body.push(n);
  });
  src.clear();
  src.add(new THREE.Mesh(mergeGeometries(body), bodyMat));
  if (glass.length && glassMat) src.add(new THREE.Mesh(mergeGeometries(glass), glassMat));
}

export async function makeBuildings(url: string): Promise<BuildingSet> {
  const gltf = await new GLTFLoader().loadAsync(url);
  const group = new THREE.Group();
  const windowGlow: THREE.Color[] = [];
  gltf.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m || !m.isMeshStandardMaterial) return;
    m.roughness = 0.9; m.metalness = 0;
    if (m.name === 'window') {
      m.emissive = new THREE.Color(0, 0, 0);
      windowGlow.push(m.emissive);
    }
  });
  // Jedes Haus aus Blender hat ~15 Materialien = 15 Draw Calls (plus Umriss und Schatten).
  // Darum: alles ausser Fenstern zu einem Mesh mit Vertex-Farben zusammenfassen.
  for (const name of ['restaurant', 'hut', 'station']) {
    const src = gltf.scene.getObjectByName(name);
    if (src) bakeObject(src);
  }
  const sign = new THREE.MeshBasicMaterial({ map: signTexture('Bergrestaurant'), toneMapped: false });
  for (const b of buildings) {
    const src = gltf.scene.getObjectByName(b.kind);
    if (!src) continue;
    const o = src.clone();
    o.position.set(b.x, b.y, b.z);
    o.rotation.set(0, b.yaw, 0);
    o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    if (b.kind === 'restaurant') {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 0.78), sign);
      p.position.set(0, 7.55, 5.73);
      p.userData.noOutline = true;
      o.add(p);
    }
    group.add(o);
  }
  return { group, windowGlow, src: gltf.scene };
}

/** Fenster leuchten in der Dämmerung warm. */
export function updateWindows(set: BuildingSet, night: number) {
  const k = Math.max(0, night) * 0.9;
  for (const c of set.windowGlow) c.setRGB(1.0 * k, 0.62 * k, 0.25 * k);
}

/** Stationshäuser der Sesselbahn an die Stellen aus lift.ts setzen. */
export function addStations(set: BuildingSet, spots: { x: number; y: number; z: number; yaw: number }[]) {
  const src = set.src.getObjectByName('station');
  if (!src) return;
  const sign = new THREE.MeshBasicMaterial({ map: signTexture('Sesselbahn'), toneMapped: false });
  for (const s of spots) {
    const o = src.clone();
    o.position.set(s.x, s.y, s.z);
    o.rotation.set(0, s.yaw, 0);
    o.traverse((c) => { if ((c as THREE.Mesh).isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 0.62), sign);
    p.position.set(-0.9, 3.65, 4.15);
    p.userData.noOutline = true;
    o.add(p);
    set.group.add(o);
  }
}
