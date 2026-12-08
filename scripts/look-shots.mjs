// Vorher/Nachher für Figur und Gesamtoptik, DPR 2: node scripts/look-shots.mjs <tag>
// Bilder: lobby (Menü ohne UI), nah (Figur von vorne), seite (Figur von der Seite), grab (Mute in der Luft),
// fahrt (Spiel von hinten), tal (Überblick), park (Snowpark)
import puppeteer from 'puppeteer-core';
const tag = process.argv[2] || 'x';
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 720, deviceScaleFactor: 2 });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:4173/', { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => window.__pl?.ready && document.getElementById('loading').classList.contains('done'), { timeout: 180000 });
const shot = async (n) => { await new Promise((r) => setTimeout(r, 500)); await p.screenshot({ path: `/tmp/px/${tag}-${n}.png` }); };
await p.evaluate(() => { const pl = window.__pl; pl.atmos.phase = 0.2; pl.atmos.dayLength = 1e9; document.getElementById('shell').style.visibility = 'hidden'; pl.advance(0.3); });
await shot('lobby');
await p.evaluate(() => { const pl = window.__pl; document.getElementById('shell').style.visibility = ''; pl.startRun(null); document.getElementById('shell').style.display = 'none'; pl.advance(6);
  for (const id of ['hud', 'toasts', 'touch']) document.getElementById(id).style.visibility = 'hidden'; });
await shot('fahrt');
// Figur nah: Fahrer anhalten, Kamera davor
const cam = async (dx, dy, dz, n) => {
  await p.evaluate(([dx, dy, dz]) => { const pl = window.__pl, s = pl.skier; s.vel.set(0, 0, 0.01); pl.advance(0.6); s.vel.set(0, 0, 0.01);
    const h = s.heading, fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
    s.frozen = true; pl.debugCam([s.pos.x + fx * dz + rx * dx, s.pos.y + dy, s.pos.z + fz * dz + rz * dx, s.pos.x, s.pos.y + 0.95, s.pos.z]); }, [dx, dy, dz]);
  await shot(n);
};
await cam(0.6, 1.3, 2.6, 'nah');
await cam(2.8, 1.1, 0.4, 'seite');
await p.evaluate(() => { const pl = window.__pl; pl.debugCam(null); const s = pl.skier; s.frozen = false; s.vel.set(0, 8, 6); s.pos.y += 1; s.onGround = false; });
await p.keyboard.down('KeyJ'); await p.evaluate(() => { const pl = window.__pl; pl.advance(0.35); const s = pl.skier;
  const h = s.heading; pl.debugCam([s.pos.x + Math.cos(h) * 2.6 + Math.sin(h) * 1.2, s.pos.y + 1.2, s.pos.z - Math.sin(h) * 2.6 + Math.cos(h) * 1.2, s.pos.x, s.pos.y + 0.7, s.pos.z]); s.frozen = true; });
await shot('grab'); await p.keyboard.up('KeyJ'); await p.evaluate(() => { window.__pl.skier.frozen = false; });
await p.evaluate(() => { const pl = window.__pl; pl.debugCam([30, 40, -60, 0, -60, 300]); pl.advance(0.05); });
await shot('tal');
await p.evaluate(() => { const pl = window.__pl; const P = pl.pistes.find((x) => x.id === 'park'); pl.debugCam([P.x(255) + 14, pl.ground(P.x(255), 255) + 9, 255, P.x(330), pl.ground(P.x(330), 330), 330]); pl.advance(0.05); });
await shot('park');
console.log(errs.join('\n') || 'ok'); await b.close();
