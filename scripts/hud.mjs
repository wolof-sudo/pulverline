import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
for (const [name, vp] of [['desk', { width: 1280, height: 720, deviceScaleFactor: 2 }], ['phone', { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  const p = await b.newPage(); await p.setViewport(vp);
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
  await p.evaluate(() => { const pl = window.__pl; pl.atmos.phase = 0.22; pl.startRun(null); pl.advance(5); });
  await new Promise((r) => setTimeout(r, 1500));
  await p.screenshot({ path: `/tmp/px/hud-${name}.png` });
  if (name === 'desk') {
    await p.keyboard.press('Escape'); await new Promise((r) => setTimeout(r, 600));
    const st = await p.evaluate(() => ({ paused: window.__pl.paused, z: window.__pl.skier.pos.z }));
    await new Promise((r) => setTimeout(r, 1000));
    const z2 = await p.evaluate(() => window.__pl.skier.pos.z);
    console.log('pause', JSON.stringify(st), 'z after 1s', z2);
    await p.screenshot({ path: '/tmp/px/pause.png' });
    await p.keyboard.press('Escape'); await new Promise((r) => setTimeout(r, 400));
    console.log('after esc paused=', await p.evaluate(() => window.__pl.paused), 'state', await p.evaluate(() => window.__pl.state));
    await p.evaluate(() => { const pl = window.__pl; pl.toMenu(); pl.startRun(0); pl.advance(6); });
    await new Promise((r) => setTimeout(r, 1500));
    await p.screenshot({ path: '/tmp/px/hud-race.png' });
  }
  await p.close();
}
console.log(errs.join('\n') || 'ok'); await b.close();
