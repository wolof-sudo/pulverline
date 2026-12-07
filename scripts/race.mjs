// Ganze Fahrt mit Bot im Browser: Ziel, Ergebnis-Panel, Geist beim zweiten Lauf.
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || '/tmp/scenes';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.goto(url, { waitUntil: 'domcontentloaded' });
await new Promise(r => setTimeout(r, 2500));
await page.click('#startBtn');
const bot = () => page.evaluate(() => {
  const px = (z) => 34 * Math.sin(z * 0.0062 + 0.4) + 17 * Math.sin(z * 0.0151 + 1.3) - 25;
  let n = 0;
  while (window.__pl.state !== 'done' && n++ < 200) window.__pl.advance(1, (s, k) => {
    k.clear();
    if (!s.onGround) return;
    const z = s.pos.z + 25;
    const want = Math.atan2(px(z) - s.pos.x, 25);
    const err = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
    if (err < -0.05) k.add('ArrowRight'); else if (err > 0.05) k.add('ArrowLeft');
    if (Math.abs(err) < 0.1) k.add('ArrowUp');
  });
  return { state: window.__pl.state, time: document.getElementById('time').textContent, sub: document.getElementById('sub').textContent };
});
console.log('run1', JSON.stringify(await bot()));
await page.evaluate(() => window.__pl.advance(2));
await page.screenshot({ path: `${out}/results.png` });
await page.keyboard.press('Enter');
await page.evaluate(() => window.__pl.advance(4.5));
await page.evaluate(() => window.__pl.advance(2.5, (s, k) => { k.clear(); k.add('ArrowLeft'); }));
await page.screenshot({ path: `${out}/ghost.png` });
console.log('errors:', errs.length ? errs.join('\n') : 'none');
await browser.close();
