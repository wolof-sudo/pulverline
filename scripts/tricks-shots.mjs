// Bilder: Pause mit Trick-Liste (Desktop, Handy) und Grabs in der Luft. node scripts/tricks-shots.mjs <tag>
import puppeteer from 'puppeteer-core';
const tag = process.argv[2] || 'tr';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const dev of [{ n: 'desk', w: 1280, h: 720, touch: false }, { n: 'phone', w: 844, h: 390, touch: true }]) {
  const p = await b.newPage();
  p.on('pageerror', (e) => errs.push(dev.n + ': ' + e.message));
  await p.setViewport({ width: dev.w, height: dev.h, deviceScaleFactor: 2, isMobile: dev.touch, hasTouch: dev.touch });
  await p.goto('http://localhost:4173/', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__pl?.ready && document.getElementById('loading').classList.contains('done'), { timeout: 180000 });
  await p.evaluate(() => { const pl = window.__pl; pl.atmos.phase = 0.2; pl.atmos.dayLength = 1e9; pl.startRun(null); pl.advance(2); pl.setPause(true); document.getElementById('trickBtn').click(); });
  await sleep(700); await p.screenshot({ path: `/tmp/px/${tag}-${dev.n}-pause.png` });
  if (dev.n === 'desk') {
    await p.evaluate(() => window.__pl.setPause(false));
    for (const [key, name] of [['KeyJ', 'mute'], ['KeyI', 'nose'], ['KeyK', 'tail'], ['KeyO', 'truck']]) {
      await p.evaluate(() => { const s = window.__pl.skier; s.vel.y = 9; s.pos.y += 1; s.onGround = false; });
      await p.keyboard.down(key);
      await p.evaluate(() => window.__pl.advance(0.45));
      const st = await p.evaluate(() => [window.__pl.skier.curGrab, window.__pl.skier.onGround]);
      await sleep(500); await p.screenshot({ path: `/tmp/px/${tag}-grab-${name}.png` });
      console.log(name, st);
      await p.keyboard.up(key);
      await p.evaluate(() => window.__pl.advance(2));
    }
    console.log('combo', await p.evaluate(() => document.getElementById('combo').textContent), await p.evaluate(() => [...document.querySelectorAll('.trick')].map((t) => t.textContent)));
  }
  await p.close();
}
console.log('errors', errs);
await b.close();
