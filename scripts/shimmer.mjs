// Finds shimmer: detail that flickers from frame to frame while the camera glides, which reads as
// noise crawling over distant ground.
//   node scripts/shimmer.mjs <out-dir> [--tier=low] [--scenes=moon,mars] [--size=1600x900]
// For each scene the camera drifts slowly for a few frames with the film grain off. Smooth motion
// changes a pixel evenly from one frame to the next, so what is left after taking the second
// difference in time (f0 - 2 f1 + f2) is flicker. Prints the mean flicker for the whole frame and
// for eight horizontal bands (top to bottom), and writes <scene>.jpg: the frame above, the flicker
// map (x12) below. Needs the dev server (npm run dev -- --port 5273) and CHROME set to a browser.
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';

const args = process.argv.slice(2);
const out = args.find((a) => !a.startsWith('--'));
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=')[1];
if (!out) { console.error('usage: node scripts/shimmer.mjs <out-dir> [--tier=low] [--scenes=a,b] [--size=WxH]'); process.exit(1); }
const SCENES = {
  moon: 'env=moon',
  mars: 'env=mars',
  enceladus: 'env=enceladus',
  'earth-orbit': 'env=earth&dist=1.15&lon=100&lat=15&heading=88&tilt=0.95&fov=56&orbit=0.4',
  'earth-whole': 'env=earth&dist=3.5&lon=28&lat=14&orbit=1',
  jupiter: 'env=jupiter&dist=1.75&lon=31&lat=-19&fov=44&orbit=1',
  saturn: 'env=saturn&dist=3.1&lon=64&lat=1.6&fov=48&orbit=1',
};
const tier = opt('tier', 'low');
const scenes = opt('scenes', Object.keys(SCENES).join(',')).split(',');
const [W, H] = opt('size', '1600x900').split('x').map(Number);
const FRAMES = 7;

const browser = await puppeteer.launch({ executablePath: process.env.CHROME, headless: 'new', userDataDir: process.env.CHROME_PROFILE, protocolTimeout: 120000, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') console.log('[error]', m.text().slice(0, 300)); });
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  for (const s of scenes) {
    await page.goto(`http://127.0.0.1:5273/?lab&q=${tier}&${SCENES[s]}`, { waitUntil: 'load' });
    await page.waitForFunction('window.__ready === true', { timeout: 60000 });
    await new Promise((r) => setTimeout(r, 800));
    await page.evaluate((glide) => {
      const e = window.__engine;
      e.stop();
      e.post.final.uniforms.uGrain.value = 0;
      // on a surface, a slow glide forward at walking pace; in orbit the viewer circles by itself
      const inner = e.onFrame; let t = 0;
      if (glide) e.onFrame = (dt) => { inner && inner(dt); t += dt; e.camera.translateZ(-1.2 * t); e.camera.translateX(0.4 * t); };
    }, !SCENES[s].includes('orbit='));
    const frames = [];
    for (let i = 0; i < FRAMES; i++) {
      await page.evaluate(() => window.__engine.tick(1 / 60, 16.6));
      const png = await page.screenshot({ type: 'png' });
      frames.push(await sharp(png).greyscale().raw().toBuffer());
      if (i === 0) frames.first = png;
    }
    const n = W * H, map = new Float32Array(n);
    for (let i = 1; i < FRAMES - 1; i++) for (let p = 0; p < n; p++) map[p] += Math.abs(frames[i - 1][p] - 2 * frames[i][p] + frames[i + 1][p]) / (FRAMES - 2);
    let total = 0; const bands = new Array(8).fill(0);
    for (let p = 0; p < n; p++) { total += map[p]; bands[Math.min(7, Math.floor(p / W / (H / 8)))] += map[p]; }
    console.log(s.padEnd(12), 'flicker', (total / n).toFixed(3), ' bands', bands.map((b) => (b / (n / 8)).toFixed(2)).join(' '));
    const heat = Buffer.alloc(n); for (let p = 0; p < n; p++) heat[p] = Math.min(255, map[p] * 12);
    const hw = Math.round(W / 2), hh = Math.round(H / 2);
    await sharp({ create: { width: hw, height: hh * 2, channels: 3, background: '#000' } }).composite([
      { input: await sharp(frames.first).resize(hw, hh).toBuffer(), top: 0, left: 0 },
      { input: await sharp(heat, { raw: { width: W, height: H, channels: 1 } }).resize(hw, hh, { kernel: 'cubic' }).png().toBuffer(), top: hh, left: 0 },
    ]).jpeg({ quality: 88 }).toFile(`${out}/${s}.jpg`);
  }
} finally { await browser.close(); }
