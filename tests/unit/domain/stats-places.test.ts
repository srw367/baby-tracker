// #292 piece 6b: sleep by location (S-16; S-19, S-22, D-05, D-10, D-11; design stats-and-charts.md 3.3, 4.7).
//
//   placeFigures(data, days, homeZone, places) = {
//     night: { home: Figures, away: Figures, places: (Figures & { name })[], twoPlaces },
//     nap:   { home: Figures, away: Figures, places: (Figures & { name })[] },
//   }
//   Figures = { putDown, settle, length }, each { mean | null, count, entries }.
//     mean: put-down 1 to 5; settle in minutes; length in ms.   count: nights, or naps.   entries: entries behind it.
//   places: Home first, then the places with the most sleeps of that kind, then by name. Only places with a sleep.
//   twoPlaces: finished, fully logged nights left out of the length because their sleep was at two places.
import { describe, expect, test } from 'vitest';
import { statsDays } from '../../../src/domain/stats/days';
import { placeFigures } from '../../../src/domain/stats/places';
import type { Entry, IanaZone, PlaceRecord } from '../../../src/domain/types';
import { SCHEMA_VERSION } from '../../../src/db/schema';
import { CHI, DAY, DEVICE_ID, HOUR, MIN, NY } from '../../fixtures/builders';
import { edt, est, sleep, statsData } from '../../fixtures/stats';
import { BLUE, HOME, MAPLE, NAPS, NIGHTS, type PlacedSleep, type Where } from '../../fixtures/stats-places';
import { generateSynthetic } from '../../support/synthetic-data';

interface Figure {
  mean: number | null;
  count: number;
  entries: number;
}
interface Figures {
  putDown: Figure;
  settle: Figure;
  length: Figure;
}
interface Of {
  home: Figures;
  away: Figures;
  places: (Figures & { name: string })[];
}
interface PlaceFigures {
  night: Of & { twoPlaces: number };
  nap: Of;
}

const record = (id: string, name: string, over: Partial<PlaceRecord> = {}): PlaceRecord => ({
  id: id as PlaceRecord['id'],
  name,
  schemaVersion: SCHEMA_VERSION,
  createdBy: DEVICE_ID,
  createdAt: est('2026-11-01 12:00'),
  updatedAt: est('2026-11-01 12:00'),
  rev: null,
  deleted: 0,
  dirty: 1,
  localSeq: 1,
  ...over,
});
const PLACES = [record('home', 'Home'), record(BLUE.placeId, BLUE.name), record(MAPLE.placeId, MAPLE.name)];
const NOW = est('2026-12-30 12:00');

interface Made {
  type: 'nap' | 'night';
  start: number;
  end: number | null;
  rating?: number | null;
  settle?: number | null;
  place?: Where;
  deleted?: 1;
}
let next = 1;
const made = ({ type, start, end, rating = null, settle = null, place = HOME, deleted }: Made, n = next++): Entry =>
  sleep(n, start, end, type, { details: { type, rating, settleMinutes: settle }, location: place, ...(deleted ? { deleted } : {}) });
const at = (wall: string) => est(wall);
const night = (start: string, end: string, over: Partial<Made> = {}) => made({ type: 'night', start: at(start), end: at(end), ...over });
const nap = (start: string, end: string, over: Partial<Made> = {}) => made({ type: 'nap', start: at(start), end: at(end), ...over });
const fixture = (rows: PlacedSleep[]) =>
  rows.map((r) => made({ ...r, start: at(r.start), end: r.end === null ? null : at(r.end) }, r.n));

type Opts = { from?: string; to?: string; now?: number; zone?: IanaZone; places?: PlaceRecord[] };
const figures = (entries: Entry[], { from = '2026-12-24', to = '2026-12-30', now = NOW, zone = NY, places = PLACES }: Opts = {}): PlaceFigures =>
  placeFigures(statsData(entries, { now }), statsDays(from, to, zone), zone, places);

