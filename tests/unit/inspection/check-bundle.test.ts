import { describe, it, expect } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
// @ts-expect-error untyped .mjs script
import { findExternalUrls } from '../../../scripts/check-bundle.mjs';

const find = findExternalUrls as (text: string) => string[];
const script = resolve(__dirname, '../../../scripts/check-bundle.mjs');

describe('P-09 findExternalUrls', () => {
  it('P-09 flags a CDN script src', () => {
    const r = find('<script src="https://cdn.example.com/lib.js"></script>');
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('cdn.example.com');
  });
  it('P-09 flags a fetch to an API', () => {
    const r = find('fetch("https://api.example.com/v1/x")');
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('api.example.com');
  });
  it('P-09 flags a protocol-relative //cdn url', () => {
    const r = find('<script src="//cdn.example.com/lib.js"></script>');
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('cdn.example.com');
  });
  it('P-09 allows the w3.org SVG and XML namespaces', () => {
    expect(find('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">')).toEqual([]);
  });
  it('P-09 allows localhost', () => {
    expect(find('http://localhost:4173/ and http://127.0.0.1/')).toEqual([]);
  });
  it('P-09 returns nothing when there are no URLs', () => {
    expect(find('const a = 1; // plain code, a/b division')).toEqual([]);
  });
  it('P-09 reports every external URL, ignoring allowed ones', () => {
    const r = find('http://www.w3.org/2000/svg https://a.example.com/x http://b.example.org/y');
    expect(r).toHaveLength(2);
  });
  it('P-09 flags ws:// URLs', () => {
    expect(find('new WebSocket("ws://x.example.com/s")').length).toBeGreaterThan(0);
  });
  it('P-09 flags wss:// URLs', () => {
    expect(find('new WebSocket("wss://x.example.com/s")').length).toBeGreaterThan(0);
  });
  it('P-09 flags a bare IP host', () => {
    expect(find('fetch("http://8.8.8.8/x")').length).toBeGreaterThan(0);
  });
  it('P-09 flags a host split by string concatenation', () => {
    expect(find('fetch("https://api."+"example.com")').length).toBeGreaterThan(0);
  });
  it('P-09 flags a scheme concatenated with a variable', () => {
    expect(find('fetch("https://"+h)').length).toBeGreaterThan(0);
  });
  it('P-09 flags a template string with an interpolated host', () => {
    expect(find('fetch(`https://${host}/x`)').length).toBeGreaterThan(0);
  });
  it('P-09 flags a www.w3.org URL that is not the SVG or XLink namespace', () => {
    expect(find('fetch("https://www.w3.org/x")').length).toBeGreaterThan(0);
  });
  it('P-09 still allows the exact SVG namespace', () => {
    expect(find('"http://www.w3.org/2000/svg"')).toEqual([]);
  });
  it('P-09 still allows the exact XLink namespace', () => {
    expect(find('"http://www.w3.org/1999/xlink"')).toEqual([]);
  });
  it('P-09 still allows localhost and 127.0.0.1', () => {
    expect(find('"http://localhost/" "http://127.0.0.1:8080/"')).toEqual([]);
  });
});

