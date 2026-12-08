// Vorschaubilder für den Shop: jedes Teil wird einmal in 3D gerendert und als Bild gespeichert.
import * as THREE from 'three';
import { RiderModel } from './rider';
import type { Item, Slot } from './profile';
import { addOutlines } from './toon';

export type Dress = (m: RiderModel, eq: Record<Slot, string>) => void;

export class Thumbs {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
  private _model: RiderModel | null = null;
  private get model() { if (!this._model) { this._model = new RiderModel(); this.scene.add(this._model.root); addOutlines(this._model.root, 1); } return this._model; }
  private cache = new Map<string, string>();
  private queue: { key: string; it: Item; eq: Record<Slot, string>; cb: (url: string) => void }[] = [];
  private busy = false;
  constructor(private dress: Dress, private size = 256) {
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8899bb, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(2, 4, 3); this.scene.add(sun);
    const rim = new THREE.DirectionalLight(0xbfd6ff, 1.2); rim.position.set(-3, 2, -2); this.scene.add(rim);
  }
  private ensure() {
    if (this.renderer) return this.renderer;
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(this.size, this.size, false);
    r.toneMapping = THREE.NeutralToneMapping;
    r.setClearColor(0x000000, 0);
    this.renderer = r;
    return r;
  }
  /** Bild für ein Teil; kommt sofort aus dem Cache oder später per Callback. */
  get(it: Item, eq: Record<Slot, string>, cb: (url: string) => void) {
    const key = it.slot === 'suit' || it.slot === 'gear' ? it.id : `${it.id}|${eq.suit}`;
    const hit = this.cache.get(key);
    if (hit) { cb(hit); return; }
    this.queue.push({ key, it, eq, cb });
    if (!this.busy) { this.busy = true; requestAnimationFrame(() => this.work()); }
  }
  private work() {
    const job = this.queue.shift();
    if (!job) { this.busy = false; return; }
    let url = this.cache.get(job.key);
    if (!url) {
      try { url = this.render(job.it, job.eq); this.cache.set(job.key, url); } catch (e) { console.warn(e); url = ''; }
    }
    job.cb(url);
    requestAnimationFrame(() => this.work());
  }
  private render(it: Item, base: Record<Slot, string>) {
    const r = this.ensure();
    const eq = { ...base, [it.slot]: it.id };
    // Ausrüstung im Bild: bei Hüten und Rucksäcken die aktuelle Kleidung, sonst Standard
    this.dress(this.model, eq);
    const m = this.model;
    m.root.rotation.set(0, 0, 0);
    m.pose(it.slot === 'gear' ? 0.35 : 0.1, 0, 0, 0, 1.2, 0);
    m.flicker(1.3, it.slot === 'pack' ? 1 : 0);
    const head = m.headPos(new THREE.Vector3());
    const c = this.cam;
    switch (it.slot) {
      case 'gear': c.fov = 34; c.position.set(1.5, 1.1, 1.9); c.lookAt(0, 0.25, 0.15); break;
      case 'suit': c.fov = 30; c.position.set(1.9, 1.5, 3.4); c.lookAt(0, 0.78, 0); break;
      case 'goggles': c.fov = 26; c.position.set(head.x + 0.35, head.y + 0.08, head.z + 0.85); c.lookAt(head.x, head.y - 0.02, head.z); break;
      case 'hat': c.fov = 28; c.position.set(head.x + 0.45, head.y + 0.25, head.z + 0.9); c.lookAt(head.x, head.y + 0.05, head.z); break;
      case 'pack': c.fov = 30; c.position.set(-1.3, 1.5, -2.2); c.lookAt(0, 0.95, 0); break;
    }
    c.updateProjectionMatrix();
    r.render(this.scene, c);
    return r.domElement.toDataURL('image/png');
  }
}