const round = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 1000);
/** [mean, nights, entries] of a night figure; lengths in minutes. */
const of = (f: Figure, unit = 1): [number | null, number, number] => [round(f.mean === null ? null : f.mean / unit), f.count, f.entries];
const nightOf = (f: Figures) => ({ putDown: of(f.putDown), settle: of(f.settle), length: of(f.length, MIN) });
/** [mean, naps] of a nap figure. */
const short = (f: Figure, unit = 1): [number | null, number] => [round(f.mean === null ? null : f.mean / unit), f.count];
const napOf = (f: Figures) => ({ putDown: short(f.putDown), settle: short(f.settle), length: short(f.length, MIN) });
const names = (o: Of) => o.places.map((p) => p.name);

describe('S-16.1 the fixture week: Home, away and two places', () => {
  const got = () => figures(fixture([...NIGHTS, ...NAPS]));

  test('S-16.1 nights at Home: put-down, time to put down and whole night, with their nights and entries', () => {
    expect(nightOf(got().night.home)).toEqual({ putDown: [2.4, 4, 5], settle: [11.2, 5, 5], length: [580, 3, 4] });
  });

  test('S-16.1 nights away, both places together', () => {
    expect(nightOf(got().night.away)).toEqual({ putDown: [4.333, 3, 3], settle: [22.5, 2, 2], length: [600, 2, 2] });
  });

  test('S-16.1 nights per place, Home first, then the place with more sleeps', () => {
    const { night: n } = got();
    expect(names(n)).toEqual(['Home', 'Blue Room', 'Maple Cottage']);
    expect(nightOf(n.places[0]!)).toEqual(nightOf(n.home));
    expect(nightOf(n.places[1]!)).toEqual({ putDown: [4, 2, 2], settle: [22.5, 2, 2], length: [540, 1, 1] });
    expect(nightOf(n.places[2]!)).toEqual({ putDown: [5, 1, 1], settle: [null, 0, 0], length: [660, 1, 1] });
  });

  test('S-16.1 naps at Home and away, kept apart from nights', () => {
    const { nap: n } = got();
    expect(napOf(n.home)).toEqual({ putDown: [2.6, 5], settle: [10.667, 3], length: [53.333, 3] });
    expect(napOf(n.away)).toEqual({ putDown: [3.2, 5], settle: [10, 2], length: [70, 3] });
  });

  test('S-16.1 naps per place', () => {
    const { nap: n } = got();
    expect(names(n)).toEqual(['Home', 'Blue Room', 'Maple Cottage']);
    expect(napOf(n.places[1]!)).toEqual({ putDown: [3.75, 4], settle: [10, 2], length: [90, 2] });
    expect(napOf(n.places[2]!)).toEqual({ putDown: [1, 1], settle: [null, 0], length: [30, 1] });
  });

  test('S-16.1 places with as many sleeps are in the order of their names', () => {
    const got = figures([nap('2026-12-24 09:00', '2026-12-24 10:00', { place: MAPLE }), nap('2026-12-25 09:00', '2026-12-25 10:00', { place: BLUE })]);
    expect(names(got.nap)).toEqual(['Blue Room', 'Maple Cottage']);
  });

  test('S-16.1 to put down 0 minutes is a value, not a missing one', () => {
    const got = figures([nap('2026-12-24 09:00', '2026-12-24 10:00', { settle: 0 })]);
    expect(short(got.nap.home.settle)).toEqual([0, 1]);
  });
});

