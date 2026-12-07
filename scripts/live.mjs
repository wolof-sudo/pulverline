// Prüft die veröffentlichte Seite in Headless-Chrome und meldet Fehler als GitHub-Annotationen.
import puppeteer from 'puppeteer-core';
const url = process.argv[2];
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new',
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`console ${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => problems.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => problems.push(`request failed: ${r.url()} ${r.failure()?.errorText}`));
page.on('response', (r) => { if (r.status() >= 400) problems.push(`HTTP ${r.status()}: ${r.url()}`); });
await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
let ok = true;
try {
  await page.waitForFunction(() => document.getElementById('loading')?.classList.contains('done'), { timeout: 90000 });
} catch { ok = false; }
const txt = await page.evaluate(() => document.getElementById('loadtxt')?.textContent);
for (const p of problems) console.log(`::warning::${p.replace(/\n/g, ' ')}`);
console.log(ok ? `::notice::Live-Seite startet (${url})` : `::error::Live-Seite hängt im Ladebildschirm: "${txt}"`);
await browser.close();
process.exit(ok ? 0 : 1);
