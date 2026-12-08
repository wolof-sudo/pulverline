import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540 });
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
const r = await p.evaluate(() => { const pl = window.__pl; pl.startRun(null); pl.advance(16);
  const base = pl.info(); const out = [['all', base.calls, base.tris]];
  for (const c of pl.scene.children) { if (!c.visible) continue; c.visible = false; pl.advance(0.01); const i = pl.info(); c.visible = true; const dt = base.tris - i.tris; if (dt > 20000 || base.calls - i.calls > 15) out.push([c.type + ':' + (c.name || c.children.length), base.calls - i.calls, dt]); }
  return out; });
console.log(r.map(x => x.join(' ')).join('\n'));
await b.close();