describe('P-09 check-bundle CLI', () => {
  function run(content: string) {
    const dir = mkdtempSync(join(tmpdir(), 'bundle-'));
    try {
      mkdirSync(join(dir, 'assets'));
      writeFileSync(join(dir, 'index.html'), '<html></html>');
      writeFileSync(join(dir, 'assets', 'app.js'), content);
      return spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  it('P-09 CLI exits 1 when a built file has an external URL', () => {
    expect(run('fetch("https://evil.example.com/t")').status).toBe(1);
  });
  it('P-09 CLI exits 1 for a wss:// WebSocket', () => {
    expect(run('new WebSocket("wss://x.example.com")').status).toBe(1);
  });
  it('P-09 CLI exits 0 when no external URLs are present', () => {
    expect(run('console.log("hi")').status).toBe(0);
  });
});

// ---- Decision 50: exact-match allow-list (scripts/bundle-allowlist.json) ----
// Assumed API (design 4.3): findExternalUrls(text, allowlist?) where allowlist is
// Array<{ url, library, reason }> and defaults to the contents of bundle-allowlist.json.
import { readFileSync, existsSync } from 'node:fs';

const DEXIE_A = 'https://tinyurl.com/y2uuvskb';
const DEXIE_B = 'http://bit.ly/2kdckMn';
const findWith = findExternalUrls as (text: string, allow?: Array<{ url: string; library: string; reason: string }>) => string[];
const list = [
  { url: DEXIE_A, library: 'dexie', reason: 'doc link in an error message, never requested' },
  { url: DEXIE_B, library: 'dexie', reason: 'doc link in an error message, never requested' },
];

describe('P-09.S5 allow-list file (decision 50)', () => {
  const file = resolve(__dirname, '../../../scripts/bundle-allowlist.json');
  it('P-09.S5 scripts/bundle-allowlist.json exists and every entry has url, library and reason', () => {
    expect(existsSync(file)).toBe(true);
    const entries = JSON.parse(readFileSync(file, 'utf8')) as Array<Record<string, string>>;
    expect(entries.length).toBeGreaterThanOrEqual(2);
    for (const e of entries) {
      expect(e.url).toMatch(/^https?:\/\/\S+$/);
      expect(e.library?.length).toBeGreaterThan(0);
      expect(e.reason?.length).toBeGreaterThan(0);
    }
    expect(entries.map((e) => e.url)).toEqual(expect.arrayContaining([DEXIE_A, DEXIE_B]));
  });
  it('P-09.S5 the default list (no argument) lets the two Dexie links through', () => {
    expect(find(`throw new Error("see ${DEXIE_A}"); x("${DEXIE_B}")`)).toEqual([]);
  });
});

describe('P-09.S5 exact-match allow-list behaviour', () => {
  it('P-09.S5 a listed URL passes', () => {
    expect(findWith(`"${DEXIE_A}"`, list)).toEqual([]);
    expect(findWith(`"${DEXIE_B}"`, list)).toEqual([]);
  });
  it('P-09.S5 a near-miss, same host but another path, fails', () => {
    expect(findWith('"https://tinyurl.com/other"', list).length).toBe(1);
    expect(findWith('"http://bit.ly/2kdckMn/extra"', list).length).toBe(1);
  });
  it('P-09.S5 a near-miss, another host with the same path, fails', () => {
    expect(findWith('"https://tinyurl.example.com/y2uuvskb"', list).length).toBe(1);
    expect(findWith('"https://evil.test/2kdckMn"', list).length).toBe(1);
  });
  it('P-09.S5 a listed URL as a prefix of a longer URL still fails (exact match, not startsWith)', () => {
    expect(findWith('"https://tinyurl.com/y2uuvskbX"', list).length).toBe(1);
  });
  it('P-09.S5 a different scheme for a listed URL fails', () => {
    expect(findWith('"http://tinyurl.com/y2uuvskb"', list).length).toBe(1);
  });
  it('P-09.S5 an empty list allows nothing', () => {
    expect(findWith(`"${DEXIE_A}"`, []).length).toBe(1);
  });
  it('P-09.S5 allowed and forbidden URLs in one text: only the forbidden one is reported', () => {
    const r = findWith(`"${DEXIE_A}" "https://cdn.example.com/x.js"`, list);
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('cdn.example.com');
  });
  it('P-09.S5 the allow-list does not weaken the existing namespace rule', () => {
    expect(findWith('"https://www.w3.org/x"', list).length).toBe(1);
  });
});

describe('P-09.S5 protocol-relative splits', () => {
  it('P-09.S5 flags "//"+host', () => {
    expect(find('fetch("//"+host+"/x")').length).toBeGreaterThan(0);
  });
  it("P-09.S5 flags '//'+host with single quotes and template form", () => {
    expect(find("fetch('//'+host)").length).toBeGreaterThan(0);
    expect(find('fetch(`//${host}/x`)').length).toBeGreaterThan(0);
  });
  it('P-09.S5 flags a split host after a protocol-relative prefix', () => {
    expect(find('x("//cdn."+"example.com")').length).toBeGreaterThan(0);
  });
  it('P-09.S5 does not flag a JS regex or comment such as // note', () => {
    expect(find('const a = 1; // note about things')).toEqual([]);
  });
});

// ---- N-04.13: 200 kB gzip budget on precached JS + CSS (decisions 55, 267, 370, 391, 437) ----
import { randomBytes } from 'node:crypto';
import { gzipSync } from 'node:zlib';

describe('N-04.13 bundle size budget (200 kB gzip, decisions 55, 267, 370, 391 and 437)', () => {
  function runFiles(files: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), 'bundle-'));
    try {
      mkdirSync(join(dir, 'assets'));
      writeFileSync(join(dir, 'index.html'), '<html></html>');
      for (const [n, c] of Object.entries(files)) writeFileSync(join(dir, 'assets', n), c);
      return spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  // base64 of random bytes is incompressible to ~75%: 90_000 bytes -> ~120 kB text -> ~90 kB gzip.
  const blob = (bytes: number) => randomBytes(bytes).toString('base64');
  const gz = (s: string) => gzipSync(s).length;

  it('N-04.13 fixture sizes are as intended (hand-checked: ~80 kB under, ~202 kB over)', () => {
    expect(gz(blob(80_000))).toBeLessThan(200_000);
    expect(gz(blob(202_000))).toBeGreaterThan(200_000);
  });
  it('N-04.13 passes below the budget and prints the gzip size', () => {
    const r = runFiles({ 'app.js': blob(80_000) });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/gzip/i);
  });
  it('N-04.13 passes at about 197 kB gzip, under 200 kB', () => {
    const app = blob(197_000);
    expect(gz(app)).toBeGreaterThan(195_000);
    expect(gz(app)).toBeLessThan(200_000);
    expect(runFiles({ 'app.js': app }).status).toBe(0);
  });
  it('N-04.13 fails above 200 kB gzip of JS', () => {
    const r = runFiles({ 'app.js': blob(202_000) });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/200 kB gzip budget/);
  });
  it('N-04.13 JS and CSS are summed: 105 kB + 105 kB gzip-ish fails although each is under', () => {
    const r = runFiles({ 'app.js': blob(105_000), 'app.css': blob(105_000) });
    expect(r.status).toBe(1);
  });
  it('N-04.13 source maps and other non-precached files do not count', () => {
    const r = runFiles({ 'app.js': blob(10_000), 'app.js.map': blob(202_000) });
    expect(r.status).toBe(0);
  });
});

