// Dev helper: click through the real interface in headless Chrome and report anything that breaks.
//   node scripts/smoke.mjs <outDir> [--size=1440x900] [--base=http://127.0.0.1:5273/]
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const outDir = args.shift();
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
const [W, H] = opt('size', '1440x900').split('x').map(Number);
const base = opt('base', 'http://127.0.0.1:5273/');
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  userDataDir: process.env.CHROME_PROFILE,
  protocolTimeout: 120000,
  timeout: 90000,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`],
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1, hasTouch: opt('touch', '0') === '1', isMobile: opt('touch', '0') === '1' });
const logs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));

let n = 0;
const shot = async (name) => {
  await page.screenshot({ path: join(outDir, `${String(++n).padStart(2, '0')}-${name}.png`) });
  console.log('shot', name);
};
const clickText = async (selector, text) => {
  const ok = await page.evaluate((selector, text) => {
    const el = [...document.querySelectorAll(selector)].find((e) => e.textContent.includes(text));
    if (!el) return false;
    el.click();
    return true;
  }, selector, text);
  if (!ok) logs.push(`[smoke] could not find ${selector} containing "${text}"`);
  return ok;
};
const state = () => page.evaluate(() => {
  const xp = window.__xp;
  const d = xp.director;
  return {
    mode: d.mode, env: xp.engine.current?.id, veil: +xp.engine.veil.toFixed(2), fps: Math.round(xp.engine.fps),
    audio: xp.audio.running, scene: xp.audio.current, lon: +d.orbit.lon.toFixed(1), dist: +d.orbit.dist.toFixed(2), x: +d.ground.x.toFixed(1), yaw: +d.ground.yaw.toFixed(1),
  };
});

try {
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  await shot('intro');
  await page.click('.begin');
  await sleep(1800);
  console.log('after begin', JSON.stringify(await state()));
  await shot('home');

  await clickText('.mode', 'Free Wander');
  await sleep(900);
  await clickText('.place', "Saturn's Serenity");
  await sleep(9000);
  await page.mouse.move(W / 2, H / 2);
  console.log('saturn wander', JSON.stringify(await state()));
  await shot('saturn-arrive');

  // drag to orbit, then scroll in
  const before = await state();
  await page.mouse.move(W * 0.5, H * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) { await page.mouse.move(W * 0.5 + i * 12, H * 0.5 - i * 3); await sleep(16); }
  await page.mouse.up();
  for (let i = 0; i < 6; i++) { await page.mouse.wheel({ deltaY: -120 }); await sleep(60); }
  await sleep(3500);
  const after = await state();
  console.log('drag+zoom', JSON.stringify(before), '->', JSON.stringify(after));
  if (Math.abs(after.lon - before.lon) < 5) logs.push('[smoke] drag did not orbit');
  if (after.dist >= before.dist) logs.push('[smoke] wheel did not zoom in');
  await page.mouse.move(W * 0.5 + 5, H * 0.5);
  await shot('saturn-dragged');

  await page.keyboard.press('ArrowRight');
  await sleep(1000);
  await page.keyboard.press('ArrowRight');
  await sleep(9000);
  await page.mouse.move(W * 0.5, H * 0.6);
  console.log('after views', JSON.stringify(await state()));
  await shot('saturn-view');

  await clickText('.segment button', 'Stillness');
  await sleep(400);
  await page.click('[aria-label="Next viewpoint"]');
  await sleep(4500);
  await page.mouse.move(W * 0.5, H * 0.55);
  console.log('stillness', JSON.stringify(await state()));
  await page.click('[aria-label="Save this place"]');
  await sleep(600);
  await shot('saturn-still-saved');

  await page.click('[aria-label="Sound"]');
  await sleep(500);
  await clickText('.track', 'Frozen Sanctuary');
  await sleep(800);
  await shot('music-panel');
  console.log('music', JSON.stringify(await state()));
  await clickText('.track', 'Follow the place');
  await page.click('[aria-label="Sleep timer"]');
  await sleep(400);
  await clickText('.choice button', '10 min');
  await sleep(400);
  await page.click('[aria-label="Comfort settings"]');
  await sleep(500);
  await page.click('[aria-label="Breathing guide"]');
  await sleep(6000);
  await page.mouse.move(W * 0.5, H * 0.5);
  await shot('settings-breath');
  await page.click('[aria-label="Breathing guide"]');
  await page.keyboard.press('Escape');

  await page.click('[aria-label="Back to the menu"]');
  await sleep(2500);
  await clickText('.mode', 'Stillness');
  await sleep(1200);
  await shot('home-places');
  await clickText('.place', 'Martian Sunset');
  await sleep(10000);
  await page.mouse.move(W * 0.4, H * 0.5);
  console.log('mars', JSON.stringify(await state()));
  await shot('mars-still');

  // walk on the surface
  await clickText('.segment button', 'Wander');
  const g0 = await state();
  await page.keyboard.down('w');
  await sleep(2500);
  await page.keyboard.up('w');
  await page.mouse.move(W * 0.5, H * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= 15; i++) { await page.mouse.move(W * 0.5 - i * 14, H * 0.5); await sleep(16); }
  await page.mouse.up();
  await sleep(3000);
  const g1 = await state();
  console.log('walk', JSON.stringify(g0), '->', JSON.stringify(g1));
  if (Math.abs(g1.x - g0.x) < 0.5) logs.push('[smoke] W did not move on the surface');
  if (Math.abs(g1.yaw - g0.yaw) < 3) logs.push('[smoke] drag did not turn on the surface');
  await shot('mars-walked');

  await page.keyboard.press('Escape');
  await sleep(2500);
  await clickText('.mode', 'Cosmic Journey');
  await sleep(900);
  await clickText('.journey', 'Lunar Silence');
  await sleep(13000);
  await page.mouse.move(W * 0.5, H * 0.7);
  console.log('journey', JSON.stringify(await state()), await page.evaluate(() => document.querySelector('.time')?.textContent));
  await shot('journey-start');
  await page.keyboard.press(' ');
  await sleep(500);
  const bar = await page.$('.bar');
  const bb = await bar.boundingBox();
  await page.mouse.click(bb.x + bb.width * 0.72, bb.y + bb.height / 2);
  await sleep(4500);
  await page.keyboard.press(' ');
  await sleep(2500);
  await page.mouse.move(W * 0.5, H * 0.72);
  console.log('after seek', JSON.stringify(await state()), await page.evaluate(() => document.querySelector('.time')?.textContent));
  await shot('journey-seek');
  await clickText('.pill', 'Stay here');
  await sleep(4500);
  await page.mouse.move(W * 0.5, H * 0.7);
  console.log('stay', JSON.stringify(await state()));
  await shot('journey-stay');
} catch (err) {
  logs.push(`[smoke] ${err.stack ?? err}`);
  await shot('failure').catch(() => {});
} finally {
  console.log(logs.length ? 'PROBLEMS:\n  ' + logs.join('\n  ') : 'no console errors or failed steps');
  await browser.close();
}
