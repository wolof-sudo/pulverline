import puppeteer from 'puppeteer-core';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 960, height: 540, deviceScaleFactor: +(process.argv[2] || 1) });
p.on('pageerror', e => console.log('ERR', e.message));
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
await p.evaluate(() => { const pl = window.__pl; pl.startRun(null); pl.atmos.phase = 0.22; pl.advance(3); });
await p.screenshot({ path: '/tmp/px/npc0.png' });
const P = (f) => p.evaluate(f);
const shots = [
  // nächster NPC-Skifahrer von schräg hinten
  () => { const pl = window.__pl; const s = pl.npcs.skiers.filter(s => s.m.root.visible).sort((a, b) => a.z - b.z)[0].m.root.position; return [s.x - 6, s.y + 3.2, s.z - 9, s.x, s.y + 0.8, s.z]; },
  () => { const pl = window.__pl, b = pl.lift.board, d = pl.lift.boardDir; return [b.x - d.x * 16 + d.z * 8, b.y + 4, b.z - d.z * 16 - d.x * 8, b.x, b.y + 1, b.z]; },
  () => { const pl = window.__pl; const r = pl.npcs.riders.find(m => m.root.visible).root.position; return [r.x + 7, r.y + 1.5, r.z + 6, r.x, r.y, r.z]; },
  () => [-30, 9, -52, -48, 5, -59],
];
for (const [i, f] of shots.entries()) {
  const c = await P(f);
  await p.evaluate((c) => { const pl = window.__pl; pl.debugCam(c); pl.advance(0.05); }, c);
  await new Promise(r => setTimeout(r, 200));
  await p.screenshot({ path: `/tmp/px/npc${i + 1}.png` });
}
await b.close();
