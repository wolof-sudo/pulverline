// Vergleichsbilder für die Grafik: gleiche Szenen, DPR 2. Aufruf: node scripts/gfx-shots.mjs vorher
import puppeteer from 'puppeteer-core';
const tag = process.argv[2] || 'x';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', e => errs.push(e.message));
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
await p.evaluate(() => { const pl = window.__pl; pl.startRun(null); pl.atmos.phase = 0.2; pl.atmos.dayLength = 1e9; pl.advance(7); document.getElementById('hud').style.visibility = 'hidden'; document.getElementById('toasts').style.display = 'none'; });
const shot = async (n) => { await new Promise(r => setTimeout(r, 400)); await p.screenshot({ path: `/tmp/px/${tag}-${n}.png` }); };
await shot('fahrt');
await p.evaluate(() => { const pl = window.__pl; pl.debugCam([30, 40, -60, 0, -60, 300]); pl.advance(0.05); });
await shot('tal');
await p.evaluate(() => { const pl = window.__pl; pl.debugCam([120, -70, 330, 230, -175, 500]); pl.advance(0.05); });
await shot('wald');
await p.evaluate(() => { const pl = window.__pl; pl.atmos.phase = 0.47; pl.debugCam([30, 40, -60, 0, -60, 300]); pl.advance(0.05); });
await shot('abend');
console.log(errs.join('\n') || 'ok'); await b.close();
