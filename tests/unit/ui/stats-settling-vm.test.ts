// #292 piece 6b: what the Sleep tab says about settling and places (S-15, S-16; S-19, F-15; design stats-and-charts.md
// 4.6, 4.7, 6, 6.1; decision 443: the 1 to 5 value is "Put-down" on screen). Fixture and hand calculation:
// tests/fixtures/stats-places.ts.
//
//   settlingVm(settlingFigures(…), 'night' | 'nap') = BarsVm: { title, about, average: { text } | null,
//     columns: { day, parts, text }[], table: { head, rows } }
//   sleepPlacesVm(placeFigures(…), 'night' | 'nap') = {
//     compare: { head, rows },   Home and Away
//     byPlace: { head, rows },   Home, then each place
//     sentence: string | null,
//     notes: string[] }
//   head: the first cell names the column of places and may be empty. rows: { place, cells: { value, behind | null }[] }
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { placeFigures } from '../../../src/domain/stats/places';
import { settlingFigures } from '../../../src/domain/stats/settling';
import type { Entry, PlaceRecord } from '../../../src/domain/types';
import { settlingVm } from '../../../src/ui/view/stats/settling-vm';
import { sleepPlacesVm } from '../../../src/ui/view/stats/sleep-places-vm';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { DEVICE_ID, NY } from '../../fixtures/builders';
import { est, sleep, statsData } from '../../fixtures/stats';
import { BLUE, HOME, MAPLE, NAPS, NIGHTS, type PlacedSleep, type Where } from '../../fixtures/stats-places';

type Which = 'night' | 'nap';
const record = ({ placeId, name }: Where): PlaceRecord => ({
  id: placeId as PlaceRecord['id'], name, schemaVersion: SCHEMA_VERSION, createdBy: DEVICE_ID,
  createdAt: 0, updatedAt: 0, rev: null, deleted: 0, dirty: 1, localSeq: 1,
});
const PLACES = [HOME, BLUE, MAPLE].map(record);
const NOW = est('2026-12-30 12:00');
const DAYS = statsDays('2026-12-24', '2026-12-30', NY);
const entry = (r: PlacedSleep): Entry =>
  sleep(r.n, est(r.start), r.end === null ? null : est(r.end), r.type, {
    details: { type: r.type, rating: r.rating, settleMinutes: r.settle },
    location: r.place,
  });
const WEEK = [...NIGHTS, ...NAPS];

const settling = (which: Which, rows: PlacedSleep[] = WEEK) =>
  settlingVm(settlingFigures(statsData(rows.map(entry), { now: NOW }), DAYS, NY, PLACES), which);
const places = (which: Which, rows: PlacedSleep[] = WEEK) =>
  sleepPlacesVm(placeFigures(statsData(rows.map(entry), { now: NOW }), DAYS, NY, PLACES), which);

const plain = (s: string) => s.replace(/\u00a0/g, ' ');
const texts = (vm: ReturnType<typeof settling>) => vm.columns.map((c) => plain(c.text));
type Places = ReturnType<typeof places>;
const grid = (table: Places['compare']) =>
  table.rows.map((r) => [plain(r.place), ...r.cells.map((c) => (c.behind ? `${plain(c.value)} | ${plain(c.behind)}` : plain(c.value)))]);
const head = (table: Places['compare']) => table.head.slice(1).map(plain);

const NIGHT_TEXTS = [
  '2 of 5',
  '2 of 5',
  '4 of 5, away from Home',
  '5 of 5, away from Home',
  '3 of 5, away from Home',
  '4 of 5',
  'no put-down logged',
];
const NAP_TEXTS = ['2 of 5', '4 of 5', '2.5 of 5', '3 of 5', '3.5 of 5', '1 of 5', '4 of 5'];