// ---- #19 item 4 / P-09: only the service worker may call fetch ----
// check-bundle runs on the deployed dist (CI runs `npm test` before the build, so a dist-reading
// unit test would skip). Rule: dist/assets/*.js (page code) must not contain `fetch(`; dist/sw.js may.
describe('P-09.F1 check-bundle forbids fetch( in page JS, allows it in sw.js', () => {
  function runTree(files: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), 'bundle-'));
    try {
      writeFileSync(join(dir, 'index.html'), '<html></html>');
      for (const [rel, c] of Object.entries(files)) {
        const p = join(dir, ...rel.split('/'));
        mkdirSync(join(p, '..'), { recursive: true });
        writeFileSync(p, c);
      }
      return spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  it('P-09.F1 check-bundle CLI exits 1 when a page JS file in dist/assets contains fetch(', () => {
    const r = runTree({ 'assets/app.js': 'const r = fetch("/data.json");', 'sw.js': 'self.skipWaiting()' });
    expect(r.status).toBe(1);
  });
  it('P-09.F1 check-bundle CLI reports the offending file and fetch( on stderr', () => {
    const r = runTree({ 'assets/index-abc123.js': 'fetch(u)' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/fetch/);
    expect(r.stderr).toContain('index-abc123.js');
  });
  it('P-09.F1 check-bundle CLI exits 1 for fetch( in a nested dist/assets chunk and for window.fetch(', () => {
    expect(runTree({ 'assets/chunks/lazy.js': 'x=1;fetch(a)' }).status).toBe(1);
    expect(runTree({ 'assets/app.js': 'window.fetch(a)' }).status).toBe(1);
  });
  it('P-09.F1 check-bundle CLI exits 0 when fetch( appears only in dist/sw.js', () => {
    const r = runTree({ 'assets/app.js': 'console.log("hi")', 'sw.js': 'e.respondWith(fetch(e.request))' });
    expect(r.status).toBe(0);
  });
  it('P-09.F1 check-bundle CLI exits 0 when page JS merely contains the word fetch without a call', () => {
    const r = runTree({ 'assets/app.js': 'const prefetch = 1; const msg = "fetch failed"; const o = { fetch: 1 };' });
    expect(r.status).toBe(0);
  });
});

// ---- #20 item 4 / P-09: scan all page JS in dist, not only dist/assets; sw.js stays exempt ----
describe('P-09.F2 check-bundle forbids fetch( in page JS anywhere in dist', () => {
  function runTree2(files: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), 'bundle-'));
    try {
      writeFileSync(join(dir, 'index.html'), '<html></html>');
      for (const [rel, c] of Object.entries(files)) {
        const p = join(dir, ...rel.split('/'));
        mkdirSync(join(p, '..'), { recursive: true });
        writeFileSync(p, c);
      }
      return spawnSync(process.execPath, [script, dir], { encoding: 'utf8' });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  it('P-09.F2 exits 1 for fetch( in dist/foo.js', () => {
    expect(runTree2({ 'foo.js': 'fetch(u)', 'sw.js': 'x' }).status).toBe(1);
  });
  it('P-09.F2 exits 1 for fetch( in dist/nested/x.js and names the file', () => {
    const r = runTree2({ 'nested/x.js': 'fetch(u)' });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('x.js');
  });
  it('P-09.F2 exits 1 for fetch( in a .mjs file outside assets', () => {
    expect(runTree2({ 'lib/y.mjs': 'self.fetch(u)' }).status).toBe(1);
  });
  it('P-09.F2 exits 0 when fetch( is only in dist/sw.js', () => {
    expect(runTree2({ 'foo.js': 'console.log(1)', 'sw.js': 'fetch(e.request)' }).status).toBe(0);
  });
  it('P-09.F2 a file named like sw.js in a subfolder is page JS, not exempt', () => {
    expect(runTree2({ 'nested/sw.js': 'fetch(u)' }).status).toBe(1);
  });
});
