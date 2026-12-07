import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.setViewport({ width: 915, height: 412, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, isLandscape: true });
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
for (const q of ['mittel', 'hoch']) {
  await p.evaluate((q) => { const pl = window.__pl; pl.setQuality(q); pl.startRun(null); pl.advance(1); pl.atmos.phase = 0.25; const s = pl.skier; const z = 300; s.reset(34 * Math.sin(z * 0.0062 + 0.4) + 17 * Math.sin(z * 0.0151 + 1.3) - 25, z, 0.2, 20); pl.advance(1.5); }, q);
  await new Promise(r => setTimeout(r, 800));
  await p.screenshot({ path: `/tmp/px/phone-${q}.png` });
}
await b.close();
