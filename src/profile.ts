// Spielstand: Münzen, Shop, Karriere. Gespeichert im Browser (localStorage).
import { TUNING, type Tuning } from './skier';

export type Slot = 'gear' | 'suit' | 'goggles';
export interface Item {
  id: string; slot: Slot; name: string; price: number; desc: string;
  stats?: Partial<Record<keyof Tuning, number>>;   // Faktoren (×) auf die Fahrwerte
  board?: boolean;
  colors?: { jacket: number; pants: number; helmet: number; skis: number };
  lens?: { tint: [number, number, number]; contrast: number; sat: number; fog: number; color: number; reveal?: boolean };
}

export const ITEMS: Item[] = [
  { id: 'ski_allround', slot: 'gear', name: 'Allround-Ski', price: 0, desc: 'Ausgewogen. Gut für den Anfang.' },
  { id: 'ski_race', slot: 'gear', name: 'Riesenslalom-Ski', price: 4000, desc: 'Weniger Luftwiderstand und mehr Kantengriff. Drehen sich träger, Tricks schwerer.',
    stats: { drag: 0.88, dragTuck: 0.9, gripCarve: 1.15, turnFast: 0.9, spinRate: 0.85, flipRate: 0.9 } },
  { id: 'ski_twin', slot: 'gear', name: 'Twin-Tip Freestyle', price: 3000, desc: 'Schnellere Spins und Flips, Landungen verzeihen mehr. Etwas langsamer.',
    stats: { spinRate: 1.25, flipRate: 1.2, landTol: 1.22, drag: 1.06 } },
  { id: 'ski_powder', slot: 'gear', name: 'Powder-Latten', price: 5000, desc: 'Breit: im Tiefschnee neben der Piste kaum Tempoverlust. Dreht ruhiger.',
    stats: { offDrag: 0, turnSlow: 0.92, gripCarve: 0.95 } },
  { id: 'board_carve', slot: 'gear', name: 'Snowboard', price: 6000, desc: 'Ein Brett statt zwei Ski. Viel mehr Spin, weiche Landungen, aber weniger Griff beim Carven.',
    board: true, stats: { spinRate: 1.35, flipRate: 1.1, landTol: 1.3, gripCarve: 0.88, turnSlow: 1.12 } },

  { id: 'suit_blue', slot: 'suit', name: 'Team Blau', price: 0, desc: 'Der Standard.', colors: { jacket: 0x2546c9, pants: 0x1b2233, helmet: 0xf4f4f4, skis: 0xff6a2b } },
  { id: 'suit_retro', slot: 'suit', name: 'Retro Rot-Weiss', price: 800, desc: 'Wie in den Achtzigern.', colors: { jacket: 0xd7263d, pants: 0xf2f2f2, helmet: 0xd7263d, skis: 0xf2f2f2 } },
  { id: 'suit_neon', slot: 'suit', name: 'Neon', price: 1200, desc: 'Sieht man auch im Nebel.', colors: { jacket: 0xd4ff2a, pants: 0x14161c, helmet: 0x14161c, skis: 0xd4ff2a } },
  { id: 'suit_gold', slot: 'suit', name: 'Schwarz-Gold', price: 2500, desc: 'Für Leute mit Bestzeiten.', colors: { jacket: 0x111318, pants: 0x111318, helmet: 0xc9a227, skis: 0xc9a227 } },
  { id: 'suit_white', slot: 'suit', name: 'Schneetarnung', price: 1800, desc: 'Fast unsichtbar am Hang.', colors: { jacket: 0xe8edf3, pants: 0xb9c3cf, helmet: 0xe8edf3, skis: 0x8fa1b5 } },

  { id: 'gog_clear', slot: 'goggles', name: 'Klar', price: 0, desc: 'Keine Tönung.', lens: { tint: [1, 1, 1], contrast: 1, sat: 1, fog: 1, color: 0x9aa3ad } },
  { id: 'gog_orange', slot: 'goggles', name: 'Orange Kontrast', price: 1500, desc: 'Warmes Licht, mehr Kontrast: Buckel und Kanten sieht man besser.', lens: { tint: [1.08, 0.98, 0.84], contrast: 1.12, sat: 1.08, fog: 0.9, color: 0xff8a2a } },
  { id: 'gog_blue', slot: 'goggles', name: 'Blau verspiegelt', price: 1500, desc: 'Kühl und blendfrei bei viel Sonne.', lens: { tint: [0.9, 0.97, 1.08], contrast: 1.04, sat: 0.95, fog: 0.95, color: 0x3a7bff } },
  { id: 'gog_far', slot: 'goggles', name: 'Weitsicht polarisiert', price: 3500, desc: 'Schneidet den Dunst: du siehst viel weiter den Berg hinunter.', lens: { tint: [1, 1, 1.02], contrast: 1.08, sat: 1.1, fog: 0.45, color: 0x6b3fa0 } },
  { id: 'gog_gold', slot: 'goggles', name: 'Goldsucher', price: 6000, desc: 'Goldene Gläser. Man munkelt, damit sehe man Dinge, die andere übersehen.', lens: { tint: [1.06, 1.0, 0.86], contrast: 1.06, sat: 1.0, fog: 0.85, color: 0xd9a400, reveal: true } },
];
export const item = (id: string) => ITEMS.find((i) => i.id === id)!;

