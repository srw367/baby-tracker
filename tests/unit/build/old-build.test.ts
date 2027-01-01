// #275 (D-07, P-01, N-07): the old copy, the last release on the old address. Builds the release and the old copy and
// compares every file: an installed app must update in place and keep its entries and its export.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
// @ts-expect-error untyped .mjs script
import { computeManifest, listDist } from '../../../scripts/precache-manifest.mjs';
import { buildApp } from '../../support/build-app';

const root = mkdtempSync(join(tmpdir(), 'bt-old-'));
const releaseDir = join(root, 'release');
const oldDir = join(root, 'old');

const LINE = '<div class="old-line">Old copy · use the new app</div>';
const MARK = /Old copy|use the new app|old-line|assets\/old-/i;

type Files = Map<string, Buffer>;
let release: Files;
let old: Files;
const read = (dir: string): Files =>
  new Map((listDist(dir) as { path: string; bytes: Buffer }[]).map((f) => [f.path, f.bytes]));
const text = (files: Files, path: string) => files.get(path)!.toString('utf8').replace(/\r\n/g, '\n');
const stylesheet = () => {
  const hits = [...old.keys()].filter((p) => /^assets\/old-[\w-]+\.css$/.test(p));
  expect(hits).toHaveLength(1);
  return hits[0]!;
};

beforeAll(async () => {
  await buildApp('release', releaseDir);
  await buildApp('old', oldDir);
  release = read(releaseDir);
  old = read(oldDir);
}, 120_000);
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('D-07 P-01 N-07 the old copy (#275)', () => {
  test('N-07 #275 the release build carries no trace of the mark', () => {
    expect(release.size).toBeGreaterThan(0);
    for (const [path, bytes] of release) {
      expect(path).not.toMatch(MARK);
      expect(bytes.toString('utf8'), path).not.toMatch(MARK);
    }
  });

  test('D-07 #275 the old copy has the release files under the same names, plus one stylesheet', () => {
    expect([...old.keys()].sort()).toEqual([...release.keys(), stylesheet()].sort());
  });

  test('D-07 #275 app script, assets, manifest and icons are byte-identical, so storage and backup file names are the release ones', () => {
    const same = [...release.keys()].filter((p) => p !== 'index.html' && p !== 'sw.js');
    expect(same.some((p) => /^assets\/index-.*\.js$/.test(p))).toBe(true);
    expect(same).toContain('manifest.webmanifest');
    expect(same.filter((p) => p.startsWith('icons/')).length).toBeGreaterThan(0);
    for (const p of same) expect(old.get(p)?.equals(release.get(p)!), p).toBe(true);
    const script = text(old, same.find((p) => /^assets\/index-.*\.js$/.test(p))!);
    expect(script).toContain('`baby-tracker-');
    expect(script).not.toContain('TEST-baby-tracker-');
  });

  test('D-07 P-01 #275 index.html differs only by the line above the app and its stylesheet, and keeps the CSP', () => {
    const html = text(old, 'index.html');
    const link = `<link rel="stylesheet" href="/baby-tracker/${stylesheet()}">`;
    expect(html.split(LINE)).toHaveLength(2);
    expect(html.split(link)).toHaveLength(2);
    expect(html.indexOf(LINE), 'above #app, not inside it').toBeLessThan(html.indexOf('<div id="app"'));
    expect(html.indexOf(LINE)).toBeGreaterThan(html.indexOf('<body'));
    expect(html.indexOf(link), 'after the app stylesheet').toBeGreaterThan(html.indexOf('assets/index-'));
    expect(html.indexOf(link)).toBeLessThan(html.indexOf('</head>'));
    const squash = (s: string) => s.replace(/>\s+</g, '><');
    expect(squash(html.replace(LINE, '').replace(link, ''))).toBe(squash(text(release, 'index.html')));
    const csp = (s: string) => /<meta http-equiv="Content-Security-Policy"[^>]*>/.exec(s)?.[0];
    expect(csp(html)).toBeDefined();
    expect(csp(html)).toBe(csp(text(release, 'index.html')));
  });

  test('P-01 #275 neither the line nor its stylesheet holds an address or a link', () => {
    const line = /<div class="old-line">([\s\S]*?)<\/div>/.exec(text(old, 'index.html'));
    expect(line?.[1]).toBe('Old copy · use the new app');
    const css = text(old, stylesheet());
    expect(css).toContain('.old-line');
    expect(css).not.toMatch(/url\(|@import|:\/\/|\.ts\.net|\bcontent\s*:/i);
  });

  test('D-07 #275 the line keeps the top safe area of the phone', () => {
    expect(text(old, stylesheet())).toContain('env(safe-area-inset-top)');
  });

  test('D-07 #275 the worker precaches the new stylesheet and has another version than the release, so an installed app updates', () => {
    const manifest = (dir: string) => computeManifest(listDist(dir)) as { version: string; urls: string[] };
    const mine = manifest(oldDir);
    const theirs = manifest(releaseDir);
    expect(mine.version).not.toBe(theirs.version);
    expect(mine.urls).toEqual([...old.keys()].filter((p) => p !== 'sw.js').sort());
    expect(mine.urls).toContain(stylesheet());
    const sw = text(old, 'sw.js');
    expect(sw).toContain(mine.version);
    expect(sw).not.toContain(theirs.version);
    for (const u of mine.urls) expect(sw, u).toContain(u);
  });

  test('D-07 #275 apart from version and precache list the worker is the release worker', () => {
    const plain = (files: Files, dir: string) =>
      text(files, 'sw.js')
        .replaceAll((computeManifest(listDist(dir)) as { version: string }).version, 'VERSION')
        .replace(/\[[^\]]*index\.html[^\]]*\]/g, 'LIST').replace(/\[(?:[`'"][0-9a-f]{64}[`'"],?)+\]/g, 'HASHES') /* #325: the list's hashes */;
    expect(plain(old, oldDir)).toBe(plain(release, releaseDir));
  });

  test('P-01 #275 the old copy passes the bundle check of the Pages build, with its size limit', () => {
    const out = execFileSync(process.execPath, ['scripts/check-bundle.mjs', oldDir], { encoding: 'utf8' });
    expect(out).toContain('budget 200 kB');
    expect(out).toContain('no external URLs');
  });
});
