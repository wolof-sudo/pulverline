// Fotos zu verschiedenen Tageszeiten und vom Stollen-Eingang.
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/', out = process.argv[3] || '/tmp/sc';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await p.goto(url, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 120000 });
await p.evaluate(() => { window.__pl.startRun(null); window.__pl.advance(1); });
for (const ph of [0.02, 0.25, 0.5, 0.75]) {
  await p.evaluate((ph) => { const pl = window.__pl; pl.atmos.phase = ph; const s = pl.skier; const z = 300; s.reset(34 * Math.sin(z * 0.0062 + 0.4) + 17 * Math.sin(z * 0.0151 + 1.3) - 25, z, 0.2, 20); pl.advance(1.5); }, ph);
  await p.screenshot({ path: `${out}/day-${ph}.png` });
}
await p.evaluate(() => { const pl = window.__pl; pl.atmos.phase = 0.2; const s = pl.skier, h = pl.tunnel.holes()[0]; s.reset(h.x + 13, h.z - 14, Math.atan2(-13, 14), 4); pl.advance(1.2, (s, k) => { k.clear(); k.add('ArrowDown'); }); });
await p.screenshot({ path: `${out}/portal.png` });
console.log(errs.join('\n') || 'ok'); await b.close();
