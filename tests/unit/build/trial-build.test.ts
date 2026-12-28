// #193 (N-07, D-07): the clearly marked test build. Builds the release and the trial and compares every file.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
// @ts-expect-error untyped .mjs script
import { computeManifest, listDist } from '../../../scripts/precache-manifest.mjs';
import { buildApp } from '../../support/build-app';

const root = mkdtempSync(join(tmpdir(), 'bt-trial-'));
const releaseDir = join(root, 'release');
const trialDir = join(root, 'trial');

type Files = Map<string, Buffer>;
let release: Files;
let trial: Files;
const read = (dir: string): Files =>
  new Map((listDist(dir) as { path: string; bytes: Buffer }[]).map((f) => [f.path, f.bytes]));
const text = (files: Files, path: string) => files.get(path)!.toString('utf8').replace(/\r\n/g, '\n');
const only = (files: Files, re: RegExp) => {
  const hits = [...files.keys()].filter((p) => re.test(p));
  expect(hits, String(re)).toHaveLength(1);
  return hits[0]!;
};

const ICONS = ['icons/apple-touch-icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/icon.svg'];
const MARKS = /Baby TEST|TEST-|made-up|trial/i;

/** The PNGs of make-icons.mjs: RGBA, one IDAT, no row filters. */
function pixels(png: Buffer) {
  const size = png.readUInt32BE(16);
  const idat = png.indexOf('IDAT');
  const raw = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
  const at = (x: number, y: number) => [...raw.subarray(y * (size * 4 + 1) + 1 + x * 4, y * (size * 4 + 1) + 5 + x * 4)];
  return { size, at };
}
const distance = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

