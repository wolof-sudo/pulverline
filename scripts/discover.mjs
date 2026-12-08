// Edelweiss, Radar, Ringkette: node scripts/discover.mjs (Preview auf :4173)
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready && document.getElementById('loading').classList.contains('done'), { timeout: 180000 });
const r = await p.evaluate(() => {
  const pl = window.__pl, s = pl.skier, out = {};
  pl.startRun(null); pl.advance(0.2);
  const fly = (x, y, z, v) => { s.pos.set(x, y, z); s.vel.set(0, 0, v); pl.advance(0.05); };
  // Edelweiss e2 (am Boden): 6 m davor hinfahren
  const f = pl.disc.F[1]; const c0 = pl.profile.coins;
  s.pos.set(f.x, pl.ground(f.x, f.z - 6), f.z - 6); s.vel.set(0, 0, 15); pl.advance(0.6);
  out.flower = pl.profile.found.includes(f.id); out.coins = pl.profile.coins - c0;
  // Ringkette 0: durch jeden Ring fliegen (Position knapp davor, frozen-frei)
  let hits = 0; const rings = pl.disc.R.filter((x) => x.chain === 0);
  for (const g of rings) { const b0 = s.boost; s.pos.set(g.x, g.y - 0.9, g.z - 0.4); s.vel.set(0, 0, 20); s.onGround = false; pl.advance(1 / 30); if (s.boost > b0 || s.boost === 1) hits++; }
  out.rings = `${hits}/${rings.length}`; out.boost = s.boost;
  // Radar Pulverline
  const d = pl.disc.D[0], P = pl.pistes[0];
  s.pos.set(P.x(d.z - 3), pl.ground(P.x(d.z - 3), d.z - 3), d.z - 3); s.vel.set(0, 0, 22); pl.advance(0.4);
  out.radar = pl.profile.radar.pulverline;
  return out;
});
console.log(JSON.stringify(r), errs.join('\n') || 'ok'); await b.close();
