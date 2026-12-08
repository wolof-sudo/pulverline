// Fahrer fährt von hinten in einen NPC: erwartet Rempler-Meldung, keine Fehler.
import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
const r = await p.evaluate(() => { const pl = window.__pl; pl.startRun(null); pl.advance(1);
  const s = pl.npcs.skiers.find(s => !s.p2 && s.z > 60 && s.z < 1200) || pl.npcs.skiers[0];
  s.v = 6; s.A = 0; // geradeaus, langsam
  pl.skier.reset(-20, s.z - 30, 0, 0); pl.advance(0.3); // Kamera in die Nähe, damit der NPC gezeichnet wird
  const q = s.m.root.position;
  pl.skier.reset(q.x, q.z - 10, 0, 18); pl.advance(0.05);
  const log = []; let toast = ''; for (let i = 0; i < 60; i++) { pl.advance(1/30, (sk) => { sk.pos.x = q.x; }); const t = document.querySelector('#tricks')?.textContent || ''; const nb = pl.npcs.nearby(pl.skier.pos, 6, []); if (i % 6 === 0) log.push([pl.skier.pos.z.toFixed(1), q.z.toFixed(1), pl.skier.speed.toFixed(1), pl.state, nb.map(n => n.d.toFixed(1)).join('/')]); if (t.includes('Rempler')) { toast = t; break; } }
  return { log, toast, z: pl.skier.pos.z.toFixed(1), npcZ: q.z.toFixed(1), npcV: s.v.toFixed(1) }; });
console.log(JSON.stringify(r), errs.join('\n') || 'no errors');
await b.close();
