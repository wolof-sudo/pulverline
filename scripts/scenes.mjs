// Szenen mit fester Zeit (advance) anfahren und fotografieren.
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || '/tmp/scenes';
const only = process.argv[4];
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); else if (m.text().startsWith('#')) console.log(m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__pl?.ready, { timeout: 120000 });
await page.evaluate(() => { window.__pl.startRun(null); window.__pl.advance(1); });
// Szenen: [name, z, Versatz, Tempo, Tasten am Boden, Tasten in der Luft, Zeitpunkte]
const scenes = [
  ['kicker', 150, 0, 21, ['ArrowUp'], ['ShiftLeft'], [1.6, 2.0, 2.5, 3.2, 4.2]],
  ['spin', 1110, 0, 23, [], ['ArrowRight'], [1.0, 1.6, 2.2, 3.5]],
  ['flip', 870, -7, 22, [], ['ArrowDown'], [1.0, 1.5, 2.0, 3.0]],
  ['pgflip', 150, 0, 21, ['ArrowUp'], ['PageDown'], [1.6, 2.2, 3.0, 4.2]],
  ['crash', 150, 0, 21, ['ArrowUp'], ['ArrowRight'], [1.6, 2.6, 4.0, 6.5]],
  ['carve', 520, -6, 24, ['ArrowRight'], [], [1.2]],
  ['trees', 750, -12, 18, [], [], [0.8, 2.2]],
];
for (const [name, z, off, v, gk, ak, shots] of scenes) {
  if (only && name !== only) continue;
  await page.evaluate((z, off, v) => {
    const pl = window.__pl; pl.keys.clear();
    const px = (z) => 34 * Math.sin(z * 0.0062 + 0.4) + 17 * Math.sin(z * 0.0151 + 1.3) - 25;
    const yaw = Math.atan2(34 * 0.0062 * Math.cos(z * 0.0062 + 0.4) + 17 * 0.0151 * Math.cos(z * 0.0151 + 1.3), 1);
    pl.skier.reset(px(z) + off * Math.cos(yaw), z, yaw, v);
  }, z, off, v);
  let t0 = 0;
  for (const [i, t] of shots.entries()) {
    const info = await page.evaluate((dt, gk, ak) => {
      window.__pl.advance(dt, (s, k) => {
        for (const x of [...gk, ...ak]) k.delete(x);
        for (const x of (s.onGround ? gk : ak)) k.add(x);
      });
      const k = window.__pl.skier;
      return `z=${k.pos.z.toFixed(0)} v=${(k.speed*3.6).toFixed(0)} ground=${k.onGround} air=${k.airTime.toFixed(2)} yaw=${(k.airYaw*57.3).toFixed(0)} pitch=${(k.airPitch*57.3).toFixed(0)} crash=${k.crashT>0} tricks="${document.getElementById('tricks').textContent}"`;
    }, t - t0, gk, ak);
    t0 = t;
    console.log(name, i, info);
    await page.screenshot({ path: `${out}/${name}-${i}.png` });
  }
}
console.log('errors:', errs.length ? errs.join('\n') : 'none');
await browser.close();
