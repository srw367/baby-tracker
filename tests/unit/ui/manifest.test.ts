import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '../../..');
const raw = () => readFileSync(join(root, 'public/manifest.webmanifest'), 'utf8');
const m = () => JSON.parse(raw());

describe('P-02.1 manifest content', () => {
  it('P-02.1 is standalone with start_url, scope and id of ./', () => {
    expect(m()).toMatchObject({ display: 'standalone', start_url: './', scope: './', id: './', name: 'Baby Tracker' });
  });
  it('P-02.1 lists icons 192, 512 and maskable 512 with relative srcs', () => {
    const icons = m().icons as Array<{ src: string; sizes: string; type: string; purpose: string }>;
    expect(icons.map((i) => `${i.sizes}/${i.purpose}`).sort()).toEqual(['192x192/any', '512x512/any', '512x512/maskable']);
    for (const i of icons) {
      expect(i.type).toBe('image/png');
      expect(i.src).toMatch(/^icons\//);
    }
  });
  it('P-02.4 every listed icon exists with a PNG signature and the declared pixel size', () => {
    for (const i of m().icons as Array<{ src: string; sizes: string }>) {
      const b = readFileSync(join(root, 'public', i.src));
      expect([...b.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      const w = Number(i.sizes.split('x')[0]);
      expect(b.readUInt32BE(16)).toBe(w);
      expect(b.readUInt32BE(20)).toBe(w);
    }
  });
  it('P-09 the manifest has no absolute or external URL', () => {
    expect(raw()).not.toMatch(/https?:\/\/|"\/\/|"\//);
  });
  it('N-02 background and theme colours are black (no white flash on launch in dark mode)', () => {
    expect(m().background_color).toBe('#000000');
    expect(m().theme_color).toBe('#000000');
  });
});

describe('N-02.6 / P-02.3 index.html source head', () => {
  const html = () => readFileSync(join(root, 'index.html'), 'utf8');
  it('N-02.6 color-scheme meta and two theme-color metas with light and dark media', () => {
    expect(html()).toMatch(/<meta name="color-scheme" content="light dark"/);
    expect(html()).toMatch(/name="theme-color"[^>]*prefers-color-scheme:\s*light/);
    expect(html()).toMatch(/name="theme-color"[^>]*prefers-color-scheme:\s*dark/);
  });
  it('P-02.3 iOS install tags, manifest link and viewport-fit=cover', () => {
    for (const s of ['apple-touch-icon', 'apple-mobile-web-app-capable', 'apple-mobile-web-app-title', 'viewport-fit=cover', 'rel="manifest"'])
      expect(html()).toContain(s);
  });
  it('N-04 the static skeleton is present: #app with data-state="loading"', () => {
    expect(html()).toMatch(/<div id="app" data-state="loading"/);
  });
});
