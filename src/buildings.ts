// Häuser aus Blender (blender/buildings.py): Bergrestaurant und Blockhütten, an den Stellen aus world.ts.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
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
