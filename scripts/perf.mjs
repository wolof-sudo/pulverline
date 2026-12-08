import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
const r = await p.evaluate(() => { const pl = window.__pl; pl.startRun(null); const out = [];
  for (let i = 0; i < 6; i++) { pl.advance(8); const n = pl.npcs; out.push({ z: pl.skier.pos.z.toFixed(0), ...pl.info(), npcVis: [...n.skiers.map(s=>s.m), ...n.riders, ...n.standers.map(s=>s.m)].filter(m => m.root.visible).length }); }
  return out; });
console.log(JSON.stringify(r, null, 0));
await b.close();
