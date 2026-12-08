// Online-Lobby im Spiel: andere Fahrer zeigen (mit Interpolation), Menü-Panel, Rennen.
import * as THREE from 'three';
import { RiderModel } from './rider';
import { addOutlines } from './toon';
import { ITEMS, type Slot } from './profile';
import { Net, SNAP_HZ, F_MENU, F_BOOST, cleanName, cleanCode, MAX_PLAYERS, type Equip, type PlayerInfo, type ResultRow, type Snap } from './net';

const DELAY = 0.12; // Sekunden Puffer: wir zeigen andere leicht verzögert, dafür flüssig
const NAME_KEY = 'pulverline.name';

interface Remote {
  info: PlayerInfo;
  model: RiderModel;
  tag: THREE.Sprite;
  buf: Snap[];        // nach Sendezeit sortiert
  offset: number;     // lokale Zeit minus Sendezeit (geschätzt)
  eqKey: string;
  pos: THREE.Vector3; // zuletzt gezeigte Position (für Karte)
  visible: boolean;
}

export interface OnlineHooks {
  dress(m: RiderModel, eq: Equip): void;
  me(): { name: string; eq: Equip };
  startRace(n: number): void;
  results(rows: ResultRow[], final: boolean): void;
  note(text: string): void;
  inRace(): boolean;
}

const DEFAULT_EQ: Equip = { gear: 'ski_allround', suit: 'suit_blue', goggles: 'gog_clear', hat: 'hat_helmet', pack: 'pack_none' };
/** Ausrüstung von anderen nur mit bekannten Teilen übernehmen (fremde Daten). */
function safeEq(eq: unknown): Equip {
  const out = { ...DEFAULT_EQ };
  if (eq && typeof eq === 'object') for (const slot of Object.keys(DEFAULT_EQ) as Slot[]) {
    const id = (eq as Record<string, unknown>)[slot];
    if (typeof id === 'string' && ITEMS.some((i) => i.id === id && i.slot === slot)) out[slot] = id;
  }
  return out;
}

const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();

function nameTag(text: string) {
  const c = document.createElement('canvas');
  const px = 2;
  const ctx = c.getContext('2d')!;
  ctx.font = `800 ${22 * px}px system-ui, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + 24 * px, h = 34 * px;
  c.width = w; c.height = h;
  ctx.font = `800 ${22 * px}px system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(16,35,63,0.78)';
  const r = h / 2;
  ctx.beginPath(); ctx.moveTo(r, 0); ctx.arcTo(w, 0, w, h, r); ctx.arcTo(w, h, 0, h, r); ctx.arcTo(0, h, 0, 0, r); ctx.arcTo(0, 0, w, 0, r); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + px);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: true, depthWrite: false, sizeAttenuation: false, transparent: true });
  const s = new THREE.Sprite(mat);
  s.center.set(0.5, 0);
  const H = 0.045; // Anteil der Bildschirmhöhe
  s.scale.set(H * w / h, H, 1);
  s.renderOrder = 10;
  return s;
}

export class Online {
  net: Net;
  group = new THREE.Group();
  remotes = new Map<string, Remote>();
  private sendT = 0;
  raceN = 0;
  results: ResultRow[] = [];
  resultsFinal = false;

  constructor(private hooks: OnlineHooks) {
    this.net = new Net({
      status: (t, bad) => this.setStatus(t, bad),
      roster: (p) => this.onRoster(p),
      snap: (id, s) => this.onSnap(id, s),
      race: (n) => { this.raceN = n; this.results = []; this.resultsFinal = false; this.hooks.startRace(n); },
      results: (rows, final, n) => { if (n !== this.raceN) return; this.results = rows; this.resultsFinal = final; this.hooks.results(rows, final); },
      closed: (reason) => { this.hooks.note(reason); this.setStatus(reason, true); this.render(); },
    }, () => this.hooks.me());
    this.bindUi();
  }

  static savedName() {
    try { return localStorage.getItem(NAME_KEY) || ''; } catch { return ''; }
  }

