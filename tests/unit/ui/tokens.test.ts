import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// N-02.1 / N-02.2: parse tokens.css and check the rules of design 8.2 (not the hex values).
const STYLES = join(__dirname, '../../../src/ui/styles');
const css = () => readFileSync(join(STYLES, 'tokens.css'), 'utf8');

function palettes() {
  const text = css();
  const darkBlock = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{([\s\S]*?\})\s*\}/.exec(text)?.[1] ?? '';
  const read = (t: string) => {
    const o: Record<string, string> = {};
    for (const m of t.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) o[m[1]!] = m[2]!.toLowerCase();
    return o;
  };
  return { light: read(text.replace(darkBlock, '')), dark: read(darkBlock) };
}
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => lin(v / 255)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('N-02 helper sanity (hand-calculated)', () => {
  it('N-02 luminance: black 0, white 1, #808080 = 0.2159', () => {
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#ffffff')).toBeCloseTo(1, 6);
    expect(luminance('#808080')).toBeCloseTo(0.2159, 4);
  });
  it('N-02 contrast: white on black 21:1, #767676 on white 4.54:1', () => {
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 6);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });
});

describe('N-02.1 dark palette luminance (tokens.css)', () => {
  it('N-02.1 the dark palette is defined and the page background is true black', () => {
    const { dark } = palettes();
    expect(Object.keys(dark).length).toBeGreaterThan(5);
    expect(luminance(dark['--bg']!)).toBe(0);
  });
  it('N-02.1 surfaces and the primary fill are at most 0.012', () => {
    const { dark } = palettes();
    for (const k of ['--surface', '--surface-2', '--primary-bg']) expect(luminance(dark[k]!), k).toBeLessThanOrEqual(0.012);
  });
  it('N-02.1 no text, border, accent or danger colour exceeds 0.40', () => {
    const { dark } = palettes();
    for (const k of ['--text', '--text-muted', '--border', '--accent', '--primary-fg', '--danger']) expect(luminance(dark[k]!), k).toBeLessThanOrEqual(0.4);
  });
  it('N-02.1 no #ffffff anywhere in the dark palette', () => {
    expect(Object.values(palettes().dark)).not.toContain('#ffffff');
  });
});

describe('N-02.2 WCAG contrast in both palettes (tokens.css)', () => {
  for (const name of ['light', 'dark'] as const) {
    it(`N-02.2 ${name}: --text and --text-muted are at least 4.5:1 on --bg, --surface, --surface-2`, () => {
      const p = palettes()[name];
      for (const fg of ['--text', '--text-muted'])
        for (const bg of ['--bg', '--surface', '--surface-2']) expect(contrast(p[fg]!, p[bg]!), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    });
    it(`N-02.2 ${name}: button labels are at least 3:1`, () => {
      const p = palettes()[name];
      expect(contrast(p['--primary-fg']!, p['--primary-bg']!)).toBeGreaterThanOrEqual(3);
      expect(contrast(p['--text']!, p['--surface-2']!)).toBeGreaterThanOrEqual(3);
    });
  }
});

describe('P-09.S4 styles load nothing from outside', () => {
  it('P-09.S4 no @font-face and no url( except a relative path in src/ui/styles/*.css', () => {
    const files = readdirSync(STYLES).filter((f) => f.endsWith('.css'));
    expect(files).toContain('tokens.css');
    for (const f of files) {
      const t = readFileSync(join(STYLES, f), 'utf8');
      expect(t, f).not.toMatch(/@font-face/);
      for (const m of t.matchAll(/url\(\s*['"]?([^'")\s]*)/g)) expect(m[1], f).toMatch(/^(?!\/|[a-z][a-z0-9+.-]*:)/i);
    }
  });
});
