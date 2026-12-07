// UI- und Spieltest: Menü, Shop, Karriere, Fahrt, Stollen (Easter Egg), Handy-Ansicht.
import puppeteer from 'puppeteer-core';
const url = process.argv[2] || 'http://localhost:4173/';
const out = process.argv[3] || '/tmp/ui';
const only = process.argv[4] || '';
const browser = await puppeteer.launch({
  executablePath: '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const errs = [];
async function open(vp) {
  const page = await browser.newPage();
  await page.setViewport(vp);
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); else if (m.text().startsWith('#')) console.log(m.text()); });
  page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  const t0 = Date.now();
  await page.waitForFunction(() => window.__pl?.ready && document.getElementById('loading').classList.contains('done'), { timeout: 120000 });
  console.log('loaded in', Date.now() - t0, 'ms');
  await page.evaluate(() => { localStorage.clear(); window.__pl.advance(0.5); });
  return page;
}
const shot = (p, n) => p.screenshot({ path: `${out}/${n}.png` });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

if (!only || only === 'desk') {
  const page = await open({ width: 1280, height: 720 });
  await shot(page, 'menu');
  await page.evaluate(() => { window.__pl.profile.coins = 9000; window.__pl.openPanel('pShop'); });
  await wait(500); await page.evaluate(() => window.__pl.advance(0.1));
  await shot(page, 'shop');
  // Twin-Tip anwählen und kaufen
  await page.evaluate(() => { [...document.querySelectorAll('#rack .tag')][2].click(); });
  await wait(100); await page.evaluate(() => window.__pl.advance(0.1)); await shot(page, 'shop-sel');
  await page.click('#dBuy'); await wait(100);
  console.log('after buy', await page.evaluate(() => JSON.stringify({ c: window.__pl.profile.coins, eq: window.__pl.profile.equipped, spin: window.__pl.skier.tune.spinRate })));
  await page.evaluate(() => document.querySelector('#pShop [data-slot=goggles]').click());
  await wait(400); await page.evaluate(() => window.__pl.advance(0.1)); await shot(page, 'shop-goggles');
  await page.evaluate(() => window.__pl.openPanel('pCareer'));
  await wait(500); await page.evaluate(() => window.__pl.advance(0.1)); await shot(page, 'career');
  // Karriere-Event 1 starten
  await page.evaluate(() => window.__pl.startRun(0));
  await page.evaluate(() => window.__pl.advance(2));
  await shot(page, 'countdown');
  await page.evaluate(() => window.__pl.advance(3, (s, k) => { k.add('ArrowUp'); }));
  await shot(page, 'run');
  // kurz vor dem Ziel absetzen → Ergebnis
  await page.evaluate(() => {
    const pl = window.__pl; const s = pl.skier;
    const z = 1440; const px = 34 * Math.sin(z * 0.0062 + 0.4) + 17 * Math.sin(z * 0.0151 + 1.3) - 25;
    s.reset(px, z, 0.1, 25);
    pl.advance(3, (s, k) => k.add('ArrowUp'));
  });
  await wait(1400); await page.evaluate(() => window.__pl.advance(0.1));
  await shot(page, 'results');
  console.log('results', await page.evaluate(() => document.getElementById('results').innerText.replace(/\n/g, ' | ')));
  await page.close();
}

if (!only || only === 'tunnel') {
  const page = await open({ width: 1280, height: 720 });
  await page.evaluate(() => { window.__pl.profile.owned.push('gog_gold'); window.__pl.profile.equipped.goggles = 'gog_gold'; window.__pl.startRun(null); });
  // Fahrer vor den Eingang setzen, Blick in den Stollen
  const r = await page.evaluate(() => {
    const pl = window.__pl, s = pl.skier, t = pl.tunnel;
    // Eingang über das Loch-Uniform
    const h = t.holes()[0];
    s.reset(h.x + 10, h.z - 12, Math.atan2(-10, 12), 14);
    const log = [];
    pl.advance(0.6, (s, k) => { k.clear(); });
    return { ent: [h.x, h.z], pos: [s.pos.x, s.pos.z], active: t.active };
  });
  console.log('approach', JSON.stringify(r));
  await shot(page, 'tunnel-approach');
  const r2 = await page.evaluate(() => {
    const pl = window.__pl, s = pl.skier, t = pl.tunnel;
    const steps = [];
    for (let i = 0; i < 40 && !t.active; i++) {
      // auf den Eingang zielen
      const h = t.holes()[0];
      const want = Math.atan2(h.x - s.pos.x, h.z - s.pos.z);
      let d = want - s.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      pl.advance(0.1, (s, k) => { k.clear(); if (d > 0.05) k.add('ArrowRight'); else if (d < -0.05) k.add('ArrowLeft'); });
      steps.push([s.pos.x.toFixed(1), s.pos.z.toFixed(1)]);
    }
    return { active: t.active, last: steps.slice(-3) };
  });
  console.log('enter', JSON.stringify(r2));
  if (!r2.active) {
    // Zwangseinstieg zum Testen des Stollens
    await page.evaluate(() => { const pl = window.__pl, s = pl.skier, t = pl.tunnel; const h = t.holes()[0]; s.reset(h.x + 1.0, h.z - 1.2, Math.atan2(-10, 12), 14); s.onGround = true; console.log('# forced', t.tryEnter(s)); });
  }
  await page.evaluate(() => window.__pl.advance(1.5));
  await shot(page, 'tunnel-in');
  const coins0 = await page.evaluate(() => window.__pl.profile.coins);
  // bis zur Gabelung, dann rechts halten
  await page.evaluate(() => window.__pl.advance(5, (s, k) => { k.clear(); k.add('ArrowRight'); }));
  await shot(page, 'tunnel-fork');
  const res = await page.evaluate(() => {
    const pl = window.__pl, t = pl.tunnel; let took = 0;
    for (let i = 0; i < 120 && t.active; i++) { pl.advance(0.5, (s, k) => { k.clear(); }); took += 0.5; }
    return { active: t.active, branch: t.branch, took, egg: pl.profile.egg, coins: pl.profile.coins, pos: [pl.skier.pos.x.toFixed(1), pl.skier.pos.z.toFixed(1)] };
  });
  console.log('tunnel', coins0, JSON.stringify(res));
  await page.evaluate(() => window.__pl.advance(0.6));
  await shot(page, 'tunnel-exit');
  // Kamera zum Wasserfall drehen: ein Stück zurückschauen
  await page.evaluate(() => window.__pl.advance(1.2));
  await shot(page, 'tunnel-exit2');
  await page.close();
}

if (!only || only === 'mobile') {
  const page = await open({ width: 844, height: 390, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await shot(page, 'm-menu');
  await page.evaluate(() => window.__pl.openPanel('pShop'));
  await wait(500); await page.evaluate(() => window.__pl.advance(0.1));
  await shot(page, 'm-shop');
  await page.evaluate(() => window.__pl.startRun(null));
  await page.evaluate(() => window.__pl.advance(3, (s, k) => k.add('ArrowUp')));
  await shot(page, 'm-run');
  console.log('mobile touch class', await page.evaluate(() => document.getElementById('touch').className + ' body=' + document.body.className + ' q=' + document.getElementById('qualBtn').textContent));
  await page.close();
}
console.log('errors:', errs.length ? [...new Set(errs)].join('\n') : 'none');
await browser.close();
