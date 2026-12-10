// Dev helper: render one or more URLs in headless Chrome (real GPU) and save screenshots.
//   node scripts/shot.mjs <outDir> name1="?lab&env=earth..." name2="..."   [--size=1600x900] [--wait=ms]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const outDir = args.shift();
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const [W, H] = opt('size', '1600x900').split('x').map(Number);
const extraWait = Number(opt('wait', '300'));
const base = opt('base', 'http://127.0.0.1:5273/');
mkdirSync(outDir, { recursive: true });
const browser = await puppeteer.launch({
  // CHROME may point at a wrapper (e.g. one that forces the arm64 slice when node itself runs under Rosetta)
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  userDataDir: process.env.CHROME_PROFILE,
  protocolTimeout: 120000,
  timeout: 90000,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`],
});
try {
  for (const a of args.filter((x) => !x.startsWith('--'))) {
    const i = a.indexOf('=');
    const name = a.slice(0, i), query = a.slice(i + 1);
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: Number(opt('dpr', '1')) });
    const logs = [];
    page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
    page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
    await page.goto(base + query, { waitUntil: 'load' });
    try {
      await page.waitForFunction('window.__ready === true', { timeout: 45000 });
    } catch { logs.push('[timeout] page never became ready'); }
    await new Promise((r) => setTimeout(r, extraWait));
    const fps = await page.evaluate('window.__engine ? Math.round(window.__engine.fps) + "fps pr=" + window.__engine.pixelRatio.toFixed(2) + " tier=" + window.__engine.quality.tier : ""').catch(() => '');
    await page.screenshot({ path: join(outDir, name + '.png') });
    console.log(name, fps, logs.slice(0, 12).join('\n  '));
    await page.close();
  }
} finally {
  await browser.close();
}
