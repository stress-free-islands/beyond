// Records the app's own music for the demo film: the real audio engine, played in real time and
// tapped just before the speakers.
//   node scripts/demo-music.mjs <out.webm> --seconds=95 --plan=earth@0,moon@27,saturn@48,infinity@80
// The plan is which soundscape should be sounding from which second (each one cross-fades in, over
// --fade seconds or its own: infinity@80/11).
import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const out = args.find((a) => !a.startsWith('--'));
const opt = (k, d) => (args.find((a) => a.startsWith(`--${k}=`)) ?? `--${k}=${d}`).split('=').slice(1).join('=');
if (!out) { console.error('usage: node scripts/demo-music.mjs <out.webm> [--seconds=95] [--plan=earth@0,...] [--fade=6] [--base=url]'); process.exit(1); }
const base = opt('base', 'http://127.0.0.1:4273/');
const seconds = Number(opt('seconds', '95'));
const fade = Number(opt('fade', '6'));
const plan = opt('plan', 'earth@0').split(',').map((p) => { const [id, when] = p.split('@'); const [at, slow] = when.split('/'); return { id, at: Number(at), fade: Number(slow ?? fade) }; });

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new',
  userDataDir: process.env.CHROME_PROFILE,
  protocolTimeout: 600000,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--window-size=480,270'],
});
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log('[page error]', String(e).slice(0, 300)));
  await page.setViewport({ width: 480, height: 270, deviceScaleFactor: 1 });
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__stores?.useApp.getState().ready, { timeout: 120000 });
  const b64 = await page.evaluate(async ({ seconds, plan, fade }) => {
    const xp = window.__xp, audio = xp.audio;
    audio.setVolume(1);
    audio.want = plan[0].id;
    xp.begin(); // starts the music, as pressing Begin does
    audio.setVolume(1);
    const ctx = audio.shared.ctx;
    const tap = ctx.createMediaStreamDestination();
    audio.master.connect(tap);
    const rec = new MediaRecorder(tap.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 256000 });
    const parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const t0 = ctx.currentTime;
    rec.start(1000);
    audio.setScene(plan[0].id, 3);
    for (const p of plan.slice(1)) setTimeout(() => audio.setScene(p.id, p.fade), p.at * 1000);
    await new Promise((r) => setTimeout(r, seconds * 1000));
    const took = ctx.currentTime - t0;
    await new Promise((r) => { rec.onstop = r; rec.stop(); });
    const buf = new Uint8Array(await new Blob(parts).arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return { data: btoa(s), took, rate: ctx.sampleRate };
  }, { seconds, plan, fade });
  writeFileSync(out, Buffer.from(b64.data, 'base64'));
  console.log('music', out, 'audio clock ran', b64.took.toFixed(2), 's of', seconds, 'at', b64.rate, 'Hz');
} finally {
  await browser.close();
}
