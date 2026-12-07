import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 420, height: 420 });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type()==='error' && errs.push(m.text()));
await p.goto('http://localhost:5173/dev/rider.html'); await p.waitForFunction(() => window.ready, { timeout: 60000 });
for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) { await p.evaluate((i, j) => window.render(i, j), i, j); await p.screenshot({ path: `/tmp/sc/r${i}${j}.png` }); }
console.log(errs.join('\n') || 'ok'); await b.close();
