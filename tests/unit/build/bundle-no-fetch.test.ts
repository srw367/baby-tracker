import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// P-09 / P-01: the page bundle makes no network calls of its own. Only dist/sw.js may use fetch(
// (it serves the cache). Vite's modulepreload polyfill injects a same-origin fetch(; it must be off
// (build.modulePreload.polyfill: false). Needs a build first: `npm run build`.
const DIST = join(__dirname, '..', '..', '..', 'dist');
const built = existsSync(join(DIST, 'assets'));

describe('P-09 built page bundle has no fetch(', () => {
  it.skipIf(!built)('P-09 no dist/assets/*.js contains fetch( (only dist/sw.js may)', () => {
    const js = readdirSync(join(DIST, 'assets')).filter((f) => f.endsWith('.js'));
    expect(js.length).toBeGreaterThan(0);
    const bad = js.filter((f) => /\bfetch\s*\(/.test(readFileSync(join(DIST, 'assets', f), 'utf8')));
    expect(bad).toEqual([]);
  });
  it.skipIf(built)('P-09 SKIPPED: dist/ is missing, run `npm run build` first', () => {
    expect(built).toBe(false);
  });
});
