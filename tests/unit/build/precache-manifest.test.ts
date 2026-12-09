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
