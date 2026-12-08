// Online: P2P über WebRTC (PeerJS). Wer hostet, ist der Mittelpunkt (Stern):
// Alle anderen verbinden sich nur mit dem Host, der Host verteilt die Daten weiter
// und entscheidet über Lobby, Rennstart und Ergebnisliste.
//
// Signaling (nur für den Verbindungsaufbau): gratis PeerJS-Server 0.peerjs.com.
// Danach laufen die Daten direkt zwischen den Geräten. STUN hilft durch die meisten
// Router; ohne TURN-Server klappt es bei manchen Netzpaaren (z.B. strenge Firmen- oder
// Handy-Netze) nicht. Das sagen wir den Leuten im Menü ehrlich.
import Peer, { type DataConnection, type PeerOptions } from 'peerjs';
import type { Slot } from './profile';

export const PROTO = 1;
export const MAX_PLAYERS = 8;
const PREFIX = 'pulverline-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne 0/O, 1/I
export const SNAP_HZ = 15;

export type Equip = Record<Slot, string>;
export interface PlayerInfo { id: string; name: string; eq: Equip; host: boolean; }
/** Zustand eines Fahrers: [Zeit, x, y, z, qx, qy, qz, qw, Hocke, Grab, Stauchen, Sturz, Lenken, Flags] */
export type Snap = number[];
export const F_MENU = 1, F_BOOST = 2, F_LIFT = 4;

export interface ResultRow { id: string; name: string; time: number | null; missed: number; done: boolean; }

type Msg =
  | { t: 'hello'; v: number; name: string; eq: Equip }
  | { t: 'welcome'; id: string; players: PlayerInfo[] }
  | { t: 'roster'; players: PlayerInfo[] }
  | { t: 'eq'; name: string; eq: Equip }
  | { t: 's'; id?: string; s: Snap }
  | { t: 'race'; n: number }
  | { t: 'fin'; n: number; time: number | null; missed: number }
  | { t: 'res'; n: number; rows: ResultRow[]; final: boolean }
  | { t: 'bye'; reason: string };

export function makeCode() {
  let s = '';
  const r = crypto.getRandomValues(new Uint8Array(5));
  for (const b of r) s += CODE_CHARS[b % CODE_CHARS.length];
  return s;
}
export function cleanCode(s: string) {
  return s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}
export function cleanName(s: string) {
  return s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Fahrer';
}

