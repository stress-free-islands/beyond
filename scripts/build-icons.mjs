// Draws the app icon (home-screen / install icon) and writes the three sizes the manifest and iOS ask for.
//   node scripts/build-icons.mjs
// The mark: the lit limb of a world against black, turned towards one bright point beyond it.
// Everything sits inside the middle 80% so a maskable (rounded or circular) crop never cuts it.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512">
<defs>
 <radialGradient id="bg" cx="50%" cy="42%" r="75%"><stop offset="0" stop-color="#0b1424"/><stop offset="1" stop-color="#000"/></radialGradient>
 <radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#9cc0ff" stop-opacity=".55"/><stop offset=".6" stop-color="#5f8fe8" stop-opacity=".12"/><stop offset="1" stop-color="#5f8fe8" stop-opacity="0"/></radialGradient>
 <linearGradient id="limb" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f4f8ff"/><stop offset=".55" stop-color="#8fb6ff"/><stop offset="1" stop-color="#2d4f9a" stop-opacity="0"/></linearGradient>
 <radialGradient id="star" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#bcd3ff" stop-opacity="0"/></radialGradient>
 <mask id="cres"><rect width="512" height="512" fill="#000"/><circle cx="244" cy="272" r="118" fill="#fff"/><circle cx="222" cy="294" r="118" fill="#000"/></mask>
</defs>
<rect width="512" height="512" fill="url(#bg)"/>
<circle cx="244" cy="272" r="170" fill="url(#glow)"/>
<circle cx="244" cy="272" r="118" fill="#03060c"/>
<circle cx="244" cy="272" r="118" fill="url(#limb)" mask="url(#cres)"/>
<circle cx="244" cy="272" r="118" fill="none" stroke="#9cc0ff" stroke-opacity=".28" stroke-width="2"/>
<circle cx="382" cy="134" r="30" fill="url(#star)"/>
<circle cx="382" cy="134" r="7" fill="#fff"/>
</svg>`;

mkdirSync('public/img', { recursive: true });
for (const size of [180, 192, 512]) {
  await sharp(Buffer.from(svg)).resize(size, size).png({ compressionLevel: 9 }).toFile(`public/img/icon-${size}.png`);
}
console.log('icons written to public/img');
