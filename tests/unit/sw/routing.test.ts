import { describe, it, expect } from 'vitest';
import { decide, cacheName, isOwnCache } from '../../../src/sw/routing';

const SCOPE = 'https://srw367.github.io/baby-tracker/';
const PRE = new Set(['index.html', 'assets/index-AbC.js', 'manifest.webmanifest']);
const req = (url: string, over: { method?: string; mode?: RequestMode } = {}) => ({
  method: 'GET',
  mode: 'no-cors' as RequestMode,
  url,
  ...over,
});

describe('N-04.3 decide()', () => {
  it('N-04.3 sends an in-scope navigation to the shell', () => {
    expect(decide(req(SCOPE, { mode: 'navigate' }), SCOPE, PRE)).toEqual({ kind: 'shell' });
    expect(decide(req(SCOPE + '?x=1#/timeline', { mode: 'navigate' }), SCOPE, PRE)).toEqual({ kind: 'shell' });
  });
  it('N-04.3 a precached path returns its key', () => {
    expect(decide(req(SCOPE + 'assets/index-AbC.js'), SCOPE, PRE)).toEqual({ kind: 'precached', key: 'assets/index-AbC.js' });
  });
  it('N-04.3 the query string is ignored for the key', () => {
    expect(decide(req(SCOPE + 'manifest.webmanifest?v=2'), SCOPE, PRE)).toEqual({ kind: 'precached', key: 'manifest.webmanifest' });
  });
  it('N-04.3 non-GET passes through, even for a navigation', () => {
    expect(decide(req(SCOPE, { method: 'POST', mode: 'navigate' }), SCOPE, PRE)).toEqual({ kind: 'passthrough' });
  });
  it('N-04.3 another origin passes through', () => {
    expect(decide(req('https://evil.example.com/baby-tracker/index.html'), SCOPE, PRE)).toEqual({ kind: 'passthrough' });
  });
  it('N-04.3 same origin outside the scope (another Pages site) passes through, navigation included', () => {
    expect(decide(req('https://srw367.github.io/other-app/index.html'), SCOPE, PRE)).toEqual({ kind: 'passthrough' });
    expect(decide(req('https://srw367.github.io/other-app/', { mode: 'navigate' }), SCOPE, PRE)).toEqual({ kind: 'passthrough' });
  });
  it('N-04.3 a sibling path sharing the scope prefix is not in scope', () => {
    expect(decide(req('https://srw367.github.io/baby-tracker-2/index.html'), SCOPE, PRE)).toEqual({ kind: 'passthrough' });
  });
  it('N-04.3 an unknown path in scope passes through', () => {
    expect(decide(req(SCOPE + 'nope.json'), SCOPE, PRE)).toEqual({ kind: 'passthrough' });
  });
});

describe('N-04.4 cache names', () => {
  it('N-04.4 cacheName prefixes the version and isOwnCache recognises it', () => {
    expect(cacheName('0123456789abcdef')).toBe('baby-tracker-shell-0123456789abcdef');
    expect(isOwnCache(cacheName('abc'))).toBe(true);
  });
  it('N-04.4 a cache from another app is not ours', () => {
    expect(isOwnCache('other-app-shell-abc')).toBe(false);
    expect(isOwnCache('workbox-precache-v2')).toBe(false);
    expect(isOwnCache('')).toBe(false);
  });
});
