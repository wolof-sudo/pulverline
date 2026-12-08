// Snowpark-Bilder: Überblick, Kicker, Fahrer auf einer Rail (DPR 2)
import puppeteer from 'puppeteer-core';
const tag = process.argv[2] || 'park';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
await p.goto('http://localhost:4173/', { waitUntil: 'load' });
await p.waitForFunction(() => window.__pl && document.getElementById('loading').classList.contains('done'), { timeout: 180000 });
await p.evaluate(() => { const pl = window.__pl; pl.startRun(null); pl.atmos.phase = 0.2; pl.atmos.dayLength = 1e9; document.getElementById('toasts').style.display = 'none'; });
// Schnellreise per Pausemenü
await p.keyboard.press('Escape');
await new Promise(r => setTimeout(r, 300));
const names = await p.$$eval('#pTravelList button', (bs) => bs.map((b) => b.textContent));
console.log('reiseziele', names);
await p.evaluate(() => [...document.querySelectorAll('#pTravelList button')].find((b) => b.textContent.includes('Snowpark')).click());
await p.evaluate(() => window.__pl.advance(0.5));
await new Promise(r => setTimeout(r, 800));
await p.screenshot({ path: `/tmp/px/${tag}-start.png` });
// Fahrer auf die lange Rail setzen und mitten im Grind fotografieren
const info = await p.evaluate(() => {
  const pl = window.__pl, s = pl.skier;
  const r = pl.rails[2];
  s.reset(r.a.x - r.dir.x * 1.5, r.a.z - r.dir.z * 1.5, r.yaw, 9);
  s.pos.y = r.a.y + 0.3; s.onGround = false; s.vel.set(r.dir.x * 9, 0, r.dir.z * 9);
  for (let i = 0; i < 50; i++) pl.advance(1 / 60);
  return { grinding: !!s.grind, bal: s.balance, on: document.getElementById('bal').className };
});
console.log(info);
await new Promise(r => setTimeout(r, 300));
await p.screenshot({ path: `/tmp/px/${tag}-rail.png` });
await p.evaluate(() => { const pl = window.__pl; const P = pl.pistes.find((q) => q.id === 'park'); const g = (x, z) => pl.skier.constructor && window.__pl.ground(x, z); document.getElementById('hud').style.visibility = 'hidden'; document.getElementById('bal').style.display = 'none'; const z0 = 560, z1 = 720; pl.debugCam([P.x(z0) + 12, g(P.x(z0), z0) + 22, z0, P.x(z1), g(P.x(z1), z1), z1]); pl.advance(0.05); });
await new Promise(r => setTimeout(r, 1200));
await p.screenshot({ path: `/tmp/px/${tag}-over.png` });
await p.evaluate(() => { const pl = window.__pl; const P = pl.pistes.find((q) => q.id === 'park'); const g = window.__pl.ground; const z0 = 230, z1 = 420; pl.debugCam([P.x(z0) - 25, g(P.x(z0), z0) + 18, z0, P.x(z1), g(P.x(z1), z1), z1]); pl.advance(0.05); });
await new Promise(r => setTimeout(r, 1200));
await p.screenshot({ path: `/tmp/px/${tag}-kicker.png` });
console.log('errors', errs);
await b.close();
