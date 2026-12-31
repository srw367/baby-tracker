// #288 piece 3b: the Stats routes (S-01.11; design stats-and-charts.md 5). `#/stats`, `#/stats/<tab>`,
// `#/stats/<tab>/30`; an unknown tab or range is the overview, `#/stats`. Only the Sleep tab exists so far, so only
// it is listed here. What `#/stats` shows (Sleep, 7 days, until there is an overview) is in stats-screen.spec.ts.
import { describe, expect, test } from 'vitest';
import { formatRoute, parseRoute } from '../../../src/ui/router';

describe('S-01.11 Stats routes', () => {
  test.each(['#/stats', '#/stats/sleep', '#/stats/sleep/30'])('S-01.11 %s is a Stats route and formats back to itself', (hash) => {
    const route = parseRoute(hash);
    expect(route.name).toBe('stats');
    expect(formatRoute(route)).toBe(hash);
  });

  test('S-01.11 the tab and the range are told apart', () => {
    expect(parseRoute('#/stats/sleep/30')).not.toEqual(parseRoute('#/stats/sleep'));
  });

  test.each([
    '#/stats/nope',
    '#/stats/Sleep',
    '#/stats/nope/30',
    '#/stats/sleep/7',
    '#/stats/sleep/31',
    '#/stats/sleep/030',
    '#/stats/sleep/abc',
    '#/stats/sleep/30/extra',
    '#/stats/30',
    '#/stats/',
  ])('S-01.11 %s has an unknown tab or range, so it is the overview', (hash) => {
    expect(parseRoute(hash)).toEqual(parseRoute('#/stats'));
    expect(parseRoute(hash).name).toBe('stats');
  });
});
