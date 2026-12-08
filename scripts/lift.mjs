import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540, deviceScaleFactor: 1 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
const t0 = Date.now();
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
console.log('loaded', Date.now() - t0);
const shot = async (n) => { await new Promise(r => setTimeout(r, 300)); await p.screenshot({ path: `/tmp/px/${n}.png` }); };
await p.evaluate(() => { const pl = window.__pl; pl.startRun(null); pl.atmos.phase = 0.25; pl.advance(0.5); });
// Abzweigung oben
await p.evaluate(() => { const pl = window.__pl; const s = pl.skier; s.reset(30, 95, 0.25, 10); pl.advance(1.0); });
await shot('fork');
// Waldabfahrt mitten drin
await p.evaluate(() => { const pl = window.__pl; const s = pl.skier; const z = 800; const x = 34 * Math.sin(z * 0.0062 + 0.4) + 17 * Math.sin(z * 0.0151 + 1.3) - 25 + 250 + 16*Math.sin(z*0.011+2); s.reset(x, z, 0, 15); pl.advance(1.5); });
await shot('wald');
// zur Talstation
const r = await p.evaluate(() => { const pl = window.__pl; const L = pl.lift; const s = pl.skier; s.reset(L.board.x, L.board.z - 14, 0, 6); pl.advance(3); const before = L.riding; pl.advance(0.3, (sk, k) => { k.clear(); k.add('KeyE'); }); pl.advance(0.5, (sk, k) => k.clear()); if (before) return { err: 'stieg ohne E ein' }; return { riding: L.riding, pos: [s.pos.x, s.pos.z], board: [L.board.x, L.board.z] }; });
console.log('board', JSON.stringify(r));
await shot('station');
await p.evaluate(() => window.__pl.advance(14));
await shot('ride');
// Talstation von vorne
await p.evaluate(() => { const pl = window.__pl; pl.lift.cancel(pl.skier); const L = pl.lift; pl.skier.reset(L.board.x - 6, L.board.z + 25, Math.PI, 0); pl.advance(0.6); });
await shot('station2');
await p.evaluate(() => { const pl = window.__pl; pl.skier.reset(pl.lift.board.x, pl.lift.board.z - 10, 0, 5); pl.advance(2); pl.advance(0.3, (sk, k) => { k.clear(); k.add('KeyE'); }); pl.advance(3, (sk, k) => k.clear()); });
await p.evaluate(() => { const pl = window.__pl; pl.advance(0.2, (sk, k) => { k.clear(); k.add('Space'); }); pl.advance(0.2, (sk, k) => k.clear()); });
await new Promise(r => setTimeout(r, 400));
const r2 = await p.evaluate(() => { const pl = window.__pl; pl.advance(0.5); return { riding: pl.lift.riding, pos: [pl.skier.pos.x, pl.skier.pos.z] }; });
console.log('after', JSON.stringify(r2));
await p.evaluate(() => window.__pl.advance(1));
await shot('top');
console.log(errs.join('\n') || 'no errors'); await b.close();
