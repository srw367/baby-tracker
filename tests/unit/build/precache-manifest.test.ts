import { describe, it, expect } from 'vitest';
// @ts-expect-error untyped .mjs script
import { computeManifest } from '../../../scripts/precache-manifest.mjs';

type F = { path: string; bytes: Uint8Array };
const cm = computeManifest as (f: F[]) => { version: string; urls: string[] };
const b = (s: string) => new TextEncoder().encode(s);
const base = (): F[] => [
  { path: 'index.html', bytes: b('<html>') },
  { path: 'assets/index-AbC123.js', bytes: b('js') },
  { path: 'assets/index-Zz.css', bytes: b('css') },
  { path: 'manifest.webmanifest', bytes: b('{}') },
  { path: 'icons/icon-192.png', bytes: b('png') },
];

describe('N-04.1 precache list', () => {
  it('N-04.1 lists index, assets, manifest and icons, sorted', () => {
    expect(cm(base()).urls).toEqual([
      'assets/index-AbC123.js',
      'assets/index-Zz.css',
      'icons/icon-192.png',
      'index.html',
      'manifest.webmanifest',
    ]);
  });
  it('N-04.1 excludes sw.js, source maps and dotfiles', () => {
    const files = [
      ...base(),
      { path: 'sw.js', bytes: b('x') },
      { path: 'assets/index-AbC123.js.map', bytes: b('x') },
      { path: '.nojekyll', bytes: b('') },
    ];
    const urls = cm(files).urls;
    expect(urls).not.toContain('sw.js');
    expect(urls).not.toContain('assets/index-AbC123.js.map');
    expect(urls).not.toContain('.nojekyll');
    expect(urls).toHaveLength(5);
  });
  it('N-04.1 input order does not matter', () => {
    expect(cm([...base()].reverse())).toEqual(cm(base()));
  });
});

describe('N-04.2 precache version', () => {
  it('N-04.2 is 16 hex chars and stable for identical input', () => {
    const v = cm(base()).version;
    expect(v).toMatch(/^[0-9a-f]{16}$/);
    expect(cm(base()).version).toBe(v);
  });
  it('N-04.2 changes when one byte changes', () => {
    const f = base();
    f[1] = { path: f[1]!.path, bytes: b('jt') };
    expect(cm(f).version).not.toBe(cm(base()).version);
  });
  it('N-04.2 changes when a file name changes', () => {
    const f = base();
    f[1] = { path: 'assets/index-Other.js', bytes: f[1]!.bytes };
    expect(cm(f).version).not.toBe(cm(base()).version);
  });
  it('N-04.2 ignores excluded files (sw.js does not change the version)', () => {
    expect(cm([...base(), { path: 'sw.js', bytes: b('v') }]).version).toBe(cm(base()).version);
  });
});

// #325 (design pwa-shell.md 14.5): the worker checks a fetched file against its own hash of it.
describe('N-04.25 hashes of the precached files', () => {
  // Hand-calculated with sha256sum, not with the code under test.
  const ABC = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'; // "abc"
  const HELLO = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'; // "hello"
  const fixed = (): F[] => [
    { path: 'sw.js', bytes: b('x') },
    { path: 'index.html', bytes: b('hello') },
    { path: 'assets/a.js', bytes: b('abc') },
  ];
  const full = (f: F[]) => (cm(f) as unknown as { version: string; urls: string[]; hashes: string[] });

  it('N-04.25 hashes matches urls one to one', () => {
    const m = full(fixed());
    expect(m.urls).toEqual(['assets/a.js', 'index.html']);
    expect(m.hashes).toEqual([ABC, HELLO]);
  });
  it('N-04.25 version for a fixed input is the same as before the hashes were listed', () => {
    // first 16 hex of SHA-256 of "assets/a.js\t<ABC>\nindex.html\t<HELLO>"
    expect(full(fixed()).version).toBe('5d4d87c3d4225419');
  });
});
