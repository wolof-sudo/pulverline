// Lobby und Shop: Bilder vom Menü mit Fahrer, Shop-Kacheln je Fach.
import puppeteer from 'puppeteer-core';
const out = process.argv[2] || '/tmp/px';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1.5 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
await p.evaluate(() => { window.__pl.atmos.phase = 0.22; window.__pl.profile.coins = 50000; });
await new Promise((r) => setTimeout(r, 2500));
await p.screenshot({ path: `${out}/lobby.png` });
await p.click('#mShop');
for (const slot of ['gear', 'suit', 'hat', 'pack']) {
  await p.click(`#pShop [data-slot=${slot}]`);
  await p.waitForFunction(() => [...document.querySelectorAll('#rack .pic')].every((x) => x.classList.contains('ready')), { timeout: 120000 }).catch(() => errs.push('Bilder nicht fertig: ' + slot));
  await new Promise((r) => setTimeout(r, 1500));
  await p.screenshot({ path: `${out}/shop-${slot}.png` });
}
console.log(errs.join('\n') || 'ok'); await b.close();
