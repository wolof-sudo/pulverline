import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 640, height: 480 });
p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => m.type() === 'error' && console.log(m.text()));
await p.goto('http://localhost:5173/dev/buildings.html'); await p.waitForFunction(() => window.ready, { timeout: 60000 });
const shots = [['station', 0.5, 24, 7], ['station', 2.6, 24, 9], ['hut', 0.5, 20, 6], ['restaurant', 0.5, 34, 9]];
for (const [i, s] of shots.entries()) { await p.evaluate((s) => window.show(...s), s); await p.screenshot({ path: `/tmp/px/b${i}.png` }); }
await b.close();
