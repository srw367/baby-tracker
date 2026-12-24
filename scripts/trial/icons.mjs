// The TEST app's icons: "TEST" in white on orange, so it can't be taken for the real app's moon.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { encodePng } from '../make-icons.mjs';

const GLYPHS = {
  T: ['111', '010', '010', '010', '010'],
  E: ['111', '100', '111', '100', '111'],
  S: ['111', '100', '111', '001', '111'],
};
const COLUMNS = 15; // four letters of 3 and three gaps of 1
const lit = (col, row) => col % 4 !== 3 && GLYPHS['TEST'[Math.floor(col / 4)]][row][col % 4] === '1';
const BG = [0xb3, 0x47, 0x00];

function draw(size) {
  const px = new Uint8Array(size * size * 4);
  const cell = Math.floor((size * 0.72) / COLUMNS);
  const left = Math.floor((size - cell * COLUMNS) / 2);
  const top = Math.floor((size - cell * 5) / 2);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const col = Math.floor((x - left) / cell);
      const row = Math.floor((y - top) / cell);
      const on = col >= 0 && col < COLUMNS && row >= 0 && row < 5 && lit(col, row);
      px.set([...(on ? [255, 255, 255] : BG), 255], (y * size + x) * 4);
    }
  }
  return px;
}

export function writeTestIcons(dir) {
  for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['icon-maskable-512.png', 512], ['apple-touch-icon-180.png', 180]]) {
    writeFileSync(join(dir, name), encodePng(size, draw(size)));
  }
  let rects = '';
  for (let row = 0; row < 5; row++) for (let col = 0; col < COLUMNS; col++) if (lit(col, row)) rects += `<rect x="${col + 3}" y="${row + 8}" width="1" height="1"/>`;
  writeFileSync(join(dir, 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21"><rect width="21" height="21" fill="#b34700"/><g fill="#fff">${rects}</g></svg>\n`);
}
