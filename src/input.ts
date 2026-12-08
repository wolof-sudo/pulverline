// Eingabe: Tastatur, Touch (Handy/Tablet) und Controller (Gamepad API) → ein gemeinsames Input.
import { emptyInput, type GrabKind, type Input } from './skier';

/** Grab-Tasten: rechte Hand I J K L O (zu WASD), linke Hand Q Z X C F (zu den Pfeilen). */
export const GRAB_KEYS: [string, GrabKind][] = [
  ['KeyI', 'nose'], ['KeyK', 'tail'], ['KeyJ', 'mute'], ['KeyL', 'japan'], ['KeyO', 'truck'],
  ['KeyQ', 'nose'], ['KeyZ', 'tail'], ['KeyX', 'mute'], ['KeyC', 'japan'], ['KeyF', 'truck'],
];

export type Device = 'keyboard' | 'touch' | 'gamepad';

/** Beschriftung einer Taste auf dem echten Layout (QWERTZ: KeyZ heisst Y), sonst der US-Name. */
const layout = new Map<string, string>();
(navigator as unknown as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap()
  .then((m) => m.forEach((v, k) => layout.set(k, v.toUpperCase()))).catch(() => {});
export const keyLabel = (code: string) => layout.get(code) ?? code.replace(/^Key|^Digit/, '');

export class Controls {
  keys = new Set<string>();
  device: Device;
  onDevice: (d: Device) => void = () => {};
  onButton: (b: 'start' | 'respawn' | 'menu') => void = () => {};
  private touch = { steer: 0, up: false, down: false, jump: false, shift: false, ff: false, fb: false, use: false, grab: null as GrabKind | null };
  private padPrev: boolean[] = [];

  constructor(private touchRoot: HTMLElement) {
    this.device = Controls.isTouchDevice() ? 'touch' : 'keyboard';
    window.addEventListener('keydown', (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'ShiftLeft', 'ShiftRight', 'PageUp', 'PageDown'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.setDevice('keyboard');
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('gamepadconnected', () => this.setDevice('gamepad'));
    window.addEventListener('touchstart', () => this.setDevice('touch'), { passive: true });
    this.buildTouch();
  }

  static isTouchDevice() {
    return matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1 && !matchMedia('(pointer: fine)').matches;
  }

  private setDevice(d: Device) {
    if (d === this.device) return;
    this.device = d;
    this.touchRoot.classList.toggle('on', d === 'touch');
    this.onDevice(d);
  }

  /** Linke Hälfte: Daumen-Stick (links/rechts = carven, hoch = Hocke, runter = Bremsen).
   *  Rechts: Sprung (halten) und Boost/Grab. */
  private buildTouch() {
    const root = this.touchRoot;
    root.classList.toggle('on', this.device === 'touch');
    const pad = root.querySelector<HTMLElement>('#tpad')!;
    const knob = root.querySelector<HTMLElement>('#tknob')!;
    let id: number | null = null, sx = 0, sy = 0;
    const R = 60;
    const move = (x: number, y: number) => {
      const dx = Math.max(-R, Math.min(R, x - sx)), dy = Math.max(-R, Math.min(R, y - sy));
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const s = dx / R;
      this.touch.steer = Math.abs(s) < 0.12 ? 0 : Math.sign(s) * Math.min(1, (Math.abs(s) - 0.12) / 0.7);
      this.touch.up = dy < -R * 0.45;
      this.touch.down = dy > R * 0.45;
    };
    pad.addEventListener('pointerdown', (e) => {
      id = e.pointerId; sx = e.clientX; sy = e.clientY;
      pad.setPointerCapture(e.pointerId);
      const r = pad.getBoundingClientRect();
      knob.parentElement!.style.left = `${sx - r.left}px`;
      knob.parentElement!.style.top = `${sy - r.top}px`;
      knob.parentElement!.classList.add('act');
      move(sx, sy);
    });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId === id) move(e.clientX, e.clientY); });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = null; this.touch.steer = 0; this.touch.up = this.touch.down = false;
      knob.style.transform = ''; knob.parentElement!.classList.remove('act');
    };
    pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
    const hold = (sel: string, key: 'jump' | 'shift' | 'ff' | 'fb' | 'use') => {
      const b = root.querySelector<HTMLElement>(sel)!;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); this.touch[key] = true; b.classList.add('down'); b.setPointerCapture(e.pointerId); });
      const up = () => { this.touch[key] = false; b.classList.remove('down'); };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    };
    hold('#tjump', 'jump');
    // Boost-Knopf: tippen und halten = Boost bzw. Safety-Grab, halten und wischen = Grab in diese Richtung
    // (hoch Nose, runter Tail, links Mute, rechts Japan). Am Boden wird hoch/runter zum Nose/Tail-Press.
    {
      const b = root.querySelector<HTMLElement>('#tboost')!;
      let bx = 0, by = 0, bid: number | null = null;
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); bid = e.pointerId; bx = e.clientX; by = e.clientY; this.touch.shift = true; this.touch.grab = null; b.classList.add('down'); b.setPointerCapture(e.pointerId); });
      b.addEventListener('pointermove', (e) => {
        if (e.pointerId !== bid) return;
        const dx = e.clientX - bx, dy = e.clientY - by;
        if (Math.hypot(dx, dy) < 22) return;
        this.touch.shift = false;
        this.touch.grab = Math.abs(dy) > Math.abs(dx) ? (dy < 0 ? 'nose' : 'tail') : dx < 0 ? 'mute' : 'japan';
        b.dataset.grab = this.touch.grab;
      });
      const up = () => { bid = null; this.touch.shift = false; this.touch.grab = null; b.classList.remove('down'); delete b.dataset.grab; };
      b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
    }
    hold('#tflipf', 'ff');
    hold('#tflipb', 'fb');
    hold('#tlift', 'use');
    root.querySelector('#trespawn')!.addEventListener('click', () => this.onButton('respawn'));
    root.querySelector('#tmenu')!.addEventListener('click', () => this.onButton('menu'));
  }

  read(): Input {
    const i = emptyInput();
    const k = (c: string) => this.keys.has(c);
    i.steer = (k('ArrowRight') || k('KeyD') ? 1 : 0) - (k('ArrowLeft') || k('KeyA') ? 1 : 0);
    i.up = k('ArrowUp') || k('KeyW');
    i.down = k('ArrowDown') || k('KeyS');
    i.jump = k('Space');
    i.shift = k('ShiftLeft') || k('ShiftRight') || k('KeyE');
    i.flip = (k('PageUp') ? 1 : 0) - (k('PageDown') ? 1 : 0);
    i.use = k('KeyE');
    for (const [c, g] of GRAB_KEYS) if (k(c)) { i.grab = g; break; }
    // Touch
    const t = this.touch;
    if (t.steer) i.steer = t.steer;
    i.up ||= t.up; i.down ||= t.down; i.jump ||= t.jump; i.shift ||= t.shift; i.use ||= t.use;
    if (t.ff !== t.fb) i.flip = t.ff ? 1 : -1;
    if (t.grab) i.grab = t.grab;
    // Controller
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const ax = gp.axes[0] ?? 0, ay = gp.axes[1] ?? 0;
      const dz = (v: number) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
      const b = (n: number) => !!gp.buttons[n]?.pressed;
      const st = dz(ax) || (b(15) ? 1 : 0) - (b(14) ? 1 : 0);
      if (st) { i.steer = Math.max(-1, Math.min(1, st)); this.setDevice('gamepad'); }
      if (ay < -0.5 || b(12)) i.up = true;
      if (ay > 0.5 || b(13)) i.down = true;
      if (b(0)) { i.jump = true; i.use = true; this.setDevice('gamepad'); }   // A / Kreuz (auch Lift)
      if (b(7) || b(5) || b(2)) i.shift = true;               // RT / RB / X
      if (b(1)) i.down = true;                                // B = bremsen
      if (b(4) !== b(6)) i.flip = b(4) ? 1 : -1;              // LB = Frontflip, LT = Backflip
      // rechter Stick = Grabs (hoch Nose, runter Tail, links Mute, rechts Japan), R3 = Truck Driver
      const rx = gp.axes[2] ?? 0, ry = gp.axes[3] ?? 0;
      if (Math.hypot(rx, ry) > 0.55) { i.grab = Math.abs(ry) > Math.abs(rx) ? (ry < 0 ? 'nose' : 'tail') : rx < 0 ? 'mute' : 'japan'; this.setDevice('gamepad'); }
      if (b(10)) i.grab = 'truck';
      const edge = (n: number) => b(n) && !this.padPrev[n];
      if (edge(9)) this.onButton('start');                    // Start
      if (edge(3)) this.onButton('respawn');                  // Y
      if (edge(8)) this.onButton('menu');                     // Select/Back
      this.padPrev = gp.buttons.map((x) => x.pressed);
      break;
    }
    return i;
  }
}
