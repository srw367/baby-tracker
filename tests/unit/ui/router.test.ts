import { describe, it, expect } from 'vitest';
import { parseRoute, formatRoute } from '../../../src/ui/router';

const ID = '11111111-1111-4111-8111-111111111111';
const routes = [
  { name: 'home' },
  { name: 'timeline' },
  { name: 'timeline', day: '2026-12-09' },
  { name: 'log', kind: 'diaper' },
  { name: 'log', kind: 'feed' },
  { name: 'log', kind: 'sleep', id: ID },
  { name: 'settings' },
];

describe('N-04.5 router', () => {
  it.each(routes.map((r) => [JSON.stringify(r), r] as const))('N-04.5 round-trips %s', (_n, r) => {
    expect(parseRoute(formatRoute(r as never))).toEqual(r);
  });
  it('N-04.5 formats the documented hashes', () => {
    expect(formatRoute({ name: 'home' })).toBe('#/');
    expect(formatRoute({ name: 'timeline', day: '2026-12-09' } as never)).toBe('#/timeline/2026-12-09');
    expect(formatRoute({ name: 'log', kind: 'sleep', id: ID } as never)).toBe(`#/log/sleep/${ID}`);
    expect(formatRoute({ name: 'settings' })).toBe('#/settings');
  });
  it.each(['', '#', '#/', '#/nope', '#/log', '#/log/bath', '#/timeline/not-a-day', '#/timeline/2026-13-40', '#/log/sleep/not-a-uuid', 'garbage'])(
    'N-04.5 malformed or unknown hash %j -> home',
    (h) => {
      expect(parseRoute(h)).toEqual({ name: 'home' });
    },
  );
});