describe('S-16.2 one place, one row', () => {
  const renamed = { placeId: BLUE.placeId, name: 'Blue Rm' };
  const removedId = 'bbbbbbb3-3333-4333-8333-333333333333';
  const removed = { placeId: removedId, name: 'blue room' };
  const typed = { placeId: null, name: 'BLUE  ROOM' };
  const places = [...PLACES, record(removedId, 'blue room', { deleted: 1 })];

  test('S-16.2 a renamed, a removed and a typed place with the same name are one row, under the saved name', () => {
    const got = figures(
      [
        nap('2026-12-24 09:00', '2026-12-24 10:00', { place: renamed, rating: 1 }),
        nap('2026-12-25 09:00', '2026-12-25 10:00', { place: removed, rating: 2 }),
        nap('2026-12-26 09:00', '2026-12-26 10:00', { place: typed, rating: 3 }),
      ],
      { places },
    );
    expect(names(got.nap)).toEqual(['Blue Room']);
    expect(short(got.nap.places[0]!.putDown)).toEqual([2, 3]);
    expect(short(got.nap.away.putDown)).toEqual([2, 3]);
  });

  test('S-16.2 a place that is not saved is named as on its newest sleep', () => {
    const got = figures([
      nap('2026-12-24 09:00', '2026-12-24 10:00', { place: { placeId: null, name: 'aunt zz' } }),
      nap('2026-12-26 09:00', '2026-12-26 10:00', { place: { placeId: null, name: 'Aunt Zz' } }),
    ]);
    expect(names(got.nap)).toEqual(['Aunt Zz']);
  });

  test('S-16.2 a place typed with the name of Home is Home', () => {
    const got = figures([nap('2026-12-24 09:00', '2026-12-24 10:00', { place: { placeId: null, name: 'home' }, rating: 2 })]);
    expect(short(got.nap.home.putDown)).toEqual([2, 1]);
    expect(short(got.nap.away.putDown)).toEqual([null, 0]);
    expect(names(got.nap)).toEqual(['Home']);
  });

  test('S-16.2 a night at two places is in no night length, and is reported once', () => {
    const got = figures([
      night('2026-12-24 20:00', '2026-12-25 00:00', { place: BLUE, rating: 2 }),
      night('2026-12-25 01:00', '2026-12-25 06:00', { place: MAPLE, rating: 4 }),
      night('2026-12-25 06:10', '2026-12-25 06:30', { place: MAPLE }),
    ]);
    expect(got.night.twoPlaces).toBe(1);
    expect(of(got.night.away.length, MIN)).toEqual([null, 0, 0]);
    expect(got.night.places.map((p) => of(p.length, MIN))).toEqual([[null, 0, 0], [null, 0, 0]]);
    expect(of(got.night.away.putDown)).toEqual([3, 1, 2]);
  });

  test('S-16.2 one place spelled two ways in one night is not two places', () => {
    const got = figures([night('2026-12-24 20:00', '2026-12-25 00:00', { place: BLUE }), night('2026-12-25 01:00', '2026-12-25 06:00', { place: typed })]);
    expect(got.night.twoPlaces).toBe(0);
    expect(of(got.night.away.length, MIN)).toEqual([540, 1, 2]);
  });

  test('S-16.2 a partly logged night at two places is not reported: it was left out anyway', () => {
    const got = figures([night('2026-12-24 20:00', '2026-12-24 22:00', { place: BLUE }), night('2026-12-24 22:30', '2026-12-24 23:00', { place: MAPLE })]);
    expect(got.night.twoPlaces).toBe(0);
  });

  test('S-16.2 naps at two places that overlap are in no nap length; their put-downs count', () => {
    const got = figures([
      nap('2026-12-24 09:00', '2026-12-24 10:00', { place: BLUE, rating: 2 }),
      nap('2026-12-24 09:30', '2026-12-24 11:00', { rating: 4 }),
    ]);
    expect([got.nap.home.length.count, got.nap.away.length.count, got.nap.places.map((p) => p.length.count)]).toEqual([0, 0, [0, 0]]);
    expect([short(got.nap.home.putDown), short(got.nap.away.putDown)]).toEqual([[4, 1], [2, 1]]);
  });
});

