// #288 piece 3a: chart colours (S-01.13, N-02; design stats-and-charts.md 6). --chart-night and --chart-nap are the
// colours shown to the product owner (wireframes charts/2-sleep-*.png), on the card (--surface).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

function palette(mode: 'light' | 'dark'): Record<string, string> {
  const text = readFileSync(join(__dirname, '../../../src/ui/styles/tokens.css'), 'utf8');
  const dark = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([\s\S]*?\})\s*\}/.exec(text)![1]!;
  const out: Record<string, string> = {};
  for (const m of (mode === 'dark' ? dark : text.replace(dark, '')).matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) {
    out[m[1]!] = m[2]!.toLowerCase();
  }
  return out;
}
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe('S-01.13 chart colours (N-02)', () => {
  test.each([
    ['light', '#ffffff', '#1f4e9c', '#bd7510'],
    ['dark', '#111111', '#4a7fc4', '#b77a3c'],
  ] as const)('S-01.13 %s: on %s night is %s and nap %s, each at least 3:1 with the card; text 4.5:1', (mode, card, nightColour, napColour) => {
    const p = palette(mode);
    expect([p['--surface'], p['--chart-night'], p['--chart-nap']]).toEqual([card, nightColour, napColour]);
    expect(contrast(p['--chart-night']!, p['--surface']!)).toBeGreaterThanOrEqual(3);
    expect(contrast(p['--chart-nap']!, p['--surface']!)).toBeGreaterThanOrEqual(3);
    for (const fg of ['--text', '--text-muted']) expect(contrast(p[fg]!, p['--surface']!), fg).toBeGreaterThanOrEqual(4.5);
  });
});
