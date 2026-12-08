// Online-Test: zwei Browser, lokaler PeerJS-Server (node /tmp/peersrv.cjs auf 127.0.0.1:9000), vite preview :4173.
// Host eröffnet Lobby, Gast tritt per Link bei, beide sehen sich, Host startet ein Rennen, beide kommen ins Ziel.
import puppeteer from 'puppeteer-core';
const out = process.argv[2] || '/tmp/ol';
const SIG = 'sig=127.0.0.1:9000';
const args = ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=WebRtcHideLocalIpsWithMdns'];
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args });
const errs = [];
async function open(b, url, tag) {
  const p = await b.newPage(); await p.setViewport({ width: 1100, height: 650, deviceScaleFactor: 1 });
  p.on('pageerror', (e) => errs.push(`${tag}: ${e.message}`));
  p.on('console', (m) => (m.type() === 'error' || m.text().includes('PeerJS')) && errs.push(`${tag}: ${m.text()}`));
  await p.goto(url, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__pl?.ready, { timeout: 180000 });
  return p;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };

const bA = await launch(), bB = await launch();
try {
  const A = await open(bA, `http://localhost:4173/?${SIG}`, 'A');
  await A.click('#mOnline');
  await A.$eval('#olName', (e) => { e.value = 'Anna'; e.dispatchEvent(new Event('change')); });
  await A.click('#olHost');
  await A.waitForFunction(() => window.__pl.online.net.players.length === 1, { timeout: 20000 });
  const code = await A.evaluate(() => window.__pl.online.net.code);
  ok(/^[A-Z2-9]{5}$/.test(code), `Lobby-Code ${code}`);
  const link = await A.evaluate(() => window.__pl.online.link());
  ok(link.includes(`join=${code}`), `Link ${link}`);

  await (await bB.defaultBrowserContext()).overridePermissions('http://localhost:4173', []);
  const B = await open(bB, `http://localhost:4173/?join=${code}&${SIG}`, 'B');
  await B.evaluate(() => { const n = document.getElementById('olName'); n.value = 'Beat'; n.dispatchEvent(new Event('change')); });
  await A.waitForFunction(() => window.__pl.online.net.players.length === 2, { timeout: 30000 });
  await B.waitForFunction(() => window.__pl.online.net.players.length === 2, { timeout: 10000 });
  await sleep(800);
  ok(await A.evaluate(() => window.__pl.online.net.players.map((p) => p.name).join(',')) === 'Anna,Beat', 'Host sieht Anna,Beat');
  ok(await B.evaluate(() => window.__pl.online.remotes.size) === 1, 'Gast hat 1 fremden Fahrer');
  await A.screenshot({ path: `${out}/lobby-host.png` });
  await B.screenshot({ path: `${out}/lobby-gast.png` });

  // Ausrüstung des Gasts kommt beim Host an
  await B.evaluate(() => { const p = window.__pl.profile; p.owned.push('suit_neon'); p.equipped.suit = 'suit_neon'; });
  await B.evaluate(() => document.getElementById('olName').dispatchEvent(new Event('change')));
  await A.waitForFunction(() => window.__pl.online.net.players[1]?.eq.suit === 'suit_neon', { timeout: 5000 }).then(() => ok(true, 'Ausrüstung übertragen'), () => ok(false, 'Ausrüstung übertragen'));

  // Freies Fahren zusammen
  await A.evaluate(() => window.__pl.startRun(null));
  await B.evaluate(() => window.__pl.startRun(null));
  await sleep(4000);
  const posA = await A.evaluate(() => window.__pl.skier.pos.toArray());
  const seenOnB = await B.evaluate(() => { const r = [...window.__pl.online.remotes.values()][0]; return { vis: r.model.root.visible, p: r.model.root.position.toArray() }; });
  const d = Math.hypot(posA[0] - seenOnB.p[0], posA[2] - seenOnB.p[2]);
  ok(seenOnB.vis && d < 8, `Gast sieht Host am Berg (Abstand zur echten Position ${d.toFixed(2)} m)`);
  // Kamera beim Gast hinter den Host stellen fürs Bild
  await B.evaluate(() => { const r = [...window.__pl.online.remotes.values()][0].model.root.position; window.__pl.debugCam([r.x - 3, r.y + 2.2, r.z - 5, r.x, r.y + 1, r.z]); });
  await sleep(600);
  await B.screenshot({ path: `${out}/gast-sieht-host.png` });
  await B.evaluate(() => window.__pl.debugCam(null));
  // Bewegung flüssig? Zwei Proben in kurzer Folge
  const smooth = await B.evaluate(async () => {
    const r = [...window.__pl.online.remotes.values()][0].model.root.position; const out = [];
    for (let i = 0; i < 20; i++) { out.push(r.z); await new Promise((x) => requestAnimationFrame(x)); }
    let jumps = 0; for (let i = 1; i < out.length; i++) if (out[i] === out[i - 1]) jumps++;
    return { span: out[out.length - 1] - out[0], still: jumps };
  });
  console.log('     Interpolation über 20 Frames:', JSON.stringify(smooth));

  // Rennen
  await A.evaluate(() => window.__pl.toMenu());
  await A.click('#mOnline');
  await A.click('#olRace');
  await sleep(300);
  ok(await A.evaluate(() => window.__pl.state) === 'countdown', 'Host im Countdown');
  await B.waitForFunction(() => window.__pl.state === 'countdown', { timeout: 3000 }).then(() => ok(true, 'Gast automatisch im Countdown'), () => ok(false, 'Gast im Countdown'));
  await sleep(4500);
  console.log('     Zustand nach Countdown:', await A.evaluate(() => [window.__pl.state, window.__pl.paused, document.hidden]), await B.evaluate(() => [window.__pl.state, window.__pl.paused, document.hidden]));
  await A.waitForFunction(() => window.__pl.state === 'run', { timeout: 10000 });
  await B.waitForFunction(() => window.__pl.state === 'run', { timeout: 10000 });
  // abkürzen: beide kurz vors Ziel setzen, Gast etwas später
  const toFinish = (p) => p.evaluate(() => { const s = window.__pl.skier; const Z = window.__pl.finishZ; s.reset(window.__pl.pathX(Z - 20), Z - 20, 0, 20); });
  await toFinish(A); await sleep(1200); await toFinish(B);
  await A.waitForFunction(() => window.__pl.state === 'done', { timeout: 15000 });
  await B.waitForFunction(() => window.__pl.state === 'done', { timeout: 15000 });
  await A.waitForFunction(() => window.__pl.online.resultsFinal, { timeout: 8000 }).catch(() => {});
  await sleep(1500);
  const resA = await A.evaluate(() => window.__pl.online.results.map((r) => `${r.name}:${r.time?.toFixed(2)}`));
  const resB = await B.evaluate(() => window.__pl.online.results.map((r) => `${r.name}:${r.time?.toFixed(2)}`));
  ok(resA.length === 2 && resA[0].startsWith('Anna') && JSON.stringify(resA) === JSON.stringify(resB), `Ergebnis gleich bei beiden: ${resA.join(' | ')}`);
  ok(await B.$eval('#againBtn', (e) => e.hidden) && !(await A.$eval('#againBtn', (e) => e.hidden)), 'Nur Host kann neues Rennen starten');
  await A.screenshot({ path: `${out}/ergebnis-host.png` });
  await B.screenshot({ path: `${out}/ergebnis-gast.png` });

  // Host geht: Gast bekommt Bescheid
  await A.evaluate(() => window.__pl.online.net.leave());
  await B.waitForFunction(() => !window.__pl.online.net.online, { timeout: 8000 }).then(() => ok(true, 'Gast merkt, dass Host weg ist'), () => ok(false, 'Gast merkt Host weg'));
} finally {
  console.log(errs.filter((e) => !/stun|ERR_TUNNEL|Failed to load resource/i.test(e)).join('\n') || 'keine Fehler');
  await bA.close(); await bB.close();
}