describe('S-16.3 the whole night’s sleep', () => {
  const length = (got: PlaceFigures) => of(got.night.home.length, MIN);

  test('S-16.3 overlapping entries, as from two phones, count their minutes once', () => {
    const got = figures([night('2026-12-24 20:00', '2026-12-25 06:00'), night('2026-12-24 20:30', '2026-12-25 05:00')]);
    expect(length(got)).toEqual([600, 1, 2]);
  });

  test('S-16.3 a night is the sum of its pieces, without the time awake between them', () => {
    const got = figures([night('2026-12-24 20:00', '2026-12-24 23:00'), night('2026-12-25 02:00', '2026-12-25 03:00'), night('2026-12-25 05:00', '2026-12-25 07:00')]);
    expect(length(got)).toEqual([360, 1, 3]);
  });

  test.each([
    ['nothing from 4 PM to midnight', '2026-12-25 00:00', '2026-12-25 06:00'],
    ['nothing from midnight to 6 AM', '2026-12-24 19:00', '2026-12-25 00:00'],
    ['an evening piece that ends at 4 PM and one after midnight', '2026-12-25 00:30', '2026-12-25 04:00'],
  ])('S-16.3 S-19 a partly logged night is left out of the length: %s', (what, start, end) => {
    const entries = [night(start, end, { rating: 3 })];
    if (what.startsWith('an evening')) entries.push(night('2026-12-24 14:00', '2026-12-24 16:00'));
    const got = figures(entries);
    expect(length(got)).toEqual([null, 0, 0]);
    expect(got.night.home.putDown.count).toBe(1);
  });

  test('S-16.3 S-19 sleep of one minute on each side of midnight makes the night logged', () => {
    expect(length(figures([night('2026-12-24 23:59', '2026-12-25 00:01')]))).toEqual([2, 1, 1]);
  });

  test('S-16.3 a night sleep of no length makes no night logged and puts no 0 in the average', () => {
    const got = figures([night('2026-12-24 20:00', '2026-12-24 20:00', { rating: 2 }), night('2026-12-25 01:00', '2026-12-25 05:00')]);
    expect(length(got)).toEqual([null, 0, 0]);
    expect(of(got.night.home.putDown)).toEqual([2, 1, 1]);
  });

  test('S-16.3 tonight is left out until noon of its morning', () => {
    const entries = [night('2026-12-29 20:00', '2026-12-30 06:00', { rating: 3 })];
    expect(length(figures(entries, { now: at('2026-12-30 11:59') }))).toEqual([null, 0, 0]);
    expect(length(figures(entries, { now: at('2026-12-30 12:00') }))).toEqual([600, 1, 1]);
    expect(figures(entries, { now: at('2026-12-30 11:59') }).night.home.putDown.count).toBe(1);
  });

  test('S-16.3 this evening’s sleep belongs to tomorrow: it is in no figure of today', () => {
    const got = figures([night('2026-12-30 19:00', '2026-12-30 20:00', { rating: 5, settle: 30 })], { now: at('2026-12-30 22:00') });
    expect(nightOf(got.night.home)).toEqual({ putDown: [null, 0, 0], settle: [null, 0, 0], length: [null, 0, 0] });
  });

  test('S-16.3 a night with a sleep still running is not finished', () => {
    const running = made({ type: 'night', start: at('2026-12-29 20:00'), end: null });
    expect(length(figures([running], { now: at('2026-12-30 12:30') }))).toEqual([null, 0, 0]);
  });

  test('S-16.3 the night of the eve of the range is the first night; the next evening’s is not in it', () => {
    const got = figures([night('2026-12-23 20:00', '2026-12-24 06:00'), night('2026-12-22 20:00', '2026-12-23 06:00')]);
    expect(length(got)).toEqual([600, 1, 1]);
  });

  test('S-16.3 D-10 TZ-04 the night the clocks go forward is 9 h from 8 PM to 6 AM', () => {
    const got = figures([made({ type: 'night', start: est('2027-03-13 20:00'), end: edt('2027-03-14 06:00') })], {
      from: '2027-03-13', to: '2027-03-19', now: edt('2027-03-19 12:00'),
    });
    expect(length(got)).toEqual([540, 1, 1]);
  });

  test('S-16.3 D-10 TZ-04 the night the clocks go back is 11 h from 8 PM to 6 AM', () => {
    const got = figures([made({ type: 'night', start: edt('2027-11-06 20:00'), end: est('2027-11-07 06:00') })], {
      from: '2027-11-06', to: '2027-11-12', now: est('2027-11-12 12:00'),
    });
    expect(length(got)).toEqual([660, 1, 1]);
  });

  test('S-16.3 D-11 midnight and 4 PM are those of the home zone', () => {
    // 23:30 to 00:30 in New York is 22:30 to 23:30 in Chicago: logged both sides of midnight only in New York.
    const entries = [night('2026-12-24 23:30', '2026-12-25 00:30')];
    expect(length(figures(entries))).toEqual([60, 1, 1]);
    expect(length(figures(entries, { zone: CHI }))).toEqual([null, 0, 0]);
  });
});

