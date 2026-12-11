// Builds the handpan the app plays (public/audio/hang.mp3 and its index, src/audio/hang.ts) from
// the FreePats recordings of a real Hang tuned in D minor, which are in the public domain (CC0):
//   https://freepats.zenvoid.org/ChromaticPercussion/hang.html
//   node scripts/build-handpan.mjs <dir-with-the-flac-samples>
// Download "SFZ FLAC" there, unpack it and point this at its samples/ folder. Needs ffmpeg.
//
// The instrument has nine notes and five to seven recorded strikes of each. Three strikes per note
// are kept (a soft, a middle and a strong one), trimmed to their first three seconds or so, brought
// to a common level, and laid end to end in one small mono file with silence between them.
// The instrument had drifted sharp, unevenly, by the time it was recorded (its lowest note by a
// third of a semitone): each note is brought most of the way back, by a few cents only, so that it
// agrees with itself and with the app's synthesised voices, which play 5 cents sharp to meet it.
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
if (!SRC || !existsSync(SRC)) { console.error('usage: node scripts/build-handpan.mjs <dir-with-the-flac-samples>'); process.exit(1); }
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const R = 44100;
// note name in the file names -> MIDI number, and the correction in cents
const NOTES = { A3: [57, -24], D4: [62, -10], E4: [64, 0], F4: [65, 0], G4: [67, -10], A4: [69, -8], Bb4: [70, 0], C5: [72, -10], D5: [74, 0] };
const KEEP = 3, LONGEST = 3.3, GAP = 0.3, FADE = 0.18;
const TARGET = -15; // level of each note's middle strike over its first 0.3 s, dB
const db = (v) => 20 * Math.log10(v + 1e-12);

const ff = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', ...args], { maxBuffer: 1 << 28 });
const read = (file, cents) => {
  const tune = cents ? `,asetrate=${(R * 2 ** (cents / 1200)).toFixed(3)},aresample=${R}:resampler=soxr` : '';
  const b = ff(['-i', file, '-af', `pan=mono|c0=0.5*c0+0.5*c1,highpass=f=70${tune}`, '-ar', String(R), '-f', 'f32le', '-']);
  return new Float32Array(b.buffer, b.byteOffset, b.length >> 2).slice();
};
const rms = (x, a, n) => { let s = 0, c = 0; for (let i = a; i < Math.min(x.length, a + n); i++) { s += x[i] * x[i]; c++; } return Math.sqrt(s / Math.max(1, c)); };

const files = readdirSync(SRC).filter((f) => f.endsWith('.flac')).sort();
const parts = [], index = {};
let at = GAP;
for (const [name, [midi, cents]] of Object.entries(NOTES)) {
  let takes = files.filter((f) => f.startsWith(name + '_')).map((f) => {
    const x = read(join(SRC, f), cents);
    let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
    let on = 0; while (Math.abs(x[on]) < peak * 0.05) on++;
    on = Math.max(0, on - Math.round(0.003 * R));
    const n = Math.min(x.length - on, Math.round(LONGEST * R));
    return { f, x: x.slice(on, on + n), level: rms(x, on, R * 0.3) };
  });
  // a strike cut off early is only used when there are not enough whole ones
  const whole = takes.filter((t) => t.x.length > 2.3 * R);
  if (whole.length >= KEEP) takes = whole;
  takes.sort((a, b) => a.level - b.level);
  const pick = [takes[0], takes[takes.length >> 1], takes[takes.length - 1]];
  let gain = 10 ** ((TARGET + (midi === 57 ? 2 : 0) - db(pick[1].level)) / 20);
  let top = 0; for (const t of pick) for (const v of t.x) top = Math.max(top, Math.abs(v) * gain);
  if (top > 0.92) gain *= 0.92 / top;
  index[midi] = [];
  for (const t of pick) {
    const x = t.x, n = x.length, a = Math.round(0.002 * R), z = Math.round(FADE * R);
    for (let i = 0; i < n; i++) {
      const edge = Math.min(1, i / a) * (i > n - z ? 0.5 + 0.5 * Math.cos(Math.PI * (i - (n - z)) / z) : 1);
      x[i] *= gain * edge;
    }
    index[midi].push([+at.toFixed(4), +(n / R).toFixed(3)]);
    parts.push({ at, x });
    console.log(name.padEnd(4), t.f.padEnd(12), `${(n / R).toFixed(2)} s`, `level ${db(t.level * gain).toFixed(1)} dB`, `tuned ${cents} c`);
    at += n / R + GAP;
  }
}
const all = new Float32Array(Math.ceil(at * R));
for (const p of parts) all.set(p.x, Math.round(p.at * R));

mkdirSync(join(ROOT, 'public', 'audio'), { recursive: true });
const out = join(ROOT, 'public', 'audio', 'hang.mp3');
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'f32le', '-ar', String(R), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-q:a', '2', out], { input: Buffer.from(all.buffer) });
writeFileSync(join(ROOT, 'src', 'audio', 'hang.ts'), `// Written by scripts/build-handpan.mjs: where each recorded strike lies in public/audio/hang.mp3.
// A real Hang in D minor, recorded by the FreePats project and placed in the public domain (CC0).

export const HANG_FILE = 'audio/hang.mp3';
/** seconds of silence in the file before its first strike (a decoder may add a little of its own) */
export const HANG_LEAD = ${GAP};
/** MIDI note -> its strikes, soft to strong, each [start, length] in seconds */
export const HANG: Record<number, [number, number][]> = ${JSON.stringify(index).replace(/"(\d+)":/g, '\n  $1: ').replace(/\}$/, ',\n}').replace(/\],\[/g, '], [')};
`);
console.log(`wrote ${out}: ${at.toFixed(1)} s, and src/audio/hang.ts`);
