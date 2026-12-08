// Kleine Karte: Gelände, Pisten, Bäume, Sesselbahn und die eigene Position.
// Oben ist der Berg, unten das Tal. Links/rechts so wie man es beim Runterfahren sieht.
import {
  X_MIN, X_MAX, Z_MIN, Z_MAX, baseHeight, pathX, pistes, LEVEL_COLOR, trees, liftCable, FINISH_Z, START_Z,
} from './world';

export class Minimap {
  private ctx: CanvasRenderingContext2D;
  private bg: HTMLCanvasElement;
  private w = 0; h = 0; private dpr = 1;
  private bw = 0; private ox = 0; // Breite der ganzen Karte und aktueller Ausschnitt (die Welt ist breiter als die Anzeige)
  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    this.bg = document.createElement('canvas');
  }
  // Weltkoordinaten -> Pixel (gespiegelt: +x liegt links)
  private mx(x: number) { return ((X_MAX - x) / (X_MAX - X_MIN)) * this.bw; }
  private my(z: number) { return ((z - Z_MIN) / (Z_MAX - Z_MIN)) * this.h; }

  private build() {
    const r = this.canvas.getBoundingClientRect();
    if (r.width < 4) return false;
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = Math.round(r.width * this.dpr); this.h = Math.round(r.height * this.dpr);
    this.canvas.width = this.w; this.canvas.height = this.h;
    // gleicher Massstab in x und z: die ganze Höhe passt, in der Breite zeigt die Karte einen Ausschnitt
    this.bw = Math.round(this.h * (X_MAX - X_MIN) / (Z_MAX - Z_MIN));
    this.bg.width = this.bw; this.bg.height = this.h;
    const g = this.bg.getContext('2d')!;
    // Gelände: Hangschattierung aus Höhenunterschieden, Fels bei steilen Stellen
    const img = g.createImageData(this.bw, this.h);
    const sx = (X_MAX - X_MIN) / this.bw, sz = (Z_MAX - Z_MIN) / this.h;
    for (let py = 0; py < this.h; py++) {
      const z = Z_MIN + (py + 0.5) * sz;
      for (let px = 0; px < this.bw; px++) {
        const x = X_MAX - (px + 0.5) * sx;
        const h0 = baseHeight(x, z);
        const hx = baseHeight(x + 3, z) - h0, hz = baseHeight(x, z + 3) - h0;
        const slope = Math.hypot(hx, hz) / 3;
        const shade = Math.max(-1, Math.min(1, (-hx * 0.6 + hz * 0.25) * 0.5));
        let c: number[];
        if (slope > 1.25) c = [140, 128, 138];
        else c = [214, 224, 238];
        const k = 1 + shade * 0.18;
        const i = (py * this.bw + px) * 4;
        img.data[i] = c[0] * k; img.data[i + 1] = c[1] * k; img.data[i + 2] = c[2] * k; img.data[i + 3] = 235;
      }
    }
    g.putImageData(img, 0, 0);
    // Bäume
    g.fillStyle = 'rgba(38,120,72,0.55)';
    const tr = Math.max(1, this.dpr * 0.8);
    for (const t of trees) g.fillRect(this.mx(t.x) - tr / 2, this.my(t.z) - tr / 2, tr, tr);
    // Pisten: weiss mit farbigem Mittelstreifen nach Schwierigkeit
    const line = (f: (z: number) => number, z0: number, z1: number) => {
      g.beginPath();
      for (let z = z0; z <= z1; z += 6) { const X = this.mx(f(z)), Y = this.my(z); if (z === z0) g.moveTo(X, Y); else g.lineTo(X, Y); }
      g.stroke();
    };
    g.lineCap = 'round';
    for (const p of pistes) {
      g.strokeStyle = '#ffffff'; g.lineWidth = Math.max(2, ((p.half * 2) / (X_MAX - X_MIN)) * this.bw);
      line(p.x, Math.max(Z_MIN + 20, p.z0), Math.min(Z_MAX - 20, p.z1));
    }
    for (const p of pistes) {
      g.strokeStyle = LEVEL_COLOR[p.level]; g.lineWidth = Math.max(1, this.dpr * 1.2);
      let a = Math.max(START_Z, p.z0 + 10);
      if (p.id === 'wald') while (Math.abs(p.x(a) - pathX(a)) < 30) a += 10;
      line(p.x, a, Math.min(1450, p.z1 - 30));
    }
    // Sesselbahn
    g.strokeStyle = '#10233f'; g.lineWidth = Math.max(1, this.dpr); g.setLineDash([3 * this.dpr, 2 * this.dpr]);
    g.beginPath();
    liftCable.forEach((p, i) => (i ? g.lineTo(this.mx(p.x), this.my(p.z)) : g.moveTo(this.mx(p.x), this.my(p.z))));
    g.stroke(); g.setLineDash([]);
    g.fillStyle = '#2f6fe4';
    for (const p of [liftCable[0], liftCable[liftCable.length - 1]]) g.fillRect(this.mx(p.x) - 2.5 * this.dpr, this.my(p.z) - 2.5 * this.dpr, 5 * this.dpr, 5 * this.dpr);
    // Start und Ziel
    g.fillStyle = '#10233f';
    for (const z of [START_Z, FINISH_Z]) g.fillRect(this.mx(pathX(z)) - 6 * this.dpr, this.my(z) - this.dpr, 12 * this.dpr, 2 * this.dpr);
    return true;
  }

  draw(x: number, z: number, heading: number, ghost?: { x: number; z: number } | null, others?: { x: number; z: number }[]) {
    if (!this.w && !this.build()) return;
    const c = this.ctx;
    c.clearRect(0, 0, this.w, this.h);
    // Ausschnitt folgt dem Fahrer
    this.ox = Math.max(0, Math.min(this.bw - this.w, this.mx(x) - this.w / 2));
    c.drawImage(this.bg, -this.ox, 0);
    c.save(); c.translate(-this.ox, 0);
    if (ghost) {
      c.fillStyle = 'rgba(255,255,255,0.8)';
      c.beginPath(); c.arc(this.mx(ghost.x), this.my(ghost.z), 2.5 * this.dpr, 0, Math.PI * 2); c.fill();
    }
    if (others) for (const o of others) {
      c.fillStyle = '#2546c9'; c.strokeStyle = '#fff'; c.lineWidth = 1.2 * this.dpr;
      c.beginPath(); c.arc(this.mx(o.x), this.my(o.z), 3.2 * this.dpr, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    // eigener Pfeil (gespiegelte x-Achse)
    const X = this.mx(x), Y = this.my(z);
    const dx = -Math.sin(heading), dy = Math.cos(heading);
    const s = 6 * this.dpr;
    c.fillStyle = '#ff7a1a'; c.strokeStyle = '#fff'; c.lineWidth = 1.5 * this.dpr;
    c.beginPath();
    c.moveTo(X + dx * s, Y + dy * s);
    c.lineTo(X - dx * s * 0.7 + dy * s * 0.6, Y - dy * s * 0.7 - dx * s * 0.6);
    c.lineTo(X - dx * s * 0.7 - dy * s * 0.6, Y - dy * s * 0.7 + dx * s * 0.6);
    c.closePath(); c.fill(); c.stroke();
    c.restore();
  }
  /** nach Grössenänderung neu aufbauen */
  invalidate() { this.w = 0; }
}
