// Bilder für "spannender": node scripts/excite-shots.mjs <tag>  -> /tmp/px/<tag>-*.png (DPR 2)
import puppeteer from 'puppeteer-core';
const tag = process.argv[2] || 'x';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`http://localhost:${process.env.PORT || 4173}/`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready && document.getElementById('loading').classList.contains('done'), { timeout: 180000 });
const shot = async (n) => { await new Promise((r) => setTimeout(r, 600)); await p.screenshot({ path: `/tmp/px/${tag}-${n}.png` }); };
await p.evaluate(() => { const pl = window.__pl; pl.atmos.phase = 0.2; pl.atmos.dayLength = 1e9; pl.startRun(null); document.getElementById('shell').style.display = 'none'; pl.advance(1); });
const views = { pipe: [1170, 1260, 8, 3], pipe2: [1300, 1330, 3, -1] };
for (const [n, [z0, z1, up, side]] of Object.entries(views)) {
  await p.evaluate(([z0, z1, up, side]) => { const pl = window.__pl; const P = pl.pistes.find((x) => x.id === 'park');
    pl.debugCam([P.x(z0) + side, pl.ground(P.x(z0), z0) + up, z0, P.x(z1), pl.ground(P.x(z1), z1), z1]); pl.advance(0.05); }, [z0, z1, up, side]);
  await shot(n);
}
const play = async (n, fn) => { await p.evaluate(fn); await shot(n); };
if (process.argv[3] !== 'pipe') {
await play('ringe', () => { const pl = window.__pl, s = pl.skier; pl.debugCam(null); const g = pl.disc?.R?.[0] ?? { x: pl.pistes[0].x(420), z: 420 };
  const z = g.z - 30, x = pl.pistes[0].x(z); s.pos.set(x, pl.ground(x, z), z); s.vel.set(0, 0, 14); s.heading = 0; pl.advance(1.6); });
await play('radar', () => { const pl = window.__pl, s = pl.skier, z = 735, x = pl.pistes[0].x(z) + 4; s.pos.set(x, pl.ground(x, z), z); s.vel.set(0, 0, 12); pl.advance(0.6); const P = pl.pistes[0], rz = 760, rx = P.x(rz); pl.debugCam([rx - 6, pl.ground(rx, rz) + 4, rz - 26, rx + 12, pl.ground(rx, rz) + 2, rz]); pl.advance(0.05); });
await play('blume', () => { const pl = window.__pl, f = pl.disc?.F?.[8] ?? { x: pl.pistes[3].x(260) + 58, z: 260 }; const y = pl.ground(f.x, f.z);
  pl.debugCam([f.x - 5, y + 3, f.z - 7, f.x, y + 1.3, f.z]); pl.advance(0.05); });
}
console.log(errs.join('\n') || 'ok'); await b.close();
