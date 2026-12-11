// Records the demo film: the real app, driven like a visitor would drive it, captured frame by frame.
//   node scripts/demo.mjs <out-dir> [--only=open,moon] [--dpr=2] [--base=http://127.0.0.1:4273/] [--fps=30]
// The page is laid out at 1280x720 and photographed at --dpr times that (2560x1440 by default), so
// the interface reads clearly in a video and the picture is supersampled when scaled to 1080p.
// Writes <out-dir>/<scene>/f00000.jpg ... and <out-dir>/scenes.json (frame counts and cue times).
// scripts/demo-music.mjs records the music and scripts/demo-build.mjs turns all of it, with a
// narration, into the finished video.
//
// Nothing is screen-recorded in real time. The page's clock is replaced before the app loads
// (performance.now, Date, timers, requestAnimationFrame, and CSS animations through the Web
// Animations API), and the recorder moves it forward one frame at a time, taking a screenshot
// after each step. So every frame is exact however long it takes to grab, and a scene can run at
// several times real speed without stuttering. Needs a production build being served
// (npm run serve) and CHROME pointing at a browser.
import puppeteer from 'puppeteer-core';
import { mkdirSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const out = args.find((a) => !a.startsWith('--'));
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=').slice(1).join('=');
if (!out) { console.error('usage: node scripts/demo.mjs <out-dir> [--only=a,b] [--dpr=2] [--base=url] [--fps=30]'); process.exit(1); }
const base = opt('base', 'http://127.0.0.1:4273/');
const FPS = Number(opt('fps', '30'));
const DPR = Number(opt('dpr', '2'));
const only = opt('only', '').split(',').filter(Boolean);
const LIFT = Number(opt('lift', '1.8')); // how far the Enceladus shot tilts up at its end (pixels of drag a frame at the peak)
const W = 1280, H = 720, FRAME = 1000 / FPS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ease = (t) => t * t * (3 - 2 * t);

// ---------------------------------------------------------------------------------- the page's clock
const CLOCK = () => {
  const RealDate = Date, realTimeout = window.setTimeout.bind(window);
  const epoch = RealDate.now();
  let now = 0, ids = 1;
  const timers = new Map(), rafs = new Map(), anims = new Map();
  performance.now = () => now;
  window.Date = class extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(epoch + now); }
    static now() { return epoch + now; }
  };
  window.setTimeout = (fn, ms = 0, ...a) => { const id = ids++; timers.set(id, { at: now + Math.max(0, +ms || 0), fn, a, every: 0 }); return id; };
  window.setInterval = (fn, ms = 0, ...a) => { const id = ids++; const every = Math.max(1, +ms || 0); timers.set(id, { at: now + every, fn, a, every }); return id; };
  window.clearTimeout = window.clearInterval = (id) => { timers.delete(id); };
  window.requestAnimationFrame = (fn) => { const id = ids++; rafs.set(id, fn); return id; };
  window.cancelAnimationFrame = (id) => { rafs.delete(id); };
  const run = (fn, ...a) => { try { if (typeof fn === 'function') fn(...a); } catch (e) { console.error(e); } };
  // CSS transitions and animations: hold each one and set its time by hand
  const sweep = () => {
    const live = new Set(document.getAnimations());
    for (const a of anims.keys()) if (!live.has(a)) anims.delete(a);
    for (const a of live) {
      let s = anims.get(a);
      if (!s) { s = { start: now, done: false }; anims.set(a, s); try { a.pause(); a.currentTime = 0; } catch {} continue; }
      if (s.done) continue;
      const t = now - s.start;
      const end = a.effect ? a.effect.getComputedTiming().endTime : Infinity;
      try {
        if (t >= end) { s.done = true; a.finish(); } else a.currentTime = t;
      } catch {}
    }
  };
  window.__clock = {
    get now() { return now; },
    /** move time forward by `ms`, in `parts` equal steps, each one a rendered frame of the app */
    advance(ms, parts = 1) {
      for (let i = 0; i < parts; i++) {
        const target = now + ms / parts;
        for (;;) {
          let next = null, nid = 0;
          for (const [id, t] of timers) if (t.at <= target && (!next || t.at < next.at)) { next = t; nid = id; }
          if (!next) break;
          now = Math.max(now, next.at);
          if (next.every) next.at += next.every; else timers.delete(nid);
          run(next.fn, ...next.a);
        }
        now = target;
        const cbs = [...rafs.values()];
        rafs.clear();
        for (const cb of cbs) run(cb, now);
      }
      sweep();
    },
    /** after the app has had a real moment to react (React commits, images decode): catch new animations */
    settle() { return new Promise((r) => realTimeout(() => { sweep(); r(); }, 0)); },
  };
  // a pointer the viewer can see: screenshots do not include the real one
  document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = `
      .demo-cursor { position: fixed; left: 0; top: 0; z-index: 99999; pointer-events: none; opacity: 0; transition: opacity .45s ease; will-change: transform; }
      .demo-cursor.on { opacity: 1; }
      .demo-cursor svg { display: block; filter: drop-shadow(0 2px 6px rgba(0,0,0,.6)); transition: transform .12s ease; transform-origin: 4px 3px; }
      .demo-cursor.down svg { transform: scale(.86); }
      .demo-ring { position: fixed; z-index: 99998; pointer-events: none; width: 54px; height: 54px; margin: -27px 0 0 -27px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,.85); animation: demo-ring .6s ease-out forwards; }
      @keyframes demo-ring { from { transform: scale(.25); opacity: .9; } to { transform: scale(1); opacity: 0; } }
      .demo-end { position: fixed; inset: 0; z-index: 99990; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 22px; pointer-events: none; opacity: 0; background: radial-gradient(ellipse at center, rgba(2,3,8,.62), rgba(2,3,8,.2) 70%); }
      .demo-end .wordmark { margin: 0; font-size: 132px; }
      .demo-end .demo-line { font-family: Jost, sans-serif; font-weight: 300; letter-spacing: .34em; text-transform: uppercase; font-size: 17px; color: rgba(255,255,255,.78); }
      .demo-end .demo-url { font-family: Jost, sans-serif; font-weight: 300; letter-spacing: .08em; font-size: 25px; color: rgba(255,255,255,.95); margin-top: 26px; }
    `;
    document.head.appendChild(style);
    const c = document.createElement('div');
    c.className = 'demo-cursor';
    c.innerHTML = '<svg width="30" height="34" viewBox="0 0 30 34"><path d="M4 3 L4 26 L10.2 20.4 L14.6 30.4 L18.6 28.6 L14.3 18.8 L22.6 18.8 Z" fill="#fff" stroke="rgba(0,0,0,.75)" stroke-width="1.4" stroke-linejoin="round"/></svg>';
    document.body.appendChild(c);
    let x = 0, y = 0;
    window.addEventListener('mousemove', (e) => { x = e.clientX; y = e.clientY; c.style.transform = `translate(${x - 4}px, ${y - 3}px)`; }, true);
    window.addEventListener('mousedown', () => {
      c.classList.add('down');
      const r = document.createElement('div');
      r.className = 'demo-ring';
      r.style.left = x + 'px'; r.style.top = y + 'px';
      document.body.appendChild(r);
      r.addEventListener('animationend', () => r.remove());
    }, true);
    window.addEventListener('mouseup', () => c.classList.remove('down'), true);
    window.__cursor = (on) => c.classList.toggle('on', on);
  });
};

