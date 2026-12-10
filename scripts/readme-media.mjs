// Dev helper: regenerate the images and short clips used in README.md (needs the dev server and ffmpeg).
//   node scripts/readme-media.mjs [stills] [clips] [--only=name,name] [--out=docs/media] [--base=http://127.0.0.1:5273/]
import puppeteer from 'puppeteer-core';
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=').slice(1).join('=');
const words = args.filter((a) => !a.startsWith('--'));
const want = (w) => words.length === 0 || words.includes(w);
const only = opt('only', '').split(',').filter(Boolean);
const out = opt('out', 'docs/media');
const base = opt('base', 'http://127.0.0.1:5273/');
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** name → [deep link, settle ms, viewport, script to run first] */
const STILLS = {
  'home': ['?go=home', 2500],
  'journeys': ['?go=menu:journeys', 2500],
  'sunrise': ['?go=journey:beyond-earth@52:pause', 9000],
  'earthrise': ['?go=journey:beyond-earth@492:pause', 9000],
  // Earth is also the home view, so these two are reached by a long glide and not a cut
  'aurora': ['?go=wander:earth:4', 50000],
  'city-lights': ['?go=wander:earth:3', 50000],
  'moon': ['?go=still:moon:0', 9000],
  'mars': ['?go=still:mars:0', 9000],
  'jupiter': ['?go=still:jupiter:0', 9000],
  'saturn': ['?go=still:saturn:0', 9000],
  'among-the-rings': ['?go=still:saturn:4', 9000],
  'enceladus': ['?go=still:enceladus:0', 9000],
  'neptune': ['?go=still:neptune:0', 9000],
  'infinity': ['?go=still:infinity:0', 9000],
  'ui-sound': ['?go=wander:saturn:1&hud&panel=music', 9000],
  'ui-comfort': ['?go=still:moon:0&hud&panel=settings', 9000, null, 'window.__stores.useSettings.getState().set({ breathing: true })'],
  'phone': ['?go=wander:saturn:0&hud', 9000, [390, 844, 2]],
};

/** name → { link, seconds recorded, speed-up, encoder quality, first frame kept, frame also saved as a still, optional interaction } */
const CLIPS = {
  'leaving-earth': { link: '?go=journey:beyond-earth@90', seconds: 136, speed: 16, q: 84 },
  'eclipse': { link: '?go=journey:beyond-earth@326', seconds: 60, speed: 8, still: 38 },
  'earthrise': { link: '?go=journey:beyond-earth@430', seconds: 64, speed: 8, from: 30 },
  'wander': { link: '?go=wander:saturn:0', seconds: 22, speed: 2, act: wanderAct },
};

/** A slow hand on the mouse: orbit, drift closer, then glide to the next viewpoint. */
async function wanderAct(page) {
  const ease = (t) => t * t * (3 - 2 * t);
  const sweep = async (x0, y0, x1, y1, ms) => {
    const n = Math.round(ms / 16);
    for (let i = 0; i <= n; i++) {
      const k = ease(i / n);
      await page.mouse.move(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
      await sleep(16);
    }
  };
  await sleep(1500);
  await page.mouse.move(520, 380);
  await page.mouse.down();
  await sweep(520, 380, 860, 330, 3800);
  await page.mouse.up();
  await sleep(1800);
  for (let i = 0; i < 26; i++) { await page.mouse.wheel({ deltaY: -34 }); await sleep(70); }
  await sleep(3200);
  await page.keyboard.press('ArrowRight');
  await sleep(8500);
}

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  userDataDir: process.env.CHROME_PROFILE,
  protocolTimeout: 240000,
  timeout: 90000,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required'],
});

async function open(link, [w, h, dpr]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr });
  // every capture starts from default settings, with the first-visit hint already seen
  await page.evaluateOnNewDocument(() => localStorage.setItem('beyond.settings.v1', JSON.stringify({ state: { hintSeen: true }, version: 1 })));
  await page.goto(base + link, { waitUntil: 'load' });
  await page.waitForFunction('window.__ready === true', { timeout: 60000 });
  return page;
}

try {
  if (want('stills')) {
    for (const [name, [link, settle, view, setup]] of Object.entries(STILLS)) {
      if (only.length && !only.includes(name)) continue;
      const page = await open(link, view ?? [1600, 900, 1]);
      if (setup) await page.evaluate(setup);
      await sleep(settle);
      const png = await page.screenshot({ type: 'png' });
      await sharp(png).jpeg({ quality: 84, mozjpeg: true, chromaSubsampling: '4:4:4' }).toFile(join(out, `${name}.jpg`));
      console.log('still', name);
      await page.close();
    }
  }
  if (want('clips')) {
    // Frames are grabbed one by one and encoded straight to an animated WebP: going through a
    // screen-recorded video first leaves streaks in the dark sky.
    const keep = opt('frames', '');
    const tmp = keep || mkdtempSync(join(tmpdir(), 'beyond-media-'));
    const FPS = 16;
    for (const [name, c] of Object.entries(CLIPS)) {
      if (only.length && !only.includes(name)) continue;
      const page = await open(c.link, [1280, 720, 1]);
      // film grain is lovely live and ruinous to a video encoder: leave it out of the recording
      await page.evaluate('window.__engine.post.final.uniforms.uGrain.value = 0');
      await sleep(7000); // let the fade from black finish and the title card and controls clear
      const dir = join(tmp, name);
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      let acting = true;
      const done = (c.act ? c.act(page) : sleep(c.seconds * 1000)).then(() => { acting = false; });
      const every = (1000 * c.speed) / FPS;
      const t0 = Date.now();
      let n = 0;
      while (acting) {
        const wait = t0 + n * every - Date.now();
        if (wait > 0) await sleep(wait);
        await page.screenshot({ path: join(dir, `f${String(n).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 97, optimizeForSpeed: true });
        n++;
      }
      await done;
      const real = (Date.now() - t0) / 1000;
      await page.close();
      // Quality stays high on purpose: below about 90 the encoder treats the faint sky as unchanged
      // between frames and leaves stale blocks behind the moving stars.
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-start_number', String(c.from ?? 0), '-i', join(dir, 'f%04d.jpg'),
        '-vf', 'scale=640:-2:flags=lanczos',
        '-c:v', 'libwebp_anim', '-lossless', '0', '-q:v', String(c.q ?? 90), '-compression_level', '6', '-loop', '0', '-an',
        join(out, `${name}.webp`)]);
      if (c.still != null) {
        await sharp(join(dir, `f${String(c.still).padStart(4, '0')}.jpg`)).jpeg({ quality: 86, mozjpeg: true }).toFile(join(out, `${name}.jpg`));
      }
      console.log('clip', name, `${n} frames over ${real.toFixed(1)}s = ${(real / (n / FPS)).toFixed(1)}x speed`);
    }
    if (!keep) rmSync(tmp, { recursive: true, force: true });
  }
} finally {
  await browser.close();
}