describe('S-15 the put-down chart', () => {
  test('S-15.1 nights: the card, the scale in words and the average with what is behind it', () => {
    const vm = settling('night');
    expect(vm.title).toBe('How it went');
    expect(vm.about).toBe('1 went down easily, 5 very hard');
    expect(plain(vm.average!.text)).toBe('Put-down per night: 3.1 of 5 · 8 entries in 6 nights');
  });

  test('S-15.1 naps have their own average', () => {
    expect(plain(settling('nap').average!.text)).toBe('Put-down per day of naps: 2.9 of 5 · 10 entries in 7 days');
  });

  test('S-15.1 one rating is said in the singular', () => {
    expect(plain(settling('night', [NIGHTS[0]!]).average!.text)).toBe('Put-down per night: 2 of 5 · 1 entry in 1 night');
    expect(plain(settling('nap', [NAPS[0]!]).average!.text)).toBe('Put-down per day of naps: 2 of 5 · 1 entry in 1 day');
  });

  test('S-15.1 the words of each night, with the away nights named', () => {
    expect(texts(settling('night'))).toEqual(NIGHT_TEXTS);
  });

  test('S-15.1 the words of each day of naps never say away', () => {
    expect(texts(settling('nap'))).toEqual(NAP_TEXTS);
  });

  test('S-15.1 a night without a rating is a gap, not a 0; the others have the mean as their bar', () => {
    const vm = settling('night');
    expect(vm.columns.map((c) => c.parts)).toEqual([[2], [2], [4], [5], [3], [4], null]);
    expect(vm.columns.map((c) => c.day)).toEqual(DAYS.map((d) => d.day));
  });

  test('S-15.3 N-02 an away night without a rating is a gap that still says away', () => {
    const unrated = { ...NIGHTS[3]!, rating: null };
    const vm = settling('night', [unrated]);
    expect(vm.columns[2]!.parts).toBeNull();
    expect(plain(vm.columns[2]!.text)).toBe('no put-down logged, away from Home');
  });

  test('S-15.3 S-20 the table has each day with the words of its column, also where the night was away', () => {
    for (const which of ['night', 'nap'] as const) {
      const vm = settling(which);
      expect(vm.table.head).toEqual(['Day', 'Put-down']);
      expect(vm.table.rows.map((r) => plain(r[1]!))).toEqual(texts(vm));
      expect(vm.table.rows.map((r) => plain(r[0]!))).toEqual(['Thu, Dec 24', 'Fri, Dec 25', 'Sat, Dec 26', 'Sun, Dec 27', 'Mon, Dec 28', 'Tue, Dec 29', 'Wed, Dec 30']);
    }
  });

  test('S-15.1 with sleep but no rating the card says none logged, and draws gaps', () => {
    const rows = WEEK.map((r) => ({ ...r, rating: null }));
    expect(plain(settling('night', rows).average!.text)).toBe('Put-down per night: none logged');
    expect(plain(settling('nap', rows).average!.text)).toBe('Put-down per day of naps: none logged');
    expect(settling('nap', rows).columns.map((c) => c.parts)).toEqual(Array(7).fill(null));
  });
});

describe('S-16 Home and away, and by place', () => {
  test('S-16.1 nights: Home and Away with put-down, time to put down and whole night, and what is behind each', () => {
    const { compare } = places('night');
    expect(head(compare)).toEqual(['Put-down', 'To put down', 'Whole night’s sleep'.replace('’', "'")]);
    expect(grid(compare)).toEqual([
      ['Home', '2.4 | 4 nights (5 entries)', '11 min | 5 nights', '9 h 40 min | 3 nights (4 entries)'],
      ['Away', '4.3 | 3 nights', '23 min | 2 nights', '10 h 0 min | 2 nights'],
    ]);
  });

  test('S-16.1 nights by place, with a dash where there is nothing', () => {
    const { byPlace } = places('night');
    expect(head(byPlace)).toEqual(head(places('night').compare));
    expect(grid(byPlace)).toEqual([
      ['Home', '2.4 | 4 nights (5 entries)', '11 min | 5 nights', '9 h 40 min | 3 nights (4 entries)'],
      ['Blue Room', '4 | 2 nights', '23 min | 2 nights', '9 h 0 min | 1 night'],
      ['Maple Cottage', '5 | 1 night', '–', '11 h 0 min | 1 night'],
    ]);
  });

  test('S-16.1 naps: the third figure is the nap length, and the number behind each is in naps', () => {
    const { compare, byPlace } = places('nap');
    expect(head(compare)).toEqual(['Put-down', 'To put down', 'Nap length']);
    expect(grid(compare)).toEqual([
      ['Home', '2.6 | 5 naps', '11 min | 3 naps', '53 min | 3 naps'],
      ['Away', '3.2 | 5 naps', '10 min | 2 naps', '1 h 10 min | 3 naps'],
    ]);
    expect(grid(byPlace)).toEqual([
      ['Home', '2.6 | 5 naps', '11 min | 3 naps', '53 min | 3 naps'],
      ['Blue Room', '3.8 | 4 naps', '10 min | 2 naps', '1 h 30 min | 2 naps'],
      ['Maple Cottage', '1 | 1 nap', '–', '30 min | 1 nap'],
    ]);
  });

  test('S-16.2 a night left out for two places is said, for nights only', () => {
    expect(places('night').notes.map(plain)).toEqual(["Whole night's sleep leaves out 1 night with sleep at two places."]);
    expect(places('nap').notes).toEqual([]);
  });

  test('S-16.2 two such nights are said in the plural', () => {
    const again = [
      { ...NIGHTS[5]!, n: 800, start: '2026-12-24 20:00', end: '2026-12-25 00:00' },
      { ...NIGHTS[6]!, n: 801, start: '2026-12-25 01:00', end: '2026-12-25 06:00' },
    ];
    expect(places('night', [NIGHTS[5]!, NIGHTS[6]!, ...again]).notes.map(plain)).toEqual([
      "Whole night's sleep leaves out 2 nights with sleep at two places.",
    ]);
  });

  test('S-16.1 with no sleep both rows are dashes, no place is listed and nothing is compared', () => {
    for (const which of ['night', 'nap'] as const) {
      const got = places(which, []);
      expect(grid(got.compare)).toEqual([['Home', '–', '–', '–'], ['Away', '–', '–', '–']]);
      expect([got.byPlace.rows, got.sentence, got.notes]).toEqual([[], null, []]);
    }
  });

  test('S-16.1 with sleep only at Home, Away is dashes and nothing is compared', () => {
    const got = places('night', NIGHTS.filter((r) => r.place === HOME));
    expect(grid(got.compare)[1]).toEqual(['Away', '–', '–', '–']);
    expect(grid(got.byPlace).map((r) => r[0])).toEqual(['Home']);
    expect(got.sentence).toBeNull();
  });
});

