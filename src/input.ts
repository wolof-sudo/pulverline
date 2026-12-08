// Eingabe: Tastatur, Touch (Handy/Tablet) und Controller (Gamepad API) → ein gemeinsames Input.
import { emptyInput, type Input } from './skier';

export type Device = 'keyboard' | 'touch' | 'gamepad';

export class Controls {
  keys = new Set<string>();
  device: Device;
  onDevice: (d: Device) => void = () => {};
  onButton: (b: 'start' | 'respawn' | 'menu') => void = () => {};
  private touch = { steer: 0, up: false, down: false, jump: false, shift: false, ff: false, fb: false, use: false };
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
    hold('#tboost', 'shift');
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
    // Touch
    const t = this.touch;
    if (t.steer) i.steer = t.steer;
    i.up ||= t.up; i.down ||= t.down; i.jump ||= t.jump; i.shift ||= t.shift; i.use ||= t.use;
    if (t.ff !== t.fb) i.flip = t.ff ? 1 : -1;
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
