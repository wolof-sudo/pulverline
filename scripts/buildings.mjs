import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540, deviceScaleFactor: +(process.argv[3] || 1) });
p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
const cams = JSON.parse(process.argv[2]);
await p.evaluate(() => { const pl = window.__pl; pl.startRun(null); pl.atmos.phase = 0.22; pl.advance(0.5); });
for (const [i, c] of cams.entries()) {
  await p.evaluate((c) => { const pl = window.__pl; if (c[6] != null) pl.atmos.phase = c[6]; pl.debugCam(c.slice(0, 6)); pl.advance(0.3); }, c);
  await new Promise(r => setTimeout(r, 300));
  await p.screenshot({ path: `/tmp/px/bld${i}.png` });
}
await b.close();