  get myName() { return cleanName(($('olName') as HTMLInputElement).value || Online.savedName() || 'Fahrer'); }

  // ---------- Fahrer der anderen ----------
  private onRoster(players: PlayerInfo[]) {
    const ids = new Set(players.map((p) => p.id));
    for (const [id, r] of this.remotes) if (!ids.has(id) || id === this.net.myId) this.removeRemote(id, r);
    for (const p of players) {
      if (p.id === this.net.myId) continue;
      let r = this.remotes.get(p.id);
      if (!r) {
        const model = new RiderModel();
        addOutlines(model.root, 1.2);
        const tag = nameTag(p.name);
        tag.position.y = 2.15;
        model.root.add(tag);
        model.root.visible = false;
        this.group.add(model.root);
        r = { info: p, model, tag, buf: [], offset: NaN, eqKey: '', pos: new THREE.Vector3(), visible: false };
        this.remotes.set(p.id, r);
      }
      if (r.info.name !== p.name) {
        r.model.root.remove(r.tag); r.tag.material.map?.dispose(); r.tag.material.dispose();
        r.tag = nameTag(p.name); r.tag.position.y = 2.15; r.model.root.add(r.tag);
      }
      r.info = p;
      p.eq = safeEq(p.eq);
      const key = JSON.stringify(p.eq);
      if (key !== r.eqKey) { r.eqKey = key; this.hooks.dress(r.model, p.eq); }
    }
    this.render();
  }
  private removeRemote(id: string, r: Remote) {
    this.group.remove(r.model.root);
    r.model.dispose();
    r.tag.material.map?.dispose(); r.tag.material.dispose();
    this.remotes.delete(id);
  }
  private onSnap(id: string, s: Snap) {
    const r = this.remotes.get(id);
    if (!r || !Array.isArray(s) || s.length < 14 || !s.every((v) => typeof v === 'number' && isFinite(v))) return;
    const now = performance.now() / 1000;
    const off = now - s[0];
    // Uhrenabstand: kleinster beobachteter Wert (= schnellstes Paket), langsam nachgeführt
    r.offset = isNaN(r.offset) ? off : Math.min(off, r.offset + 0.002);
    if (r.buf.length && s[0] <= r.buf[r.buf.length - 1][0]) return; // veraltet
    r.buf.push(s);
    if (r.buf.length > 40) r.buf.splice(0, r.buf.length - 40);
  }

  /** Jeden Frame: eigenen Zustand senden, andere Fahrer setzen. */
  update(dt: number, t: number, mine: () => Snap) {
    if (!this.net.online) { this.group.visible = false; return; }
    this.group.visible = true;
    this.sendT += dt;
    if (this.sendT >= 1 / SNAP_HZ) {
      this.sendT = Math.min(this.sendT - 1 / SNAP_HZ, 1 / SNAP_HZ);
      this.net.sendSnap(mine());
    }
    const now = performance.now() / 1000;
    for (const r of this.remotes.values()) {
      const b = r.buf;
      if (!b.length) { r.model.root.visible = false; continue; }
      const rt = now - r.offset - DELAY;
      // passendes Paar suchen
      let i = b.length - 1;
      while (i > 0 && b[i - 1][0] > rt) i--;
      let a: Snap, c: Snap, f: number;
      if (i === 0 || b.length === 1) { a = c = b[0]; f = 0; }
      else if (b[i][0] <= rt) { // hinter dem neuesten: kurz weiterrechnen, max. 0.25 s
        a = b[i - 1]; c = b[i];
        f = 1 + Math.min(0.25, rt - c[0]) / Math.max(0.01, c[0] - a[0]);
      } else { a = b[i - 1]; c = b[i]; f = (rt - a[0]) / Math.max(1e-3, c[0] - a[0]); }
      // alte Pakete wegwerfen
      if (i > 2) b.splice(0, i - 2);
      const L = (k: number) => a[k] + (c[k] - a[k]) * f;
      const flags = c[13] | 0;
      const stale = now - r.offset - c[0] > 3; // 3 s nichts gehört: ausblenden
      const vis = !(flags & F_MENU) && !stale;
      r.model.root.visible = vis;
      r.visible = vis;
      if (!vis) continue;
      r.pos.set(L(1), L(2), L(3));
      r.model.root.position.copy(r.pos);
      q1.set(a[4], a[5], a[6], a[7]); q2.set(c[4], c[5], c[6], c[7]);
      r.model.root.quaternion.slerpQuaternions(q1, q2, Math.min(1, f));
      r.model.pose(L(8), L(9), L(10), c[11], t, L(12));
      r.model.flicker(t, flags & F_BOOST ? 1.3 : 0.35);
    }
  }