beforeAll(async () => {
  await buildApp('release', releaseDir);
  await buildApp('trial', trialDir);
  release = read(releaseDir);
  trial = read(trialDir);
}, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('N-07 D-07 the test build (#193)', () => {
  test('N-07 the release build carries no trace of the test marks', () => {
    for (const [path, bytes] of release) {
      expect(path).not.toMatch(MARKS);
      if (!path.endsWith('.png')) expect(bytes.toString('utf8'), path).not.toMatch(/Baby TEST|TEST-|made-up|trial-/);
    }
    for (const icon of ICONS) expect(release.get(icon)!.equals(readFileSync(join('public', icon))), icon).toBe(true);
    expect(JSON.parse(text(release, 'manifest.webmanifest'))).toMatchObject({ id: './', name: 'Baby Tracker', short_name: 'Baby' });
  });

  test('N-07 the trial has the same files, plus one stylesheet for its line', () => {
    const plain = (files: Files) => [...files.keys()].map((p) => p.replace(/^(assets\/.+)-[\w-]{8}\./, '$1.')).sort();
    expect(plain(trial)).toEqual([...plain(release), 'assets/trial.css'].sort());
    const css = only(release, /^assets\/index-.*\.css$/);
    expect(trial.get(css)!.equals(release.get(css)!)).toBe(true);
  });

  test('D-07 the trial script differs only in the backup file name, so storage code is the release code', () => {
    const r = text(release, only(release, /^assets\/index-.*\.js$/));
    const t = text(trial, only(trial, /^assets\/index-.*\.js$/));
    expect(t.split('TEST-baby-tracker-')).toHaveLength(2);
    expect(t.replace('TEST-baby-tracker-', 'baby-tracker-')).toBe(r);
  });

  test('N-07 index.html differs only in the title, the home-screen name, the line, its stylesheet and the script hash', () => {
    let t = text(trial, 'index.html');
    const css = only(trial, /^assets\/trial-.*\.css$/);
    expect(t).toContain('<title>Baby TEST</title>');
    expect(t).toContain('<meta name="apple-mobile-web-app-title" content="Baby TEST" />');
    const line = '<div class="trial-line">TEST · made-up data only</div>';
    const link = `<link rel="stylesheet" href="/baby-tracker/${css}">`;
    expect(t.split(line)).toHaveLength(2);
    expect(t.split(link)).toHaveLength(2);
    expect(t.indexOf(line), 'above #app, not inside it').toBeLessThan(t.indexOf('<div id="app"'));
    expect(t.indexOf(link), 'after the app stylesheet').toBeGreaterThan(t.indexOf('assets/index-'));
    expect(t).not.toMatch(/<style|\sstyle=|<script(?![^>]*\ssrc=)/);
    t = t
      .replace(new RegExp(`\\s*${line}`), '')
      .replace(new RegExp(`\\s*<link rel="stylesheet" href="/baby-tracker/${css}">`), '')
      .replace('<title>Baby TEST</title>', '<title>Baby Tracker</title>')
      .replace('content="Baby TEST"', 'content="Baby"')
      .replace(only(trial, /^assets\/index-.*\.js$/), only(release, /^assets\/index-.*\.js$/));
    // Whitespace between tags is where the two insertions were.
    const squash = (s: string) => s.replace(/>\s+</g, '><');
    expect(squash(t)).toBe(squash(text(release, 'index.html')));
  });

  test('N-07 the manifest differs only in id, name and short_name', () => {
    const r = JSON.parse(text(release, 'manifest.webmanifest'));
    const t = JSON.parse(text(trial, 'manifest.webmanifest'));
    expect(t).toEqual({ ...r, id: './trial', name: 'Baby TEST', short_name: 'Baby TEST' });
  });

  test('N-07 every icon has another colour, at the same size', () => {
    for (const icon of ICONS.filter((i) => i.endsWith('.png'))) {
      const r = pixels(release.get(icon)!);
      const t = pixels(trial.get(icon)!);
      expect(t.size, icon).toBe(r.size);
      // The background, sampled left of the moon, and the whole icon's shape (alpha) unchanged.
      const x = Math.round(r.size * 0.1);
      const y = Math.round(r.size / 2);
      expect(distance(t.at(x, y), r.at(x, y)), icon).toBeGreaterThan(120);
      expect(t.at(0, 0)[3], icon).toBe(r.at(0, 0)[3]);
    }
    const svg = text(trial, 'icons/icon.svg');
    expect(svg).not.toMatch(/#1a1a1a|#d9a35f/i);
    expect(svg.replace(/fill="#[0-9a-f]{6}"/gi, '')).toBe(text(release, 'icons/icon.svg').replace(/fill="#[0-9a-f]{6}"/gi, ''));
  });

  test('N-07 the line keeps the top safe area and has a dark palette', () => {
    const css = text(trial, only(trial, /^assets\/trial-.*\.css$/));
    expect(css).toContain('env(safe-area-inset-top)');
    expect(css).toMatch(/prefers-color-scheme:\s*dark/);
    expect(css).not.toMatch(/url\(|@import/);
  });

  test('D-07 the trial worker precaches exactly the trial files, and is otherwise the release worker', () => {
    const list = (files: Files) => {
      const want = computeManifest(listDist(files === trial ? trialDir : releaseDir)) as { version: string; urls: string[] };
      const sw = text(files, 'sw.js');
      expect(want.urls).toEqual([...files.keys()].filter((p) => p !== 'sw.js').sort());
      expect(sw).toContain(want.version);
      for (const u of want.urls) expect(sw, u).toContain(u);
      return sw.replaceAll(want.version, 'VERSION').replace(/\[[^\]]*index\.html[^\]]*\]/g, 'LIST');
    };
    expect(list(trial)).toBe(list(release));
  });

  test('N-07 CI publishes dist only, and dist-trial is git-ignored', () => {
    const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
    expect(ci).not.toMatch(/dist-trial|build:trial|vite\.trial/);
    expect([...ci.matchAll(/^\s*path:\s*(\S+)/gm)].map((m) => m[1])).toEqual(['dist', 'dist', 'dist']);
    expect(readFileSync('.gitignore', 'utf8')).toMatch(/^dist-trial\/\r?$/m);
  });
});