/** Signaling- und ICE-Einstellungen. Tests setzen ?sig=host:port für einen lokalen PeerJS-Server. */
function peerOptions(): PeerOptions {
  const q = new URLSearchParams(location.search);
  const opts: PeerOptions = {
    debug: 1,
    config: {
      iceServers: [
        { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
        { urls: 'stun:stun.cloudflare.com:3478' },
      ],
    },
  };
  const sig = q.get('sig');
  if (sig) {
    const [host, port] = sig.split(':');
    Object.assign(opts, { host, port: Number(port || 9000), path: '/', secure: false });
  }
  const turn = q.get('turn'); // optional: turn:user:pass@host:port
  if (turn) {
    const m = /^(?:turns?:)?([^:]+):([^@]+)@(.+)$/.exec(turn);
    if (m) opts.config!.iceServers!.push({ urls: `turn:${m[3]}`, username: m[1], credential: m[2] });
  }
  return opts;
}

const ERR_DE: Record<string, string> = {
  'peer-unavailable': 'Keine Lobby mit diesem Code gefunden.',
  'unavailable-id': 'Code schon vergeben.',
  network: 'Keine Verbindung zum Vermittlungs-Server. Internet prüfen.',
  'server-error': 'Vermittlungs-Server antwortet nicht. Später nochmal versuchen.',
  'socket-error': 'Verbindung zum Vermittlungs-Server abgebrochen.',
  'socket-closed': 'Verbindung zum Vermittlungs-Server abgebrochen.',
  'browser-incompatible': 'Dieser Browser kann kein WebRTC.',
  webrtc: 'Direktverbindung fehlgeschlagen (Netzwerk-Sperre). Anderes WLAN oder Hotspot probieren.',
};

export interface NetEvents {
  status(text: string, bad?: boolean): void;
  roster(players: PlayerInfo[]): void;
  snap(id: string, s: Snap): void;
  race(n: number): void;
  results(rows: ResultRow[], final: boolean, n: number): void;
  closed(reason: string): void;
}

interface Peerling { conn: DataConnection; info: PlayerInfo | null; seen: number; }

export class Net {
  peer: Peer | null = null;
  role: 'off' | 'host' | 'client' = 'off';
  code = '';
  myId = '';
  players: PlayerInfo[] = [];
  private conns = new Map<string, Peerling>(); // nur Host: alle Gäste
  private hostConn: DataConnection | null = null;
  private lastSeen = 0;
  private timer = 0;
  // Rennen (nur Host)
  raceNo = 0;
  private race: { n: number; rows: Map<string, ResultRow>; firstFin: number; final: boolean } | null = null;

  constructor(private ev: NetEvents, private me: () => { name: string; eq: Equip }) {}

  get online() { return this.role !== 'off'; }
  get isHost() { return this.role === 'host'; }

  host(tries = 0): void {
    this.leave(false);
    this.role = 'host';
    this.code = makeCode();
    this.myId = 'host';
    this.ev.status('Lobby wird eröffnet …');
    const peer = new Peer(PREFIX + this.code, peerOptions());
    this.peer = peer;
    peer.on('open', () => {
      this.players = [{ id: 'host', ...this.me(), host: true }];
      this.ev.roster(this.players);
      this.ev.status(`Lobby offen. Code ${this.code}`);
      this.startTimer();
    });
    peer.on('connection', (c) => this.accept(c));
    peer.on('error', (e) => {
      const type = (e as { type?: string }).type ?? '';
      if (type === 'unavailable-id' && tries < 3) { this.host(tries + 1); return; }
      this.ev.status(ERR_DE[type] ?? `Fehler: ${e.message}`, true);
      if (['network', 'server-error', 'socket-error', 'browser-incompatible', 'unavailable-id'].includes(type) && !this.players.length) this.leave(false);
    });
    peer.on('disconnected', () => {
      // Signaling weg: bestehende Verbindungen laufen weiter, nur neue Gäste kommen nicht rein
      if (this.role === 'host' && !peer.destroyed) setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 2000);
    });
  }

  join(code: string): void {
    this.leave(false);
    code = cleanCode(code);
    if (code.length !== 5) { this.ev.status('Der Code hat 5 Zeichen.', true); return; }
    this.role = 'client';
    this.code = code;
    this.ev.status('Verbinde …');
    const peer = new Peer(peerOptions());
    this.peer = peer;
    peer.on('open', () => {
      const c = peer.connect(PREFIX + code, { serialization: 'json', reliable: true });
      this.hostConn = c;
      const t = setTimeout(() => {
        if (this.role === 'client' && !this.myId) { this.ev.status('Keine Antwort vom Host. Code prüfen oder anderes Netz probieren.', true); this.leave(false); }
      }, 15000);
      c.on('open', () => { this.ev.status('Verbunden, warte auf Host …'); c.send({ t: 'hello', v: PROTO, ...this.me() } satisfies Msg); this.lastSeen = performance.now(); });
      c.on('data', (d) => { this.lastSeen = performance.now(); this.fromHost(d as Msg, t); });
      c.on('close', () => { if (this.role === 'client') this.closed('Host hat die Lobby verlassen.'); });
      c.on('error', () => { /* close folgt */ });
    });
    peer.on('error', (e) => {
      const type = (e as { type?: string }).type ?? '';
      this.ev.status(ERR_DE[type] ?? `Fehler: ${e.message}`, true);
      if (!this.myId) this.leave(false);
    });
    this.startTimer();
  }

  leave(notify = true) {
    if (this.role === 'host') for (const p of this.conns.values()) this.sendTo(p.conn, { t: 'bye', reason: 'Host hat die Lobby geschlossen.' });
    clearInterval(this.timer);
    const peer = this.peer;
    this.peer = null; this.hostConn = null;
    this.conns.clear();
    this.players = []; this.myId = ''; this.race = null;
    const was = this.role;
    this.role = 'off';
    // kurz warten, damit das "bye" noch rausgeht
    if (peer) setTimeout(() => peer.destroy(), 300);
    if (notify && was !== 'off') this.ev.roster([]);
  }

  private closed(reason: string) {
    this.leave(false);
    this.ev.roster([]);
    this.ev.closed(reason);
  }

  private startTimer() {
    clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      const now = performance.now();
      if (this.role === 'host') {
        for (const [id, p] of this.conns) if (now - p.seen > 10000) { p.conn.close(); this.drop(id); }
        this.checkRace(now);
      } else if (this.role === 'client' && this.myId && now - this.lastSeen > 10000) {
        this.closed('Verbindung zum Host verloren.');
      }
    }, 1000);
  }

  private sendTo(c: DataConnection, m: Msg) { if (c.open) try { c.send(m); } catch { /* weg */ } }
  private broadcast(m: Msg, except?: string) { for (const [id, p] of this.conns) if (id !== except && p.info) this.sendTo(p.conn, m); }

  // ---------- Host ----------
  private accept(c: DataConnection) {
    const id = c.peer;
    c.on('open', () => {
      if (this.conns.size + 1 >= MAX_PLAYERS) { this.sendTo(c, { t: 'bye', reason: `Lobby ist voll (${MAX_PLAYERS}).` }); setTimeout(() => c.close(), 300); return; }
      this.conns.set(id, { conn: c, info: null, seen: performance.now() });
    });
    c.on('data', (d) => this.fromClient(id, d as Msg));
    c.on('close', () => this.drop(id));
    c.on('error', () => this.drop(id));
  }
  private drop(id: string) {
    const p = this.conns.get(id);
    if (!p) return;
    this.conns.delete(id);
    if (p.info) {
      this.players = this.players.filter((x) => x.id !== id);
      this.broadcast({ t: 'roster', players: this.players });
      this.ev.roster(this.players);
      this.ev.status(`${p.info.name} ist gegangen.`);
      const r = this.race?.rows.get(id);
      if (r && !r.done) { r.done = true; r.time = null; this.pushResults(); }
    }
  }
  private fromClient(id: string, m: Msg) {
    const p = this.conns.get(id);
    if (!p || !m || typeof m !== 'object') return;
    p.seen = performance.now();
    if (m.t === 'hello') {
      if (m.v !== PROTO) { this.sendTo(p.conn, { t: 'bye', reason: 'Andere Spielversion. Seite neu laden.' }); return; }
      p.info = { id, name: cleanName(String(m.name)), eq: m.eq, host: false };
      this.players.push(p.info);
      this.sendTo(p.conn, { t: 'welcome', id, players: this.players });
      this.broadcast({ t: 'roster', players: this.players }, id);
      this.ev.roster(this.players);
      this.ev.status(`${p.info.name} ist da.`);
    } else if (!p.info) return;
    else if (m.t === 's' && Array.isArray(m.s)) {
      this.ev.snap(id, m.s);
      this.broadcast({ t: 's', id, s: m.s }, id);
    } else if (m.t === 'eq') {
      p.info.name = cleanName(String(m.name)); p.info.eq = m.eq;
      this.broadcast({ t: 'roster', players: this.players });
      this.ev.roster(this.players);
    } else if (m.t === 'fin') this.onFinish(id, m.n, m.time, m.missed);
  }

  /** Host: Rennen für alle starten. */
  startRace() {
    if (!this.isHost) return;
    const n = ++this.raceNo;
    const rows = new Map<string, ResultRow>();
    for (const p of this.players) rows.set(p.id, { id: p.id, name: p.name, time: null, missed: 0, done: false });
    this.race = { n, rows, firstFin: 0, final: false };
    this.broadcast({ t: 'race', n });
    this.ev.race(n);
  }
  private onFinish(id: string, n: number, time: number | null, missed: number) {
    const r = this.race;
    if (!r || r.n !== n || r.final) return;
    const row = r.rows.get(id);
    if (!row || row.done) return;
    row.done = true;
    row.time = typeof time === 'number' && isFinite(time) && time > 0 ? time : null;
    row.missed = missed | 0;
    if (row.time !== null && !r.firstFin) r.firstFin = performance.now();
    this.pushResults();
  }
  private checkRace(now: number) {
    const r = this.race;
    // wer 90 s nach dem Ersten noch nicht im Ziel ist, zählt als nicht angekommen
    if (r && !r.final && r.firstFin && now - r.firstFin > 90000) {
      for (const row of r.rows.values()) if (!row.done) row.done = true;
      this.pushResults();
    }
  }
  private pushResults() {
    const r = this.race!;
    const rows = [...r.rows.values()].sort((a, b) => (a.time ?? 1e9) - (b.time ?? 1e9) || Number(b.done) - Number(a.done));
    r.final = rows.every((x) => x.done);
    this.broadcast({ t: 'res', n: r.n, rows, final: r.final });
    this.ev.results(rows, r.final, r.n);
  }

  // ---------- Gast ----------
  private fromHost(m: Msg, joinTimer: ReturnType<typeof setTimeout>) {
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'welcome':
        clearTimeout(joinTimer);
        this.myId = m.id; this.players = m.players;
        this.ev.roster(this.players);
        this.ev.status(`In der Lobby ${this.code}`);
        break;
      case 'roster': this.players = m.players; this.ev.roster(this.players); break;
      case 's': if (m.id) this.ev.snap(m.id, m.s); break;
      case 'race': this.raceNo = m.n; this.ev.race(m.n); break;
      case 'res': this.ev.results(m.rows, m.final, m.n); break;
      case 'bye': clearTimeout(joinTimer); this.closed(m.reason); break;
    }
  }

  // ---------- beide ----------
  sendSnap(s: Snap) {
    if (this.role === 'host') this.broadcast({ t: 's', id: 'host', s });
    else if (this.hostConn && this.myId) this.sendTo(this.hostConn, { t: 's', s });
  }
  sendEquip() {
    const me = this.me();
    if (this.role === 'host') {
      const p = this.players.find((x) => x.id === 'host');
      if (p) { p.name = me.name; p.eq = me.eq; this.broadcast({ t: 'roster', players: this.players }); this.ev.roster(this.players); }
    } else if (this.hostConn && this.myId) this.sendTo(this.hostConn, { t: 'eq', ...me });
  }
  finish(n: number, time: number | null, missed: number) {
    if (this.role === 'host') this.onFinish('host', n, time, missed);
    else if (this.hostConn) this.sendTo(this.hostConn, { t: 'fin', n, time, missed });
  }
}
