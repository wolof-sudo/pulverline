import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
const t0 = Date.now();
await p.goto('http://localhost:4173/', { waitUntil: 'load' });
await p.waitForFunction(() => window.__pl && document.getElementById('loading').classList.contains('done'), { timeout: 180000 });
console.log('load ms', Date.now() - t0);
const cams = JSON.parse(process.argv[2]);
for (const [i, c] of cams.entries()) {
  await p.evaluate((c) => { const pl = window.__pl; pl.startRun(null); pl.atmos.phase = 0.2; pl.atmos.dayLength = 1e9; document.getElementById('hud').style.visibility = 'hidden'; document.getElementById('toasts').style.display='none'; pl.debugCam(c); for (let k = 0; k < 40; k++) pl.advance(0.02); }, c);
  await new Promise(r => setTimeout(r, 1500));
  await p.screenshot({ path: `/tmp/px/over-${i}.png` });
}
console.log(await p.evaluate(() => JSON.stringify(window.__pl.info())));
console.log('errors', errs.slice(0, 5));
await b.close();
