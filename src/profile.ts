// Spielstand: Münzen, Shop, Karriere. Gespeichert im Browser (localStorage).
import { TUNING, type Tuning } from './skier';

export type Slot = 'gear' | 'suit' | 'goggles' | 'hat' | 'pack';
export interface Item {
  id: string; slot: Slot; name: string; price: number; desc: string;
  stats?: Partial<Record<keyof Tuning, number>>;   // Faktoren (×) auf die Fahrwerte
  board?: boolean;
  ski?: { color: number; len?: number };
  colors?: { jacket: number; pants: number; helmet: number; skis: number; accent?: number; jacket2?: number; pants2?: number };
  hat?: 'helmet' | 'beanie' | 'viking' | 'crown' | 'cat';
  pack?: 'none' | 'pack' | 'airbag' | 'jet';
  lens?: { tint: [number, number, number]; contrast: number; sat: number; fog: number; color: number; reveal?: boolean };
}

export const ITEMS: Item[] = [
  { id: 'ski_allround', slot: 'gear', name: 'Allround-Ski', price: 0, desc: 'Ausgewogen. Gut für den Anfang.' },
  { id: 'ski_race', slot: 'gear', ski: { color: 0xd52b1e, len: 1.08 }, name: 'Riesenslalom-Ski', price: 4000, desc: 'Weniger Luftwiderstand und mehr Kantengriff. Drehen sich träger, Tricks schwerer.',
    stats: { drag: 0.88, dragTuck: 0.9, gripCarve: 1.15, turnFast: 0.9, spinRate: 0.85, flipRate: 0.9 } },
  { id: 'ski_twin', slot: 'gear', ski: { color: 0x1f5fbf, len: 0.95 }, name: 'Twin-Tip Freestyle', price: 3000, desc: 'Schnellere Spins und Flips, Landungen verzeihen mehr. Etwas langsamer.',
    stats: { spinRate: 1.25, flipRate: 1.2, landTol: 1.22, drag: 1.06 } },
  { id: 'ski_powder', slot: 'gear', ski: { color: 0x7fd3ff, len: 1.02 }, name: 'Powder-Latten', price: 5000, desc: 'Breit: im Tiefschnee neben der Piste kaum Tempoverlust. Dreht ruhiger.',
    stats: { offDrag: 0, turnSlow: 0.92, gripCarve: 0.95 } },
  { id: 'ski_slalom', slot: 'gear', ski: { color: 0xffd23f, len: 0.88 }, name: 'Slalom-Carver', price: 3500, desc: 'Kurz und bissig: enge Schwünge und viel Griff, dafür etwas weniger Endtempo.',
    stats: { turnSlow: 1.15, turnFast: 1.12, gripCarve: 1.12, drag: 1.04 } },
  { id: 'ski_downhill', slot: 'gear', ski: { color: 0x10233f, len: 1.18 }, name: 'Abfahrts-Rakete', price: 9000, desc: 'Lang und schwer. Das schnellste Material im Verleih, aber zäh in Kurven und Tricks.',
    stats: { drag: 0.8, dragTuck: 0.84, turnSlow: 0.85, turnFast: 0.82, spinRate: 0.75, flipRate: 0.8 } },
  { id: 'board_carve', slot: 'gear', ski: { color: 0x10233f }, name: 'Snowboard', price: 6000, desc: 'Ein Brett statt zwei Ski. Viel mehr Spin, weiche Landungen, aber weniger Griff beim Carven.',
    board: true, stats: { spinRate: 1.35, flipRate: 1.1, landTol: 1.3, gripCarve: 0.88, turnSlow: 1.12 } },
  { id: 'board_park', slot: 'gear', ski: { color: 0xff2fa0 }, name: 'Park-Board', price: 8000, desc: 'Weich und verspielt: die schnellsten Spins im Spiel und sehr gnädige Landungen. Langsam auf der Geraden.',
    board: true, stats: { spinRate: 1.55, flipRate: 1.3, landTol: 1.4, gripCarve: 0.85, drag: 1.08 } },

  { id: 'suit_blue', slot: 'suit', name: 'Team Blau', price: 0, desc: 'Der Standard.', colors: { jacket: 0x2546c9, pants: 0x1b2233, helmet: 0xf4f4f4, skis: 0xff6a2b, accent: 0xff7a1a, jacket2: 0xf2ede3 } },
  { id: 'suit_retro', slot: 'suit', name: 'Retro Rot-Weiss', price: 800, desc: 'Wie in den Achtzigern.', colors: { jacket: 0xd7263d, pants: 0xf2f2f2, helmet: 0xd7263d, skis: 0xf2f2f2, accent: 0xf2f2f2, jacket2: 0xf2f2f2 } },
  { id: 'suit_neon', slot: 'suit', name: 'Neon', price: 1200, desc: 'Sieht man auch im Nebel.', colors: { jacket: 0xd4ff2a, pants: 0x14161c, helmet: 0x14161c, skis: 0xd4ff2a, accent: 0xff2fa0, jacket2: 0x14161c } },
  { id: 'suit_gold', slot: 'suit', name: 'Schwarz-Gold', price: 2500, desc: 'Für Leute mit Bestzeiten.', colors: { jacket: 0x111318, pants: 0x111318, helmet: 0xc9a227, skis: 0xc9a227, accent: 0xc9a227, jacket2: 0x2a2c33, pants2: 0xc9a227 } },
  { id: 'suit_white', slot: 'suit', name: 'Schneetarnung', price: 1800, desc: 'Fast unsichtbar am Hang.', colors: { jacket: 0xe8edf3, pants: 0xb9c3cf, helmet: 0xe8edf3, skis: 0x8fa1b5, accent: 0x8fa1b5, jacket2: 0xb9c3cf } },
  { id: 'suit_alpen', slot: 'suit', name: 'Alpenglühen', price: 1600, desc: 'Rosa und Orange wie der Berg am Abend.', colors: { jacket: 0xff7a59, pants: 0x3a2a4a, helmet: 0xffd1dc, skis: 0xff4f8b, accent: 0xffd23f, jacket2: 0xffd1dc } },
  { id: 'suit_forest', slot: 'suit', name: 'Waldläufer', price: 1400, desc: 'Passt zur Waldabfahrt.', colors: { jacket: 0x2f6b3f, pants: 0x4a3b2a, helmet: 0xd8c9a3, skis: 0x8a5a36, accent: 0xe7b13b, jacket2: 0xd8c9a3 } },
  { id: 'suit_polar', slot: 'suit', name: 'Polarlicht', price: 2200, desc: 'Türkis und Violett, leuchtet nachts schön.', colors: { jacket: 0x1fc8c0, pants: 0x2b1f5c, helmet: 0x8f5cff, skis: 0x1fc8c0, accent: 0x8f5cff, jacket2: 0x8f5cff } },
  { id: 'suit_lava', slot: 'suit', name: 'Lava', price: 3000, desc: 'Schwarz mit glühenden Kanten.', colors: { jacket: 0x1d1a1f, pants: 0x1d1a1f, helmet: 0x1d1a1f, skis: 0xff4a1a, accent: 0xff6a1a, jacket2: 0x2c2830, pants2: 0xff4a1a } },
  { id: 'suit_swiss', slot: 'suit', name: 'Swiss Team', price: 4000, desc: 'Rot mit weissem Kreuz-Akzent. Für Heimrennen.', colors: { jacket: 0xd52b1e, pants: 0x1b1b1f, helmet: 0xd52b1e, skis: 0xffffff, accent: 0xffffff, jacket2: 0xffffff } },
  { id: 'suit_sand', slot: 'suit', name: 'Sand und Oliv', price: 1500, desc: 'Oversize-Anorak in Erdtönen, Baggy-Pants in Oliv.', colors: { jacket: 0x5a6b3a, jacket2: 0xd9c7a0, pants: 0x2d3324, pants2: 0xd9c7a0, helmet: 0xd9c7a0, skis: 0x5a6b3a, accent: 0xff7a1a } },
  { id: 'suit_candy', slot: 'suit', name: 'Bonbon', price: 1800, desc: 'Rosa und Flieder, dazu weisse Baggy-Pants.', colors: { jacket: 0xff8fb8, jacket2: 0xb9a3ff, pants: 0xeceaf2, pants2: 0xb9a3ff, helmet: 0xb9a3ff, skis: 0xff8fb8, accent: 0x2a2a3a } },
  { id: 'suit_mint', slot: 'suit', name: 'Mint Street', price: 2000, desc: 'Mint und Schwarz mit gelben Details. Park-Uniform.', colors: { jacket: 0x2bd1a5, jacket2: 0x15171c, pants: 0x6b6f78, pants2: 0x15171c, helmet: 0x15171c, skis: 0x2bd1a5, accent: 0xffe14a } },
  { id: 'suit_navy', slot: 'suit', name: 'Senf und Navy', price: 2200, desc: 'Navy-Anorak mit Senf-Block und beigen Hosen.', colors: { jacket: 0x1e2a4a, jacket2: 0xe8b22e, pants: 0xd9d2c3, pants2: 0x1e2a4a, helmet: 0xe8b22e, skis: 0x1e2a4a, accent: 0xe8b22e } },

  { id: 'gog_clear', slot: 'goggles', name: 'Klar', price: 0, desc: 'Keine Tönung.', lens: { tint: [1, 1, 1], contrast: 1, sat: 1, fog: 1, color: 0x9aa3ad } },
  { id: 'gog_orange', slot: 'goggles', name: 'Orange Kontrast', price: 1500, desc: 'Warmes Licht, mehr Kontrast: Buckel und Kanten sieht man besser.', lens: { tint: [1.08, 0.98, 0.84], contrast: 1.12, sat: 1.08, fog: 0.9, color: 0xff8a2a } },
  { id: 'gog_blue', slot: 'goggles', name: 'Blau verspiegelt', price: 1500, desc: 'Kühl und blendfrei bei viel Sonne.', lens: { tint: [0.9, 0.97, 1.08], contrast: 1.04, sat: 0.95, fog: 0.95, color: 0x3a7bff } },
  { id: 'gog_far', slot: 'goggles', name: 'Weitsicht polarisiert', price: 3500, desc: 'Schneidet den Dunst: du siehst viel weiter den Berg hinunter.', lens: { tint: [1, 1, 1.02], contrast: 1.08, sat: 1.1, fog: 0.45, color: 0x6b3fa0 } },
  { id: 'gog_gold', slot: 'goggles', name: 'Goldsucher', price: 6000, desc: 'Goldene Gläser. Man munkelt, damit sehe man Dinge, die andere übersehen.', lens: { tint: [1.06, 1.0, 0.86], contrast: 1.06, sat: 1.0, fog: 0.85, color: 0xd9a400, reveal: true } },
  { id: 'gog_rose', slot: 'goggles', name: 'Rosé Flachlicht', price: 2000, desc: 'Für graue Tage: hebt Wellen im Schnee hervor.', lens: { tint: [1.06, 0.97, 1.0], contrast: 1.15, sat: 1.05, fog: 0.85, color: 0xf06aa0 } },

  { id: 'hat_helmet', slot: 'hat', name: 'Helm', price: 0, desc: 'Sicher ist sicher.', hat: 'helmet' },
  { id: 'hat_beanie', slot: 'hat', name: 'Slouch-Beanie', price: 600, desc: 'Locker sitzende Strickmütze mit Rippenbund in der Akzentfarbe.', hat: 'beanie' },
  { id: 'hat_cat', slot: 'hat', name: 'Katzenohren', price: 1500, desc: 'Helm mit Ohren. Miau.', hat: 'cat' },
  { id: 'hat_viking', slot: 'hat', name: 'Wikinger', price: 3000, desc: 'Hörner und Goldband.', hat: 'viking' },
  { id: 'hat_crown', slot: 'hat', name: 'Krone', price: 12000, desc: 'Für Leute, die alle Goldmedaillen haben. Oder sehr viel Münzen.', hat: 'crown' },

  { id: 'pack_none', slot: 'pack', name: 'Ohne', price: 0, desc: 'Leicht unterwegs.', pack: 'none' },
  { id: 'pack_day', slot: 'pack', name: 'Tagesrucksack', price: 700, desc: 'Für Znüni und Ersatzhandschuhe.', pack: 'pack' },
  { id: 'pack_airbag', slot: 'pack', name: 'Lawinen-Airbag', price: 1800, desc: 'Signalrot mit Auslösegriff.', pack: 'airbag' },
  { id: 'pack_jet', slot: 'pack', name: 'Jetpack', price: 7500, desc: 'Fliegt nicht wirklich. Sieht aber so aus, vor allem beim Boost.', pack: 'jet' },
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
  found: string[];               // Edelweiss-ids
  radar: Record<string, number>; // Rekord km/h je Piste
}
const KEY = 'pulverline.profile.v1';
const fresh = (): Profile => ({
  coins: 0, owned: ['ski_allround', 'suit_blue', 'gog_clear', 'hat_helmet', 'pack_none'],
  equipped: { gear: 'ski_allround', suit: 'suit_blue', goggles: 'gog_clear', hat: 'hat_helmet', pack: 'pack_none' },
  egg: false, career: {}, ghosts: {}, found: [], radar: {},
});
export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      // ältere Spielstände kennen neue Fächer noch nicht: Standardwerte ergänzen
      const f = fresh(), p = JSON.parse(raw) as Partial<Profile>;
      const out: Profile = { ...f, ...p, equipped: { ...f.equipped, ...(p.equipped ?? {}) } };
      for (const id of f.owned) if (!out.owned.includes(id)) out.owned.push(id);
      for (const [slot, id] of Object.entries(out.equipped)) if (!ITEMS.some((i) => i.id === id)) out.equipped[slot as Slot] = f.equipped[slot as Slot];
      return out;
    }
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
  /** Piste, auf der das Event startet (Standard: Pulverline) */
  piste?: string;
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
  { id: 'c6', name: 'Slopestyle', kind: 'tricks', piste: 'park', desc: 'Im Snowpark: grosse Kicker, Rails und Boxen. Alle Trick-Punkte zählen.', medals: [9000, 18000, 32000], reward: [800, 1800, 3600], gatePenalty: 0 },
  { id: 'c7', name: 'Monster Air', kind: 'bigair', piste: 'park', desc: 'Die grössten Schanzen am Berg. Nur dein bester Trick zählt.', medals: [4000, 9000, 15000], reward: [1200, 2800, 5500], gatePenalty: 0 },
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
