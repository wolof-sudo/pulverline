// Headless-Test Snowpark: grosse Kicker anfahren, Rail und Box sliden.
import { Skier, emptyInput } from '../src/skier';
import { pistes, rails, groundHeight } from '../src/world';
const P = pistes.find((p) => p.id === 'park')!;
const yawAt = (z: number) => Math.atan2(P.x(z + 1) - P.x(z - 1), 2);

// 1) gerade durch die Mitte: alle grossen Kicker
{
  const s = new Skier(); s.reset(P.x(150), 150, yawAt(150), 12);
  const inp = emptyInput(); let t = 0; const ev: string[] = [];
  while (s.pos.z < 560 && t < 60) {
    const tx = P.x(s.pos.z + 10);
    const want = Math.atan2(tx - s.pos.x, 10);
    inp.steer = Math.max(-1, Math.min(1, -(want - s.heading) * 3));
    inp.up = true;
    s.step(1 / 120, inp); t += 1 / 120;
    for (const e of s.events) if (e.type !== 'bump') ev.push(e.type === 'land' ? `land air=${e.air.toFixed(2)} imp=${e.impact.toFixed(1)}` : e.type === 'takeoff' ? `takeoff v=${(e.speed * 3.6).toFixed(0)}` : e.type);
    s.events.length = 0;
  }
  console.log('kicker-linie', ev.join(' | '));
}
// 2) jede Rail: kurz davor in der Luft auf Höhe, in Richtung der Rail
for (const r of rails) {
  const s = new Skier();
  const back = 1.5;
  const x = r.a.x - r.dir.x * back, z = r.a.z - r.dir.z * back;
  s.reset(x, z, r.yaw, 10);
  s.pos.y = Math.max(groundHeight(x, z), r.a.y + 0.3);
  s.onGround = false; s.vel.set(r.dir.x * 10, 0, r.dir.z * 10);
  const inp = emptyInput(); let t = 0; let res = 'kein grind';
  while (t < 6) {
    // Balance halten wie ein Spieler
    inp.steer = Math.max(-1, Math.min(1, s.balance * 2.5));
    s.step(1 / 120, inp); t += 1 / 120;
    const g = s.events.find((e) => e.type === 'grind');
    if (g && g.type === 'grind') { res = `${g.kind} t=${g.time.toFixed(2)} bal=${g.balance.toFixed(2)} bail=${g.bail}`; break; }
  }
  console.log(`rail z=${r.a.z.toFixed(0)} ${r.kind} len=${r.len.toFixed(0)}:`, res);
}
