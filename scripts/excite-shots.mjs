// Bilder für "spannender": node scripts/excite-shots.mjs <tag>  -> /tmp/px/<tag>-*.png (DPR 2)
import puppeteer from 'puppeteer-core';
const tag = process.argv[2] || 'x';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready && document.getElementById('loading').classList.contains('done'), { timeout: 180000 });
const shot = async (n) => { await new Promise((r) => setTimeout(r, 600)); await p.screenshot({ path: `/tmp/px/${tag}-${n}.png` }); };
await p.evaluate(() => { const pl = window.__pl; pl.atmos.phase = 0.2; pl.atmos.dayLength = 1e9; pl.startRun(null); document.getElementById('shell').style.display = 'none'; pl.advance(1); });
const views = { pipe: [1170, 1260, 8, 3], pipe2: [1300, 1330, 3, -1] };
for (const [n, [z0, z1, up, side]] of Object.entries(views)) {
  await p.evaluate(([z0, z1, up, side]) => { const pl = window.__pl; const P = pl.pistes.find((x) => x.id === 'park');
    pl.debugCam([P.x(z0) + side, pl.ground(P.x(z0), z0) + up, z0, P.x(z1), pl.ground(P.x(z1), z1), z1]); pl.advance(0.05); }, [z0, z1, up, side]);
  await shot(n);
}
console.log(errs.join('\n') || 'ok'); await b.close();