describe('S-16 naps that overlap or only touch', () => {
  const homeLength = (got: PlaceFigures) => short(got.nap.home.length, MIN);

  test('S-16.1 a nap that only touches a pair at two places has its own length, after the pair or before it', () => {
    const pair = [nap('2026-12-24 10:00', '2026-12-24 11:00'), nap('2026-12-24 10:30', '2026-12-24 11:30', { place: BLUE })];
    const after = figures([...pair, nap('2026-12-24 11:30', '2026-12-24 12:00')]);
    expect([homeLength(after), after.nap.home.length.entries]).toEqual([[30, 1], 1]);
    const before = figures([nap('2026-12-24 09:30', '2026-12-24 10:00'), ...pair]);
    expect([homeLength(before), before.nap.home.length.entries]).toEqual([[30, 1], 1]);
    expect(short(before.nap.away.length, MIN)).toEqual([null, 0]);
  });

  test('S-16.1 naps at two places that touch are two naps, each with its length', () => {
    const got = figures([nap('2026-12-24 10:00', '2026-12-24 11:00'), nap('2026-12-24 11:00', '2026-12-24 11:45', { place: BLUE })]);
    expect([homeLength(got), short(got.nap.away.length, MIN)]).toEqual([[60, 1], [45, 1]]);
  });

  test('S-16.1 naps at one place that touch are one nap', () => {
    const got = figures([nap('2026-12-24 10:00', '2026-12-24 11:00'), nap('2026-12-24 11:00', '2026-12-24 12:00')]);
    expect([homeLength(got), got.nap.home.length.entries]).toEqual([[120, 1], 2]);
  });

  test('S-16.1 a nap inside a longer nap adds nothing and does not cut it short', () => {
    const got = figures([nap('2026-12-24 10:00', '2026-12-24 12:00'), nap('2026-12-24 10:30', '2026-12-24 11:00')]);
    expect([homeLength(got), got.nap.home.length.entries]).toEqual([[120, 1], 2]);
  });

  test('S-16.1 a nap from before the range keeps its day: one in the range that overlaps it is part of it', () => {
    const got = figures([nap('2026-12-23 23:00', '2026-12-24 01:00'), nap('2026-12-24 00:30', '2026-12-24 02:00', { rating: 2 })]);
    expect(homeLength(got)).toEqual([null, 0]);
    expect(short(got.nap.home.putDown)).toEqual([2, 1]);
  });
});

describe('S-16.2 which saved place names a row', () => {
  const OTHER = 'bbbbbbb4-4444-4444-8444-444444444444';
  const typed = { placeId: null, name: 'BLUE  ROOM' };

  test('S-16.2 D-05 a removed place with an equal name, though older, names no row', () => {
    const places = [record('home', 'Home'), record(OTHER, 'blue room', { deleted: 1, createdAt: est('2026-10-01 12:00') }), record(BLUE.placeId, BLUE.name)];
    expect(names(figures([nap('2026-12-24 09:00', '2026-12-24 10:00', { place: typed })], { places }).nap)).toEqual(['Blue Room']);
  });

  test('S-16.2 of two saved places with an equal name, the older names the row', () => {
    const places = [record('home', 'Home'), record(BLUE.placeId, BLUE.name), record(OTHER, 'blue room', { createdAt: est('2026-10-01 12:00') })];
    expect(names(figures([nap('2026-12-24 09:00', '2026-12-24 10:00', { place: BLUE })], { places }).nap)).toEqual(['blue room']);
  });
});

