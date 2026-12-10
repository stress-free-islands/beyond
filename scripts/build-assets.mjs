// Builds the texture set in public/textures from the raw source downloads.
//
//   node scripts/build-assets.mjs <dir-with-raw-downloads>
//
// Sources (see CREDITS.md for licences):
//   Solar System Scope  https://www.solarsystemscope.com/textures/   (CC BY 4.0)
//   NASA CGI Moon Kit   https://svs.gsfc.nasa.gov/4720/              (public domain)
import sharp from 'sharp';
import { mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = process.argv[2];
if (!SRC || !existsSync(SRC)) {
  console.error('usage: node scripts/build-assets.mjs <source-dir>');
  process.exit(1);
}
const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'textures');
mkdirSync(OUT, { recursive: true });

const open = (f) => sharp(join(SRC, f), { limitInputPixels: false });
const jpg = (q) => ({ quality: q, mozjpeg: true, chromaSubsampling: '4:4:4' });

async function color(src, name, widths, q = 86) {
  for (const w of widths) {
    await open(src).resize(w, w / 2, { kernel: 'lanczos3' }).jpeg(jpg(q)).toFile(join(OUT, `${name}_${w / 1024}k.jpg`));
    console.log('  wrote', `${name}_${w / 1024}k.jpg`);
  }
}
async function grey(src, name, widths, q = 86) {
  for (const w of widths) {
    await open(src).resize(w, w / 2, { kernel: 'lanczos3' }).greyscale().jpeg({ quality: q, mozjpeg: true }).toFile(join(OUT, `${name}_${w / 1024}k.jpg`));
    console.log('  wrote', `${name}_${w / 1024}k.jpg`);
  }
}

// Tangent-space normal map from the 16-bit lunar elevation model.
async function moonNormals() {
  const { data, info } = await open('ldem_16_uint.tif').toColourspace('grey16').raw({ depth: 'ushort' }).toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height;
  const h = new Uint16Array(data.buffer, data.byteOffset, W * H);
  const out = Buffer.alloc(W * H * 3);
  const R = 1737400;                 // m
  const metresPerUnit = 0.5;         // LDEM uint: 0.5 m per DN
  const dLat = Math.PI / H;          // radians per pixel
  const EXAG = 3.0;                  // relief exaggeration baked in
  for (let y = 0; y < H; y++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI;
    const cosLat = Math.max(Math.cos(lat), 0.02);
    const yu = Math.max(y - 1, 0), yd = Math.min(y + 1, H - 1);
    // widen the east-west kernel toward the poles so the footprint stays roughly isotropic
    const k = Math.min(Math.max(Math.round(1 / cosLat), 1), 64);
    for (let x = 0; x < W; x++) {
      const xl = (x - k + W) % W, xr = (x + k) % W;
      const dE = ((h[y * W + xr] - h[y * W + xl]) * metresPerUnit) / (2 * k * dLat * R * cosLat);
      const dN = ((h[yu * W + x] - h[yd * W + x]) * metresPerUnit) / ((yd - yu) * dLat * R);
      let nx = -dE * EXAG, ny = -dN * EXAG, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const o = (y * W + x) * 3;
      out[o] = Math.round((nx * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((nz * 0.5 + 0.5) * 255);
    }
  }
  for (const w of [4096, 2048]) {
    await sharp(out, { raw: { width: W, height: H, channels: 3 } })
      .resize(w, w / 2, { kernel: 'lanczos3' })
      .jpeg(jpg(90))
      .toFile(join(OUT, `moon_normal_${w / 1024}k.jpg`));
    console.log('  wrote', `moon_normal_${w / 1024}k.jpg`);
  }
}

console.log('Earth');
await color('8k_earth_daymap.jpg', 'earth_day', [8192, 4096], 88);
await grey('8k_earth_clouds.jpg', 'earth_clouds', [8192, 4096], 84);
await grey('8k_earth_nightmap.jpg', 'earth_night', [8192, 4096], 86);
await grey('8k_earth_specular_map.tif', 'earth_spec', [4096, 2048], 86);
await color('8k_earth_normal_map.tif', 'earth_normal', [4096, 2048], 90);

console.log('Moon');
await grey('8k_moon.jpg', 'moon', [8192, 4096], 86);
await moonNormals();

console.log('Giants');
await color('8k_jupiter.jpg', 'jupiter', [4096, 2048], 90);
await color('8k_saturn.jpg', 'saturn', [4096, 2048], 90);
await color('2k_neptune.jpg', 'neptune', [2048], 92);
await open('8k_saturn_ring_alpha.png').resize(4096, 8, { kernel: 'lanczos3', fit: 'fill' }).png().toFile(join(OUT, 'saturn_ring.png'));
console.log('  wrote saturn_ring.png');

// small previews for eyeballing the sources
if (process.argv[3] === '--previews') {
  const P = join(SRC, 'preview');
  mkdirSync(P, { recursive: true });
  for (const f of ['8k_earth_nightmap.jpg', '8k_earth_normal_map.tif', '8k_earth_specular_map.tif', '8k_saturn.jpg', '8k_jupiter.jpg']) {
    await open(f).resize(1024).jpeg().toFile(join(P, f.replace(/\.\w+$/, '.jpg')));
  }
  await open('8k_saturn_ring_alpha.png').resize(1600, 120, { fit: 'fill' }).flatten({ background: '#203050' }).jpeg().toFile(join(P, 'ring.jpg'));
  await sharp(join(OUT, 'moon_normal_2k.jpg')).resize(1024).toFile(join(P, 'moon_normal.jpg'));
}
console.log('done');
