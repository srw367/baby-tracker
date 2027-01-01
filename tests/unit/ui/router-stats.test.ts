// #288 piece 3b: the Stats routes (S-01.11; design stats-and-charts.md 5). `#/stats`, `#/stats/<tab>`,
// `#/stats/<tab>/30`; an unknown tab or range is the overview, `#/stats`. The Sleep routes; Feeds and Diapers are
// below (piece 4b), the Overview after them (piece 5b). What `#/stats` shows is in stats-overview.spec.ts.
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

// #290 piece 4b: the Feeds and Diapers tabs.
describe.each([
  ['S-02.11', 'feeds'],
  ['S-03.4', 'diapers'],
])('%s Stats routes of the %s tab', (id, tab) => {
  test(`${id} #/stats/${tab} is the tab with 7 days and formats back to itself`, () => {
    expect(parseRoute(`#/stats/${tab}`)).toEqual({ name: 'stats', tab });
    expect(formatRoute(parseRoute(`#/stats/${tab}`))).toBe(`#/stats/${tab}`);
  });

  test(`${id} #/stats/${tab}/30 is the tab with 30 days and formats back to itself`, () => {
    expect(parseRoute(`#/stats/${tab}/30`)).toEqual({ name: 'stats', tab, days: 30 });
    expect(formatRoute(parseRoute(`#/stats/${tab}/30`))).toBe(`#/stats/${tab}/30`);
  });

  test.each([`#/stats/${tab}/7`, `#/stats/${tab}/31`, `#/stats/${tab}/30/extra`, `#/stats/${tab}/`, `#/stats/${tab.toUpperCase()}`])(
    `${id} %s is the overview`,
    (hash) => {
      expect(parseRoute(hash)).toEqual({ name: 'stats' });
    },
  );
});

// #291 piece 5b: `#/stats` is the Overview; its 30 days need an address of their own.
describe('S-21 S-04.4 Stats routes of the Overview', () => {
  test.each(['#/stats/overview', '#/stats/overview/30'])('S-21 %s is a Stats route and formats back to itself', (hash) => {
    const route = parseRoute(hash);
    expect(route).toMatchObject({ name: 'stats', tab: 'overview' });
    expect(formatRoute(route)).toBe(hash);
  });

  test.each(['#/stats/overview/7', '#/stats/overview/31', '#/stats/overview/30/extra', '#/stats/Overview'])('S-21 %s is the Overview with 7 days', (hash) => {
    expect(parseRoute(hash)).toEqual({ name: 'stats' });
  });
});