describe('S-16.4 the sentence', () => {
  /** Naps with these put-downs, one a day each: Home at 9:00, away at 13:00. */
  const naps = (home: number[], away: number[]): PlacedSleep[] =>
    [...home.map((r, i) => [r, i, '09', HOME] as const), ...away.map((r, i) => [r, i, '13', BLUE] as const)].map(([rating, i, hour, place], n) => ({
      n: 900 + n,
      type: 'nap',
      start: `2026-12-${24 + i} ${hour}:00`,
      end: `2026-12-${24 + i} ${hour}:30`,
      rating,
      settle: null,
      place,
    }));
  const sentence = (home: number[], away: number[]) => {
    const s = places('nap', naps(home, away)).sentence;
    return s === null ? null : plain(s);
  };

  test('S-16.4 it names the difference, each side and its number of entries', () => {
    expect(plain(places('night').sentence!)).toBe('Away, put-down was 1.9 higher (4.3 from 3, Home 2.4 from 5).');
    expect(plain(places('nap').sentence!)).toBe('Away, put-down was 0.6 higher (3.2 from 5, Home 2.6 from 5).');
  });

  test('S-16.4 lower, and the same', () => {
    expect(sentence([4, 4, 4], [2, 2, 3])).toBe('Away, put-down was 1.7 lower (2.3 from 3, Home 4 from 3).');
    expect(sentence([3, 3, 3], [3, 3, 3])).toBe('Away, put-down was the same (3 from 3, Home 3 from 3).');
  });

  test('S-16.4 the difference is that of the two figures shown', () => {
    // 7/3 is shown as 2.3 and 11/4 as 2.8: 0.5, although the difference of the means is 0.42.
    expect(sentence([2, 2, 3], [2, 3, 3, 3])).toBe('Away, put-down was 0.5 higher (2.8 from 4, Home 2.3 from 3).');
  });

  test('S-16.4 it is the 3 entries on a side that count, also when they are of one night', () => {
    const piece = (n: number, start: string, end: string, rating: number, place: Where): PlacedSleep => ({ n, type: 'night', start, end, rating, settle: null, place });
    const rows = [
      piece(950, '2026-12-23 20:00', '2026-12-23 22:00', 1, HOME),
      piece(951, '2026-12-23 23:00', '2026-12-24 00:00', 1, HOME),
      piece(952, '2026-12-24 01:00', '2026-12-24 05:00', 1, HOME),
      piece(953, '2026-12-24 20:00', '2026-12-24 22:00', 3, BLUE),
      piece(954, '2026-12-24 23:00', '2026-12-25 00:00', 3, BLUE),
      piece(955, '2026-12-25 01:00', '2026-12-25 05:00', 3, BLUE),
    ];
    expect(plain(places('night', rows).sentence!)).toBe('Away, put-down was 2 higher (3 from 3, Home 1 from 3).');
  });

  test.each([
    ['2 at Home', [1, 1], [5, 5, 5]],
    ['2 away', [1, 1, 1], [5, 5]],
    ['none at Home', [], [5, 5, 5]],
  ])('S-16.4 no sentence with fewer than 3 on a side: %s', (_, home, away) => {
    expect(sentence(home, away)).toBeNull();
  });

  test('S-16.4 no words judge a place or a parent', () => {
    const judging = /better|worse|best|worst|harder|easier|good|bad|should|try |prefer|improv|problem|trouble|fault|blame/i;
    for (const which of ['night', 'nap'] as const) {
      for (const rows of [WEEK, naps([1, 1, 1], [5, 5, 5]), naps([5, 5, 5], [1, 1, 1])]) {
        const vm = settling(which, rows);
        const { about, ...said } = vm; // the scale is named as on the form
        expect(about).toBe('1 went down easily, 5 very hard');
        expect(JSON.stringify([said, places(which, rows)])).not.toMatch(judging);
      }
    }
  });

  test('S-15.1 S-16.4 F-15 the word "rating" is nowhere on screen', () => {
    for (const which of ['night', 'nap'] as const) {
      expect(JSON.stringify([settling(which), places(which)])).not.toMatch(/\brat(ed|ing|ings)\b/i);
    }
  });
});
