// Screenshots + Konsolenfehler im echten Browser (headless Chrome, Software-WebGL).
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || '/tmp/shots';
const plan = process.argv[4] || 'default';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1280,720'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
await new Promise(r => setTimeout(r, 2500));
await page.screenshot({ path: `${out}/0-menu.png` });
await page.click('#startBtn');
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const st = () => page.evaluate(() => { const s = window.__pl.skier; return { state: window.__pl.state, z: s.pos.z.toFixed(1), x: s.pos.x.toFixed(1), v: (s.speed*3.6).toFixed(0), ground: s.onGround, fps: 0 }; });
await wait(1000);
await page.screenshot({ path: `${out}/1-countdown.png` });
// Bot: Ein einfacher Steuer-Loop im Browser, damit die Fahrt auch bei wenig FPS sinnvoll bleibt
await page.evaluate((plan) => {
  const pl = window.__pl;
  window.__bot = setInterval(() => {
    const s = pl.skier; const k = pl.keys;
    const gates = window.__gates;
    k.delete('ArrowLeft'); k.delete('ArrowRight');
    const tx = -25 + 34*Math.sin((s.pos.z+30)*0.0062+0.4) + 17*Math.sin((s.pos.z+30)*0.0151+1.3);
    const want = Math.atan2(tx - s.pos.x, 30);
    const err = Math.atan2(Math.sin(want - s.heading), Math.cos(want - s.heading));
    if (s.onGround) { if (err < -0.05) k.add('ArrowRight'); else if (err > 0.05) k.add('ArrowLeft'); }
    else if (plan === 'spin') k.add('ArrowRight');
    if (plan === 'tuck') k.add('ArrowUp');
  }, 30);
}, plan);
for (let i = 0; i < 6; i++) {
  await wait(i === 0 ? 4000 : 3500);
  console.log(JSON.stringify(await st()));
  await page.screenshot({ path: `${out}/${2 + i}-ride.png` });
}
const fps = await page.evaluate(() => new Promise(res => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else res(n / 2); }; requestAnimationFrame(f); }));
console.log('fps (software-render)', fps);
console.log('errors:', errs.length ? errs.slice(0, 15).join('\n') : 'none');
await browser.close();
