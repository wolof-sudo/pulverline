// Trick-Wertung. Eigene Tabelle, bewusst einfach: Drehung, Flips, Grab, saubere Landung.
export interface LandInfo { spin: number; flips: number; flipDir: number; grab: number; air: number; quality: number; switchLand: boolean; sketchy?: boolean; }
export interface TrickResult { name: string; points: number; tags: string[]; }

const SPIN_PTS: Record<number, number> = { 0: 0, 180: 300, 360: 900, 540: 1800, 720: 3000, 900: 4500, 1080: 6500, 1260: 9000 };

export class TrickScorer {
  private recent: string[] = [];

  score(l: LandInfo): TrickResult | null {
    const parts: string[] = [];
    let pts = 0;
    if (l.flips > 0) {
      const name = l.flipDir > 0 ? 'Frontflip' : 'Backflip';
      parts.push(l.flips > 1 ? `Double ${name}` : name);
      pts += l.flips === 1 ? 1600 : 1600 * l.flips * 1.4;
    }
    if (l.spin > 0) {
      parts.push(`${l.spin}`);
      pts += SPIN_PTS[l.spin] ?? l.spin * 7;
    }
    const grabbed = l.grab > 0.3;
    if (grabbed) parts.push('Grab');
    if (pts === 0 && !grabbed) {
      if (l.air < 0.7) return null;
      parts.push('Air');
      pts = Math.round(l.air * 180);
    } else if (pts === 0) pts = 350 + l.grab * 250;
    const tags: string[] = [];
    let mult = 1;
    if (grabbed && pts > 0) mult *= 1 + Math.min(0.6, l.grab * 0.5);
    if (l.quality > 0.65) { mult *= 1.2; tags.push('Sauber'); }
    if (l.sketchy) { mult *= 0.5; tags.push('Wackelig'); }
    if (l.switchLand && l.spin % 360 === 180) { mult *= 1.1; tags.push('Switch'); }
    const name = parts.join(' ');
    const reps = this.recent.filter((r) => r === name).length;
    if (reps > 0) { mult *= Math.pow(0.6, reps); tags.push(`Wiederholt ×${(Math.pow(0.6, reps)).toFixed(2)}`); }
    this.recent.push(name);
    if (this.recent.length > 6) this.recent.shift();
    return { name, points: Math.round((pts * mult) / 10) * 10, tags };
  }
  reset() { this.recent.length = 0; }
}
