// Low-Poly-Fahrer aus einfachen Formen. Ursprung = zwischen den Füssen, Blick nach +z.
import * as THREE from 'three';

export interface RiderColors { jacket: number; pants: number; helmet: number; skis: number; }
export const DEFAULT_COLORS: RiderColors = { jacket: 0x2546c9, pants: 0x1b2233, helmet: 0xf4f4f4, skis: 0xff6a2b };

export class RiderModel {
  root = new THREE.Group();     // Weltposition + Ausrichtung
  private body = new THREE.Group();     // Hüfte, wird beim Ducken abgesenkt
  private torso = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private legL: THREE.Mesh;
  private legR: THREE.Mesh;
  private skis = new THREE.Group();
  private mats: THREE.Material[] = [];
  private paint!: { jacket: THREE.MeshStandardMaterial; pants: THREE.MeshStandardMaterial; helmet: THREE.MeshStandardMaterial; ski: THREE.MeshStandardMaterial; goggle: THREE.MeshStandardMaterial };
  private skiParts: THREE.Object3D[] = [];
  private board: THREE.Mesh;

  constructor(c: RiderColors = DEFAULT_COLORS, ghost = false) {
    const mat = (color: number, rough = 0.7) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough, flatShading: true });
      if (ghost) { m.transparent = true; m.opacity = 0.32; m.depthWrite = false; }
      this.mats.push(m);
      return m;
    };
    const jacket = mat(c.jacket), pants = mat(c.pants), helmet = mat(c.helmet, 0.35), ski = mat(c.skis, 0.4);
    const dark = mat(0x161a22), goggle = mat(0xffa53a, 0.15);
    if (!ghost) (goggle as THREE.MeshStandardMaterial).metalness = 0.6;
    this.paint = { jacket, pants, helmet, ski, goggle } as typeof this.paint;
    // Snowboard (nur sichtbar, wenn im Shop gewählt)
    this.board = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 1.5), ski);
    this.board.position.set(0, 0.03, 0.02);
    this.board.visible = false;
    this.root.add(this.board);

    // Ski
    for (const x of [-0.14, 0.14]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 1.75), ski);
      s.position.set(x, 0.02, 0.05);
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.035, 0.22), ski);
      tip.position.set(x, 0.07, 0.95); tip.rotation.x = -0.45;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.2, 0.3), dark);
      boot.position.set(x, 0.13, 0);
      this.skis.add(s, tip, boot);
      this.skiParts.push(s, tip);
    }
    this.root.add(this.skis);

    // Beine: Box von Schuh bis Hüfte, wird beim Ducken gestaucht
    const legGeo = new THREE.BoxGeometry(0.15, 1, 0.17).translate(0, 0.5, 0);
    this.legL = new THREE.Mesh(legGeo, pants);
    this.legR = new THREE.Mesh(legGeo, pants);
    this.legL.position.set(-0.13, 0.22, 0);
    this.legR.position.set(0.13, 0.22, 0);
    this.root.add(this.legL, this.legR);

    // Hüfte und Oberkörper
    this.root.add(this.body);
    const hips = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.2, 0.24), pants);
    this.body.add(hips);
    this.body.add(this.torso);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.55, 0.28), jacket);
    chest.position.y = 0.33;
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.24), dark);
    collar.position.y = 0.63;
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.15, 1), helmet);
    head.position.set(0, 0.8, 0.02);
    const gog = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.08), goggle);
    gog.position.set(0, 0.8, 0.14);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.05, 0.25), dark);
    strap.position.set(0, 0.8, 0.0);
    this.torso.add(chest, collar, head, gog, strap);

    // Arme mit Stöcken
    for (const [arm, x] of [[this.armL, -0.27], [this.armR, 0.27]] as [THREE.Group, number][]) {
      arm.position.set(x, 0.55, 0);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.5, 0.12).translate(0, -0.25, 0), jacket);
      const glove = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), dark);
      glove.position.y = -0.52;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.15, 4), mat(0xc9ced8, 0.3));
      pole.position.set(0, -0.62, -0.32);
      pole.rotation.x = 1.2;
      arm.add(upper, glove, pole);
      this.torso.add(arm);
    }
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = !ghost; } });
  }

  /** crouch 0..1, grab 0..1, squash (Landung) 0..1, crashT > 0 = Sturz */
  pose(crouch: number, grab: number, squash: number, crashT: number, t: number, steer: number) {
    const c = Math.min(1, crouch + squash * 0.6);
    const hip = 0.98 - c * 0.38;
    this.body.position.set(0, hip, -c * 0.12);
    this.torso.rotation.x = 0.15 + c * 0.75;
    const leg = hip - 0.22;
    this.legL.scale.y = this.legR.scale.y = leg;
    this.legL.rotation.x = this.legR.rotation.x = -c * 0.35;
    // Arme: Stöcke nach hinten in der Hocke, beim Grab eine Hand zum Ski
    const swing = Math.sin(t * 2) * 0.04;
    this.armL.rotation.set(-0.35 - c * 0.6 + swing, 0, -0.25 - steer * 0.15);
    this.armR.rotation.set(-0.35 - c * 0.6 - swing, 0, 0.25 - steer * 0.15);
    if (grab > 0) {
      this.armR.rotation.set(-0.2 - grab * 0.6, 0, 0.1);
      this.body.position.y = hip - grab * 0.2;
      this.torso.rotation.x += grab * 0.3;
    }
    this.skis.rotation.x = 0;
    if (crashT > 0) {
      // kurzer Purzelbaum statt langer Animation
      this.body.rotation.z = Math.sin(t * 14) * 0.6;
      this.torso.rotation.x = 1.3;
      this.body.position.y = 0.35;
    } else this.body.rotation.z = 0;
  }

  setColors(c: RiderColors) {
    this.paint.jacket.color.setHex(c.jacket); this.paint.pants.color.setHex(c.pants);
    this.paint.helmet.color.setHex(c.helmet); this.paint.ski.color.setHex(c.skis);
  }
  setGoggle(color: number) { this.paint.goggle.color.setHex(color); }
  setBoard(on: boolean) { this.board.visible = on; this.skiParts.forEach((o) => (o.visible = !on)); }

  dispose() { this.mats.forEach((m) => m.dispose()); }
}