  /** Positionen der anderen für die Karte. */
  others() {
    const out: { x: number; z: number }[] = [];
    for (const r of this.remotes.values()) if (r.visible) out.push({ x: r.pos.x, z: r.pos.z });
    return out;
  }

  // ---------- Menü ----------
  private statusText = '';
  private statusBad = false;
  private setStatus(t: string, bad = false) { this.statusText = t; this.statusBad = bad; this.render(); }

  private bindUi() {
    const nameIn = $('olName') as HTMLInputElement;
    nameIn.value = Online.savedName();
    nameIn.addEventListener('change', () => {
      const n = cleanName(nameIn.value); nameIn.value = n;
      try { localStorage.setItem(NAME_KEY, n); } catch { /* egal */ }
      if (this.net.online) this.net.sendEquip();
    });
    const codeIn = $('olCode') as HTMLInputElement;
    codeIn.addEventListener('input', () => { codeIn.value = cleanCode(codeIn.value); });
    codeIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.join(codeIn.value); });
    $('olHost').addEventListener('click', () => { this.saveName(); this.net.host(); this.render(); });
    $('olJoin').addEventListener('click', () => this.join(codeIn.value));
    $('olLeave').addEventListener('click', () => { this.net.leave(); this.setStatus('Lobby verlassen.'); });
    $('olRace').addEventListener('click', () => this.net.startRace());
    $('olCopy').addEventListener('click', async () => {
      const url = this.link();
      try {
        if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: 'Pulverline', text: `Fahr mit mir! Code ${this.net.code}`, url });
        else { await navigator.clipboard.writeText(url); this.hooks.note('Link kopiert'); }
      } catch { /* abgebrochen */ }
    });
    this.render();
  }
  private saveName() {
    const n = this.myName;
    ($('olName') as HTMLInputElement).value = n;
    try { localStorage.setItem(NAME_KEY, n); } catch { /* egal */ }
  }
  join(code: string) {
    this.saveName();
    this.net.join(code);
    this.render();
  }
  link() {
    const u = new URL(location.href);
    u.search = ''; u.hash = '';
    u.searchParams.set('join', this.net.code);
    const sig = new URLSearchParams(location.search).get('sig');
    if (sig) u.searchParams.set('sig', sig);
    return u.toString();
  }

  render() {
    const on = this.net.online, host = this.net.isHost;
    $('olStart').hidden = on;
    $('olLobby').hidden = !on;
    const st = $('olStatus');
    st.textContent = this.statusText;
    st.classList.toggle('bad', this.statusBad);
    if (!on) return;
    $('olCodeShow').textContent = this.net.code || '…';
    $('olRace').hidden = !host;
    ($('olRace') as HTMLButtonElement).disabled = this.net.players.length < 1 || this.hooks.inRace();
    $('olWait').hidden = host;
    const list = $('olPlayers'); list.innerHTML = '';
    for (const p of this.net.players) {
      const li = document.createElement('li');
      const b = document.createElement('b'); b.textContent = p.name;
      li.append(b);
      const tags: string[] = [];
      if (p.host) tags.push('Host');
      if (p.id === this.net.myId) tags.push('Du');
      if (tags.length) { const s = document.createElement('span'); s.textContent = tags.join(' · '); li.append(s); }
      list.append(li);
    }
    $('olCount').textContent = `${this.net.players.length}/${MAX_PLAYERS}`;
  }
}

const $ = (id: string) => document.getElementById(id) as HTMLElement;
