// Snowpark: Rails (Stangen) und Boxen zum Sliden. Die Daten liegen in world.ts (rails), hier nur das Aussehen.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rails, baseHeight } from './world';

function col(g: THREE.BufferGeometry, hex: number) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

export function makeRails() {
  const parts: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  for (const r of rails) {
    const mid = r.a.clone().lerp(r.b, 0.5);
    // Ausrichtung: lokale z-Achse entlang der Rail (inkl. Neigung)
    q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), r.dir);
    if (r.kind === 'rail') {
      const bar = new THREE.CylinderGeometry(0.06, 0.06, r.len, 8).rotateX(Math.PI / 2);
      parts.push(col(bar, 0xd9dee8).applyMatrix4(m.compose(mid, q, new THREE.Vector3(1, 1, 1))));
      // Stützen alle ~3 m bis in den Boden
      const n = Math.max(2, Math.round(r.len / 3.2));
      for (let i = 0; i <= n; i++) {
        const p = r.a.clone().lerp(r.b, i / n);
        const gy = baseHeight(p.x, p.z) - 0.3;
        const h = p.y - gy;
        parts.push(col(new THREE.CylinderGeometry(0.05, 0.05, h, 6).translate(p.x, gy + h / 2 - 0.04, p.z), 0xff7a1a));
      }
      // Fussplatten
      for (const p of [r.a, r.b]) {
        const gy = baseHeight(p.x, p.z);
        parts.push(col(new THREE.BoxGeometry(0.7, 0.1, 0.7).translate(p.x, gy + 0.02, p.z), 0x2a3040));
      }
    } else {
      // Box: Deckplatte, Körper bis unter den Boden
      const top = new THREE.BoxGeometry(r.half * 2, 0.08, r.len).translate(0, -0.04, 0);
      parts.push(col(top, 0x2f6fe4).applyMatrix4(m.compose(mid, q, new THREE.Vector3(1, 1, 1))));
      const body = new THREE.BoxGeometry(r.half * 2 - 0.1, 1.2, r.len).translate(0, -0.68, 0);
      parts.push(col(body, 0xf2f5fa).applyMatrix4(m.compose(mid, q, new THREE.Vector3(1, 1, 1))));
    }
  }
  const mesh = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshToonMaterial({ vertexColors: true }));
  mesh.castShadow = true; mesh.receiveShadow = true;
  void up;
  return mesh;
}
