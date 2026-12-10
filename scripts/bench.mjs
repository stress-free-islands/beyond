// Dev helper: GPU cost per frame of each scene at each detail level, free of the display's frame cap.
//   node scripts/bench.mjs [--size=1920x1080] [--tiers=low,medium,high] [--scenes=earth-orbit,saturn]
// Frames are issued back to back and the clock stops when the GPU has finished them all, so the
// figure is throughput (ms per frame), comparable between scenes, levels and code changes.
import puppeteer from 'puppeteer-core';

const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=').slice(1).join('=');
const [W, H] = opt('size', '1920x1080').split('x').map(Number);
const base = opt('base', 'http://127.0.0.1:5273/');
const SCENES = {
  'earth-orbit': 'env=earth&dist=1.15&lon=100&lat=15&heading=88&tilt=0.95&fov=56',
  'earth-whole': 'env=earth&dist=3.5&lon=28&lat=14',
  'moon': 'env=moon',
  'mars': 'env=mars',
  'jupiter': 'env=jupiter&dist=1.75&lon=31&lat=-19&fov=44',
  'saturn': 'env=saturn&dist=3.1&lon=64&lat=1.6&fov=48',
  'enceladus': 'env=enceladus',
  'neptune': 'env=neptune&dist=4&lon=55&lat=10',
  'infinity': 'env=infinity',
};
const tiers = opt('tiers', 'low,medium,high').split(',');
const scenes = opt('scenes', Object.keys(SCENES).join(',')).split(',');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', userDataDir: process.env.CHROME_PROFILE, protocolTimeout: 240000,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--window-size=${W},${H}`],
});
const measure = (frames) => {
  const e = window.__engine, gl = e.renderer.getContext(), px = new Uint8Array(4);
  const run = (n) => { for (let i = 0; i < n; i++) e.tick(1 / 60, 16.6); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const time = (n) => { const t = performance.now(); run(n); return (performance.now() - t) / n; };
  run(30);
  const out = { full: Math.min(time(frames), time(frames)), w: gl.drawingBufferWidth, h: gl.drawingBufferHeight, pr: e.pixelRatio };
  if (e.post.bloom) { e.post.bloom.enabled = false; run(10); out.noBloom = Math.min(time(frames), time(frames)); e.post.bloom.enabled = true; }
  return out;
};
try {
  console.log(`${W}x${H}   ms per frame (lower is better)`);
  for (const s of scenes) {
    const row = [];
    for (const tier of tiers) {
      const page = await browser.newPage();
      await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
      await page.goto(`${base}?lab&q=${tier}&${SCENES[s]}`, { waitUntil: 'load' });
      await page.waitForFunction('window.__ready === true', { timeout: 60000 });
      await new Promise((r) => setTimeout(r, 1500));
      const m = await page.evaluate(measure, 150);
      row.push(`${tier} ${m.full.toFixed(2)}${m.noBloom != null ? ` (bloom ${(m.full - m.noBloom).toFixed(2)})` : ''} @${m.w}x${m.h}`);
      await page.close();
    }
    console.log(s.padEnd(12), row.join('   |   '));
  }
} finally { await browser.close(); }
