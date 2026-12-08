// Trick-Wertung. Eigene Tabelle, bewusst einfach: Drehung, Flips, Grabs, saubere Landung.
import type { GrabHold, GrabKind } from './skier';

export interface LandInfo { spin: number; flips: number; flipDir: number; grab: number; grabs?: GrabHold[]; air: number; quality: number; switchLand: boolean; sketchy?: boolean; }
export interface TrickResult { name: string; points: number; tags: string[]; }

const SPIN_PTS: Record<number, number> = { 0: 0, 180: 300, 360: 900, 540: 1800, 720: 3000, 900: 4500, 1080: 6500, 1260: 9000, 1440: 12000 };

/** Grabs nach Schwierigkeit. Name, Grundpunkte (bei 0.3 s gehalten). */
export const GRABS: Record<GrabKind, { name: string; pts: number }> = {
  safety: { name: 'Safety', pts: 300 },
  mute: { name: 'Mute', pts: 450 },
  nose: { name: 'Nose', pts: 500 },
  tail: { name: 'Tail', pts: 500 },
  japan: { name: 'Japan', pts: 700 },
  truck: { name: 'Truck Driver', pts: 800 },
};

/** Punkte eines Grabs: länger halten lohnt sich bis etwa 1.2 s (Tweak). */
export function grabPoints(g: GrabHold) {
  return GRABS[g.kind].pts * (0.7 + Math.min(1.3, g.time));
}

export class TrickScorer {
  private recent: string[] = [];

  score(l: LandInfo): TrickResult | null {
    const parts: string[] = [];
    let pts = 0;
    const grabs = (l.grabs ?? []).filter((g) => g.time >= 0.2);
    if (l.flips > 0 && l.spin >= 360) {
      // Flip mit Drehung: Backflip-Achse = Cork, Frontflip-Achse = Rodeo
      const axis = l.flipDir < 0 ? 'Cork' : 'Rodeo';
      parts.push(`${l.flips === 2 ? 'Double ' : l.flips >= 3 ? 'Triple ' : ''}${axis} ${l.spin}`);
      pts += (1600 * l.flips * (l.flips > 1 ? 1.4 : 1) + (SPIN_PTS[l.spin] ?? l.spin * 9)) * 1.3;
    } else {
      if (l.flips > 0) {
        const name = l.flipDir > 0 ? 'Frontflip' : 'Backflip';
        parts.push(l.flips === 2 ? `Double ${name}` : l.flips >= 3 ? `Triple ${name}` : name);
        pts += l.flips === 1 ? 1600 : 1600 * l.flips * 1.4;
      }
      if (l.spin > 0) {
        parts.push(`${l.spin}`);
        pts += SPIN_PTS[l.spin] ?? l.spin * 9;
      }
    }
    // Grabs: jeder verschiedene Grab zählt, Wechsel in der Luft ("Mute to Japan") gibt extra
    const seen = new Set<GrabKind>();
    let grabPts = 0;
    for (const g of grabs) { if (!seen.has(g.kind)) grabPts += grabPoints(g); seen.add(g.kind); }
    const legacy = grabs.length === 0 && l.grab > 0.3; // alte Wertung ohne Grab-Liste (Tests, Online-Gegner)
    if (grabs.length) parts.push(grabs.map((g) => GRABS[g.kind].name).filter((n, i, a) => a.indexOf(n) === i).join(' to '));
    else if (legacy) parts.push('Grab');
    if (pts === 0 && !grabs.length && !legacy) {
      if (l.air < 0.7) return null;
      parts.push('Air');
      pts = Math.round(l.air * 180);
    } else if (pts === 0) pts = legacy ? 350 + l.grab * 250 : grabPts;
    else pts += grabPts;
    const tags: string[] = [];
    let mult = 1;
    if (seen.size > 1) { mult *= 1 + 0.15 * (seen.size - 1); tags.push(`${seen.size} Grabs`); }
    if (legacy && pts > 0) mult *= 1 + Math.min(0.6, l.grab * 0.5);
    if (l.quality > 0.65) { mult *= 1.2; tags.push('Sauber'); }
    if (l.sketchy) { mult *= 0.5; tags.push('Wackelig'); }
    if (l.switchLand && l.spin % 360 === 180) { mult *= 1.1; tags.push('Switch'); }
    const name = parts.join(' ');
    mult *= this.repeat(name, tags);
    return { name, points: Math.round((pts * mult) / 10) * 10, tags };
  }

  /** Press oder Butter am Boden. */
  press(dir: number, time: number, spin: number): TrickResult {
    const base = dir > 0 ? 'Nose' : 'Tail';
    const name = spin > 0 ? `${base} Butter ${spin}` : `${base} Press`;
    const tags = [`${time.toFixed(1)} s`];
    const pts = Math.min(1.6, time) * 350 + spin * 2.2;
    const mult = this.repeat(name, tags);
    return { name, points: Math.round((pts * mult) / 10) * 10, tags };
  }

  /** Wiederholung desselben Tricks bringt weniger. */
  repeat(name: string, tags: string[]) {
    const reps = this.recent.filter((r) => r === name).length;
    this.recent.push(name);
    if (this.recent.length > 6) this.recent.shift();
    if (!reps) return 1;
    const m = Math.pow(0.6, reps);
    tags.push(`Wiederholt ×${m.toFixed(2)}`);
    return m;
  }
  reset() { this.recent.length = 0; }
}
