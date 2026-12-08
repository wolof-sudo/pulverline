// Headless-Test Tricks: Grabs nach Taste, Cork, Press/Butter, Grab auf der Rail, Box-Press. npx tsx scripts/tricks-sim.ts
import { Skier, emptyInput, type Input, type SkierEvent } from '../src/skier';
import { TrickScorer } from '../src/tricks';
import { pistes, rails, groundHeight } from '../src/world';
const P = pistes.find((p) => p.id === 'park')!;
const sc = new TrickScorer();
let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) fails++; };
const DT = 1 / 120;

/** Gross in die Luft schiessen und mit einem Eingabe-Plan fliegen lassen, bis gelandet. */
function air(plan: (t: number, i: Input) => void) {
  const s = new Skier(); const z = 120; s.reset(P.x(z), z, 0, 14);
  s.vel.y = 13; s.pos.y += 0.5; s.onGround = false;
  const ev: SkierEvent[] = []; let t = 0;
  while (t < 6) { const i = emptyInput(); plan(t, i); s.step(DT, i); t += DT; ev.push(...s.events); s.events.length = 0; if (ev.some((e) => e.type === 'land' || e.type === 'crash')) break; }
  return ev;
}
const land = (ev: SkierEvent[]) => ev.find((e) => e.type === 'land') as Extract<SkierEvent, { type: 'land' }> | undefined;

{ const l = land(air((t, i) => { if (t > 0.2 && t < 1.0) i.grab = 'mute'; else if (t > 1.0 && t < 1.8) i.grab = 'japan'; }));
  const r = l && sc.score(l); ok(!!r && r.name === 'Mute to Japan', `zwei Grabs: ${r?.name} ${r?.points}`); }
{ const l = land(air((t, i) => { if (t > 0.1 && t < 0.95) i.steer = 1; if (t > 0.2) i.jump = t > 0.3 && t < 1.2; }));
  const r = l && sc.score(l); ok(!!r && /Truck Driver/.test(r.name), `Truck Driver per Sprung in der Luft: ${r?.name} ${r?.points}`); }
{ const l = land(air((t, i) => { if (t > 0.05 && t < 1.05) i.flip = -1; if (t > 0.05) { const want = 2 * Math.PI * 2; i.steer = t < want / 7.2 + 0.05 ? 1 : 0; } }));
  const r = l && sc.score(l); ok(!!r && /Cork/.test(r.name), `Cork: ${r?.name ?? (l ? `spin ${l.spin} flips ${l.flips}` : 'Sturz')}`); }
// Coyote: Sprung erst kurz NACH dem Verlassen der Kante losgelassen zählt noch
{
  const ride = (rel: number | null) => {
    const s = new Skier(); const z = 255; s.reset(P.x(z), z, 0, 15);
    let t = 0, tk = -1, air = 0, maxY = 0;
    while (t < 8) { const i = emptyInput(); i.jump = tk < 0 || rel === null || t < tk + rel; if (rel === null) i.jump = false;
      s.step(DT, i); t += DT;
      for (const e of s.events) { if (e.type === 'takeoff' && tk < 0) tk = t; if (e.type === 'land' && tk >= 0 && air === 0) air = t - tk; }
      s.events.length = 0; if (tk >= 0) maxY = Math.max(maxY, s.pos.y - groundHeight(s.pos.x, s.pos.z)); if (air) break; }
    return { air, maxY };
  };
  const a = ride(null), b = ride(0.08);
  ok(b.air > a.air + 0.15, `Coyote-Sprung: ohne ${a.air.toFixed(2)} s, losgelassen +0.08 s ${b.air.toFixed(2)} s`);
}
// Press und Butter am Boden
{
  const s = new Skier(); const z = 200; s.reset(P.x(z), z, 0, 10);
  const ev: SkierEvent[] = []; let t = 0;
  while (t < 2.4) { const i = emptyInput(); i.grab = t < 1.2 ? 'nose' : null; if (t > 1.4 && t < 2.2) { i.grab = 'tail'; i.steer = 1; } s.step(DT, i); t += DT; ev.push(...s.events); s.events.length = 0; }
  const ps = ev.filter((e) => e.type === 'press') as Extract<SkierEvent, { type: 'press' }>[];
  ok(ps.length === 2, `Press-Events: ${ps.map((p) => sc.press(p.dir, p.time, p.spin).name).join(', ')}`);
  ok(ps[1]?.spin >= 180, `Butter mit Drehung ${ps[1]?.spin}`);
}
// Grab auf der Rail und Press auf der Box
for (const kind of ['rail', 'box'] as const) {
  const r = rails.find((x) => x.kind === kind)!;
  const s = new Skier(); const x = r.a.x - r.dir.x * 1.5, z = r.a.z - r.dir.z * 1.5;
  s.reset(x, z, r.yaw, 10); s.pos.y = Math.max(groundHeight(x, z), r.a.y + 0.3); s.onGround = false; s.vel.set(r.dir.x * 10, 0, r.dir.z * 10);
  let t = 0; let g: Extract<SkierEvent, { type: 'grind' }> | undefined;
  while (t < 8 && !g) { const i = emptyInput(); if (s.grind) { i.grab = kind === 'rail' ? 'mute' : 'nose'; i.steer = Math.max(-1, Math.min(1, s.balance * 3)); } s.step(DT, i); t += DT; g = s.events.find((e) => e.type === 'grind') as typeof g; s.events.length = 0; }
  ok(kind === 'rail' ? g?.grab?.kind === 'mute' : (g?.press ?? 0) > 0.5 && g?.pressDir === 1, `${kind}: ${JSON.stringify(g && { grab: g.grab, press: g.press.toFixed(2), dir: g.pressDir, bail: g.bail })}`);
}
// Flip-Hilfe auf echten Kickern: Park-Linie, an jedem Absprung kurz Flip tippen und zufällig lang drehen
for (const mode of ['flip', 'double', 'spin']) {
  const s = new Skier(); s.reset(P.x(150), 150, Math.atan2(P.x(151) - P.x(149), 2), 12);
  let t = 0, tOff = -1, seed = 3; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let spinFor = 0; const res: string[] = []; let crashes = 0;
  while (s.pos.z < 560 && t < 60) {
    const i = emptyInput();
    const tx = P.x(s.pos.z + 10); const want = Math.atan2(tx - s.pos.x, 10);
    if (s.onGround) i.steer = Math.max(-1, Math.min(1, -(want - s.heading) * 3)), i.up = true;
    else {
      const a = t - tOff;
      if (mode !== 'spin' && a > 0.05 && a < 0.12) i.flip = -1;
      if (mode === 'double' && a > 0.25 && a < 0.32) i.flip = -1;
      if (mode === 'spin' && a > 0.03 && a < spinFor) i.steer = 1;
    }
    s.step(DT, i); t += DT;
    for (const e of s.events) {
      if (e.type === 'takeoff') { tOff = t; spinFor = 0.2 + rnd() * 0.9; }
      if (e.type === 'land' && e.air > 0.8) res.push(`${e.flips}F/${e.spin}${e.sketchy ? '~' : ''}`);
      if (e.type === 'crash') { crashes++; res.push('X'); }
    }
    s.events.length = 0;
  }
  ok(crashes === 0, `${mode}: ${res.join(' ')}`);
}
if (fails) throw new Error(`${fails} Tests fehlgeschlagen`);