// ---------------------------------------------------------------------------------- recorder
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  userDataDir: process.env.CHROME_PROFILE,
  protocolTimeout: 600000,
  timeout: 90000,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--mute-audio', `--window-size=${W},${H}`],
});
const page = await browser.newPage();
await page.setBypassServiceWorker(true); // always film the build being served, never one the browser profile cached earlier
page.on('console', (m) => { if (m.type() === 'error') console.log('[page error]', m.text().slice(0, 300)); });
page.on('pageerror', (e) => console.log('[page error]', String(e).slice(0, 300)));
await page.setViewport({ width: W, height: H, deviceScaleFactor: DPR });
await page.evaluateOnNewDocument(CLOCK);
// default settings, the first-visit hint already seen, and 30 frames a second: the recording moves
// time in 1/30 s steps, and at that ceiling the adaptive resolution leaves the picture at full size
await page.evaluateOnNewDocument(() => localStorage.setItem('beyond.settings.v1', JSON.stringify({ state: { hintSeen: true, fps: 30 }, version: 1 })));

const manifestPath = join(out, 'scenes.json');
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
let rec = null; // { name, dir, n, cues }
const mouse = { x: W * 0.5, y: H * 0.62 };

/** one frame of film: the page moves `speed` frames forward, then is photographed (if a scene is open) */
async function frame(speed = 1) {
  await page.evaluate((ms, parts) => window.__clock.advance(ms, parts), FRAME * speed, speed);
  await page.evaluate(() => window.__clock.settle());
  if (rec) {
    await page.screenshot({ path: join(rec.dir, `f${String(rec.n).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 96, optimizeForSpeed: true });
    rec.n++;
  }
}
/** run for a while; `each(k, i)` gets progress 0..1 before every frame */
async function run(seconds, { speed = 1, each } = {}) {
  const n = Math.round(seconds * FPS);
  for (let i = 0; i < n; i++) {
    if (each) await each(n > 1 ? i / (n - 1) : 1, i);
    await frame(speed);
  }
}
/** keep time moving (unfilmed) until something that depends on real loading has happened */
async function until(test, label, max = 90000) {
  const t0 = Date.now();
  const was = rec; rec = null;
  while (!(await page.evaluate(test))) {
    if (Date.now() - t0 > max) throw new Error('timed out waiting for ' + label);
    await frame(1);
    await sleep(12);
  }
  rec = was;
}
async function skip(seconds, speed = 1) { const was = rec; rec = null; await run(seconds, { speed }); rec = was; }
function open(name) {
  const dir = join(out, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  rec = { name, dir, n: 0, cues: {} };
}
function cue(label) { rec.cues[label] = +(rec.n / FPS).toFixed(3); }
function close() {
  manifest[rec.name] = { frames: rec.n, seconds: +(rec.n / FPS).toFixed(3), cues: rec.cues };
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 1));
  console.log('scene', rec.name, rec.n, 'frames', JSON.stringify(rec.cues));
  rec = null;
}
const cursor = (on) => page.evaluate((v) => window.__cursor(v), on);
async function glide(x, y, seconds) {
  const x0 = mouse.x, y0 = mouse.y;
  await run(seconds, { each: async (k) => { const e = ease(k); mouse.x = x0 + (x - x0) * e; mouse.y = y0 + (y - y0) * e; await page.mouse.move(mouse.x, mouse.y); } });
}
async function click() { await page.mouse.down(); await run(0.12); await page.mouse.up(); }
async function centre(find, arg) {
  const p = await page.evaluate(find, arg);
  if (!p) throw new Error('nothing on the page for ' + (arg ?? find));
  return p;
}
const byText = (sel, text) => centre(({ sel, text }) => {
  const el = [...document.querySelectorAll(sel)].find((e) => e.textContent.trim().toLowerCase().includes(text.toLowerCase()));
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
}, { sel, text });
/** jump the journey to a moment (in seconds) and wait, unfilmed, until the new place is on screen and the interface has stepped back */
async function cutTo(t, lead = 7) {
  await page.evaluate((at) => {
    const xp = window.__xp, d = window.__stores.useApp.getState().duration;
    window.__busy = true;
    void xp.seek(at / (d - 2)).then(() => { window.__busy = false; });
  }, t - lead);
  await until(() => !window.__busy, 'seek');
  await skip(lead);
}
const want = (name) => !only.length || only.includes(name);

// ---------------------------------------------------------------------------------- the film
// chapter starts inside "The Long Way Out"
const AT = { earth: 0, moon: 150, mars: 290, jupiter: 435, saturn: 585, enceladus: 755, neptune: 895, infinity: 1030 };

try {
  await page.goto(base, { waitUntil: 'load' });
  // hold time almost still while the first world loads, so the opening is filmed from its first moment
  for (let t0 = Date.now(); !(await page.evaluate(() => window.__stores?.useApp.getState().ready)); ) {
    if (Date.now() - t0 > 90000) throw new Error('the app never became ready');
    await page.evaluate(() => window.__clock.advance(1));
    await sleep(40);
  }
  await page.evaluate(() => { window.__engine.post.final.uniforms.uGrain.value = 0; }); // grain ruins a video encoder
  await page.mouse.move(mouse.x, mouse.y);

  // ---- 1. arriving: the title, Begin, the menu, choosing the journey, and its first minute
  if (want('open')) {
    open('open');
    await run(2.9);
    await cursor(true);
    const begin = await byText('button.begin', 'Begin');
    await glide(begin.x, begin.y, 1.3);
    await run(0.35);
    cue('begin');
    await click();
    await run(1.9);
    const mode = await byText('button.mode', 'Cosmic Journey');
    await glide(mode.x - mode.w * 0.2, mode.y, 1.1);
    await run(0.4);
    cue('menu');
    await click();
    await run(1.5);
    let j = await byText('button.journey', 'The Long Way Out');
    const list = await centre(() => {
      const r = document.querySelector('button.journey').closest('.scroll').getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, bottom: r.bottom };
    });
    if (j.y + j.h / 2 > list.bottom - 50) {
      // the list is longer than the window: read down it with the wheel
      await glide(j.x - j.w * 0.2, list.y + 40, 0.9);
      await run(0.25);
      const need = j.y + j.h / 2 - (list.bottom - 50);
      let done = 0;
      await run(1.2, { each: async (k) => { const to = need * ease(k); await page.mouse.wheel({ deltaY: to - done }); done = to; } });
      await run(0.3);
      j = await byText('button.journey', 'The Long Way Out');
    }
    await glide(j.x - j.w * 0.2, j.y, 0.9);
    await run(0.5);
    cue('choose');
    await click();
    await cursor(false);
    await run(1.8); // the picture closes to black; the next world then loads off camera
    await until(() => window.__stores.useApp.getState().mode === 'journey' && !window.__xp.waiting, 'journey start');
    cue('journey');
    await run(11.5);
    close();
  } else {
    // straight into the journey for the later scenes
    await page.evaluate(() => { window.__xp.begin(); window.__busy = true; void window.__xp.startJourney('grand-tour', 30).then(() => { window.__busy = false; }); });
    await until(() => !window.__busy, 'journey start');
    await skip(2);
  }

  // ---- 2. it plays like a film: four cuts, time gently compressed
  const cuts = [
    ['moon', AT.moon + 74, 8.6, 3],
    ['mars', AT.mars + 78, 6.2, 3],
    ['jupiter', AT.jupiter + 92, 6.2, 3],
  ];
  for (const [name, t, seconds, speed] of cuts) {
    if (!want(name)) continue;
    await cutTo(t);
    open(name);
    await run(seconds, { speed });
    close();
  }

  // ---- 3. Saturn, and then: it is not a film. Reach in, look around, stay, wander.
  if (want('saturn')) {
    await cutTo(AT.saturn + 124);
    open('saturn');
    await run(6.4, { speed: 3 });
    cue('reach');
    // the pace settles to real time as a hand comes to the mouse
    mouse.x = W * 0.62; mouse.y = H * 0.66;
    await page.mouse.move(mouse.x, mouse.y);
    await cursor(true);
    await glide(W * 0.55, H * 0.5, 1.4);
    // look around while the journey keeps playing
    await page.mouse.down();
    cue('look');
    await glide(W * 0.33, H * 0.42, 2.6);
    await glide(W * 0.5, H * 0.56, 2.2);
    await page.mouse.up();
    await run(0.5);
    // stay
    const stay = await byText('button.pill', 'Stay here');
    await glide(stay.x, stay.y, 1.4);
    await run(0.3);
    cue('stay');
    await click();
    await run(1.1);
    await until(() => window.__stores.useApp.getState().journeyId === null, 'stay');
    await run(2.4);
    const wander = await byText('[role=tab]', 'Wander');
    await glide(wander.x, wander.y, 0.8);
    cue('wander');
    await click();
    await run(0.5);
    // now the planet itself turns under the hand
    // (round to the sunlit side and up over the rings)
    await glide(W * 0.6, H * 0.45, 1.0);
    await page.mouse.down();
    await glide(W * 0.385, H * 0.56, 3.6);
    await page.mouse.up();
    await run(0.4);
    await run(2.4, { each: async (k, i) => { if (i % 5 === 0) await page.mouse.wheel({ deltaY: -30 }); } });
    await cursor(false);
    await run(2.2);
    close();
  }

  // ---- 4. a surface: drift over the ice, then be still and breathe
  if (want('enceladus')) {
    await page.evaluate(() => { window.__busy = true; void window.__xp.enterEnv('enceladus', 'wander', 0).then(() => { window.__busy = false; }); });
    await until(() => !window.__busy, 'enceladus');
    await skip(6);
    open('enceladus');
    await run(1.0);
    await page.keyboard.down('w');
    await run(4.2, { each: async (k) => { await page.evaluate((dx) => window.__xp.drag(dx, 0, false), -1.6 * Math.sin(k * Math.PI)); } });
    await page.keyboard.up('w');
    await run(0.8);
    cue('breathe');
    await page.keyboard.press('b');
    await run(4.2);
    // lift the eyes from the ice to the sky, so the last scene can open out of the dark
    cue('rise');
    await run(5.2, { each: async (k) => { await page.evaluate((dy) => window.__xp.drag(0, dy, false), LIFT * Math.sin(k * Math.PI)); } });
    await run(1.6);
    close();
  }

  // ---- 5. the long way out, and the address
  if (want('end')) {
    await page.evaluate(() => { const s = window.__stores.useSettings.getState(); if (s.breathing) s.set({ breathing: false }); });
    await page.evaluate(() => { window.__busy = true; void window.__xp.startJourney('grand-tour', 1030 + 52).then(() => { window.__busy = false; }); });
    await until(() => !window.__busy, 'finale');
    await skip(6);
    open('end');
    await run(6.5, { speed: 3 });
    cue('card');
    await page.evaluate(() => {
      const d = document.createElement('div');
      d.className = 'demo-end';
      d.innerHTML = '<p class="demo-line">A space meditation</p><h1 class="wordmark">Beyond</h1><p class="demo-url">stress-free-islands.github.io/beyond</p><p class="demo-line">Free &middot; runs in your browser</p>';
      document.body.appendChild(d);
      window.__end = d;
    });
    await run(2.2, { speed: 3, each: async (k) => { await page.evaluate((o) => { window.__end.style.opacity = o; }, ease(k)); } });
    await run(5.3, { speed: 3 });
    close();
  }
} finally {
  await browser.close();
}
