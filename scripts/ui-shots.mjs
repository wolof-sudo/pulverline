// UI-Bilder aller Bildschirme, Desktop und Handy quer, DPR 2: node scripts/ui-shots.mjs <tag>
import puppeteer from 'puppeteer-core';
const tag = process.argv[2] || 'ui';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const DEVS = { desk: { n: 'desk', w: 1280, h: 720, touch: false }, phone: { n: 'phone', w: 844, h: 390, touch: true }, hoch: { n: 'hoch', w: 390, h: 844, touch: true }, tablet: { n: 'tablet', w: 1024, h: 768, touch: true } };
const want = (process.argv[3] || 'desk,phone').split(',');
for (const dev of want.map((k) => DEVS[k])) {
  const p = await b.newPage();
  p.on('pageerror', (e) => errs.push(dev.n + ': ' + e.message));
  await p.setViewport({ width: dev.w, height: dev.h, deviceScaleFactor: 2, isMobile: dev.touch, hasTouch: dev.touch });
  await p.goto('http://localhost:4173/', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__pl?.ready && document.getElementById('loading').classList.contains('done'), { timeout: 180000 });
  await p.evaluate(() => { const pl = window.__pl; pl.atmos.phase = 0.2; pl.atmos.dayLength = 1e9; pl.profile.coins = 12450; pl.advance(0.3); });
  const shot = async (name) => { await new Promise((r) => setTimeout(r, 650)); await p.screenshot({ path: `/tmp/px/${tag}-${dev.n}-${name}.png` }); };
  await shot('menu');
  for (const id of ['pCareer', 'pShop', 'pOnline', 'pCtrl']) {
    await p.evaluate((id) => { window.__pl.openPanel(id); }, id);
    await shot(id.slice(1).toLowerCase());
  }
  await p.evaluate(() => { window.__pl.toMenu(); window.__pl.startRun(null); window.__pl.advance(3); });
  await shot('hud');
  await p.evaluate(() => window.__pl.setPause(true));
  await shot('pause');
  await p.evaluate(() => { window.__pl.setPause(false); window.__pl.startRun(0); window.__pl.advance(5); });
  await shot('race');
  await p.evaluate(() => { const pl = window.__pl, s = pl.skier; s.pos.z = pl.finishZ - 1; s.pos.x = pl.pathX(pl.finishZ - 1); s.pos.y = pl.ground(s.pos.x, s.pos.z); s.vel.set(0, 0, 20); pl.advance(2); });
  await new Promise((r) => setTimeout(r, 1200)); await shot('results');
  await p.close();
}
console.log('errors', errs);
await b.close();