export interface Medal { best?: number; medal?: 0 | 1 | 2 | 3; }
export interface Profile {
  coins: number;
  owned: string[];
  equipped: Record<Slot, string>;
  egg: boolean;
  career: Record<string, Medal>;
  ghosts: Record<string, { time: number; splits: number[]; s: number[] }>;
}
const KEY = 'pulverline.profile.v1';
const fresh = (): Profile => ({
  coins: 0, owned: ['ski_allround', 'suit_blue', 'gog_clear'],
  equipped: { gear: 'ski_allround', suit: 'suit_blue', goggles: 'gog_clear' },
  egg: false, career: {}, ghosts: {},
});
export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...fresh(), ...JSON.parse(raw) };
  } catch { /* privates Fenster o.ä. */ }
  return fresh();
}
export function saveProfile(p: Profile) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* egal */ }
}

/** Fahrwerte aus der Ausrüstung. */
export function tuningFor(p: Profile): Tuning {
  const t: Tuning = { ...TUNING };
  const g = item(p.equipped.gear);
  for (const [k, f] of Object.entries(g.stats ?? {})) {
    const key = k as keyof Tuning;
    t[key] = key === 'offDrag' ? f : t[key] * f;
  }
  return t;
}

// ---------- Karriere ----------
export type EventKind = 'race' | 'tricks' | 'gates' | 'bigair';
export interface CareerEvent {
  id: string; name: string; kind: EventKind; desc: string;
  /** Grenzen für Bronze, Silber, Gold (Zeit: kleiner ist besser; Punkte: grösser ist besser) */
  medals: [number, number, number];
  reward: [number, number, number];
  gatePenalty: number;
}
export const CAREER: CareerEvent[] = [
  { id: 'c1', name: 'Erste Abfahrt', kind: 'race', desc: 'Komm runter. Verpasste Tore kosten 2 s.', medals: [100, 88, 80], reward: [300, 600, 1200], gatePenalty: 2 },
  { id: 'c2', name: 'Trick-Show', kind: 'tricks', desc: 'Sammle in einer Fahrt möglichst viele Trick-Punkte. Zeit egal.', medals: [5000, 11000, 20000], reward: [400, 900, 1800], gatePenalty: 0 },
  { id: 'c3', name: 'Tor-Jagd', kind: 'gates', desc: 'Jedes verpasste Tor kostet 5 s. Sauber fahren schlägt schnell fahren.', medals: [105, 92, 84], reward: [500, 1100, 2200], gatePenalty: 5 },
  { id: 'c4', name: 'Big Air', kind: 'bigair', desc: 'Nur dein bester einzelner Trick zählt.', medals: [2000, 4500, 8000], reward: [600, 1300, 2600], gatePenalty: 0 },
  { id: 'c5', name: 'Meisterschaft', kind: 'race', desc: 'Die Königsdisziplin. Nur für Leute mit gutem Material.', medals: [86, 79, 73], reward: [1000, 2500, 5000], gatePenalty: 3 },
];
export function medalFor(ev: CareerEvent, value: number): 0 | 1 | 2 | 3 {
  const better = (a: number, b: number) => (ev.kind === 'race' || ev.kind === 'gates' ? a <= b : a >= b);
  if (better(value, ev.medals[2])) return 3;
  if (better(value, ev.medals[1])) return 2;
  if (better(value, ev.medals[0])) return 1;
  return 0;
}
export function unlocked(p: Profile, idx: number) {
  if (idx === 0) return true;
  return (p.career[CAREER[idx - 1].id]?.medal ?? 0) >= 1;
}
export const EGG_REWARD = 25000;