describe('S-16.3 the hours that make a night logged', () => {
  const length = (got: PlaceFigures) => of(got.night.home.length, MIN);

  test('S-16.3 S-19 the evening is from 4 PM: a piece from 4 to 5 PM is one', () => {
    expect(length(figures([night('2026-12-24 16:00', '2026-12-24 17:00'), night('2026-12-25 01:00', '2026-12-25 05:00')]))).toEqual([300, 1, 2]);
  });

  test('S-16.3 S-19 the morning is until 6 AM: a piece from 5:30 is in it, one from 6 is not', () => {
    const evening = night('2026-12-24 20:00', '2026-12-24 23:00');
    expect(length(figures([evening, night('2026-12-25 05:30', '2026-12-25 07:00')]))).toEqual([270, 1, 2]);
    expect(length(figures([evening, night('2026-12-25 06:00', '2026-12-25 08:00')]))).toEqual([null, 0, 0]);
  });

  test('S-16.3 a finished night with a later sleep of it still running is not finished', () => {
    const running = made({ type: 'night', start: at('2026-12-30 05:30'), end: null });
    const got = figures([night('2026-12-29 20:00', '2026-12-30 05:00'), running], { now: at('2026-12-30 12:30') });
    expect(length(got)).toEqual([null, 0, 0]);
  });
});

describe('S-16, S-22, D-05 what takes no part', () => {
  const nothing = { putDown: [null, 0], settle: [null, 0], length: [null, 0] };

  test('S-16.1 with no sleep every figure is empty and no place is listed', () => {
    const got = figures([]);
    for (const o of [got.night, got.nap]) {
      expect([napOf(o.home), napOf(o.away), o.places]).toEqual([nothing, nothing, []]);
    }
    expect(got.night.twoPlaces).toBe(0);
  });

  test('S-16.1 with sleep only at Home, Away is empty and Home is the one place', () => {
    const got = figures([night('2026-12-24 20:00', '2026-12-25 06:00', { rating: 2 })]);
    expect(nightOf(got.night.away)).toEqual({ putDown: [null, 0, 0], settle: [null, 0, 0], length: [null, 0, 0] });
    expect(names(got.night)).toEqual(['Home']);
    expect([names(got.nap), napOf(got.nap.home)]).toEqual([[], nothing]);
  });

  test('S-16.1 D-05 deleted, forgotten and other entries are in no figure', () => {
    const got = figures([
      night('2026-12-24 20:00', '2026-12-25 06:00', { rating: 5, settle: 9, place: BLUE, deleted: 1 }),
      made({ type: 'night', start: at('2026-12-28 20:00'), end: null, rating: 5, settle: 9, place: BLUE }),
      sleep(next++, at('2026-12-26 13:00'), at('2026-12-26 14:00'), 'other', { location: BLUE }),
      nap('2026-12-23 09:00', '2026-12-23 10:00', { rating: 5, place: BLUE }),
    ]);
    for (const o of [got.night, got.nap]) expect([napOf(o.away), o.places]).toEqual([nothing, []]);
  });

  test('S-16.1 two phones that logged the same nap make one nap of it', () => {
    const got = figures([
      nap('2026-12-24 09:00', '2026-12-24 10:00', { rating: 2 }),
      nap('2026-12-24 09:10', '2026-12-24 10:10', { rating: 2 }),
    ]);
    expect(napOf(got.nap.home)).toMatchObject({ putDown: [2, 2], length: [70, 1] });
  });
});

test('S-08.1 sleep by location over 92 days of a large log takes under 200 ms (best of 5)', () => {
  const end = NOW;
  const { entries, places } = generateSynthetic(end);
  const inRange = entries.filter((e) => e.start >= end - 95 * DAY && e.start <= end - HOUR);
  expect(inRange.filter((e) => e.kind === 'sleep').length).toBeGreaterThan(300);
  const data = statsData(inRange as Entry[], { now: end });
  const days = statsDays('2026-09-30', '2026-12-30', NY);
  expect(days).toHaveLength(92);
  let best = Infinity;
  for (let i = 0; i < 5; i++) {
    const t0 = performance.now();
    placeFigures(data, days, NY, places);
    best = Math.min(best, performance.now() - t0);
  }
  expect(best).toBeLessThan(200);
});

