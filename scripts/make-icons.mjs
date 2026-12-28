// Draws the app icons (a crescent moon on a dark square) with no dependencies (ADR 0015).
// Run by hand: node scripts/make-icons.mjs. The PNGs are committed. Deterministic.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** rgba: Uint8Array of size*size*4. Returns a PNG Buffer (RGBA, 8 bit). */
export function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    Buffer.from(rgba.buffer, rgba.byteOffset + y * size * 4, size * 4).copy(raw, y * stride + 1);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export const BG = [0x1a, 0x1a, 0x1a];
export const MOON = [0xd9, 0xa3, 0x5f];
const SS = 4;

export const ICONS = [
  ['icon-192.png', 192, { rounded: 0.22, glyph: 1 }],
  ['icon-512.png', 512, { rounded: 0.22, glyph: 1 }],
  ['icon-maskable-512.png', 512, { rounded: 0, glyph: 0.8 }], // glyph inside the central 80 %
  ['apple-touch-icon-180.png', 180, { rounded: 0, glyph: 0.9 }], // opaque: iOS draws transparency black
];

/** opts: { rounded: corner radius as a fraction of size (0 = full bleed), glyph: moon scale, bg and moon: RGB (the test build's colours) } */
export function drawIcon(size, { rounded, glyph, bg: back = BG, moon: front = MOON }) {
  const px = new Uint8Array(size * size * 4);
  const inShape = (x, y) => {
    if (!rounded) return true;
    const cx = Math.min(Math.max(x, rounded), 1 - rounded);
    const cy = Math.min(Math.max(y, rounded), 1 - rounded);
    return (x - cx) ** 2 + (y - cy) ** 2 <= rounded * rounded;
  };
  const inMoon = (x, y) => {
    const a = (x - 0.5) ** 2 + (y - 0.5) ** 2 <= (0.3 * glyph) ** 2;
    const b = (x - (0.5 + 0.12 * glyph)) ** 2 + (y - (0.5 - 0.08 * glyph)) ** 2 <= (0.26 * glyph) ** 2;
    return a && !b;
  };
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let bg = 0;
      let moon = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = (i + (sx + 0.5) / SS) / size;
          const y = (j + (sy + 0.5) / SS) / size;
          if (inShape(x, y)) {
            bg++;
            if (inMoon(x, y)) moon++;
          }
        }
      }
      const o = (j * size + i) * 4;
      const m = bg ? moon / bg : 0;
      for (let c = 0; c < 3; c++) px[o + c] = Math.round(back[c] * (1 - m) + front[c] * m);
      px[o + 3] = Math.round((255 * bg) / (SS * SS));
    }
  }
  return px;
}

function main() {
  const out = resolve(dirname(fileURLToPath(import.meta.url)), '../public/icons');
  mkdirSync(out, { recursive: true });
  for (const [name, size, o] of ICONS) writeFileSync(join(out, name), encodePng(size, drawIcon(size, o)));
  console.log(`make-icons: wrote ${ICONS.length} PNGs to ${out}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
