// Home-zone calendar days (design 3.1 rules 5-6, 3.2, 3.4; ADR 0007; decision 12
// in docs/decision-log.md: sleep across midnight is split at HOME-zone midnight).
// D-10 (durations from UTC, DST), D-11 (day bucketing in the home zone only).
// Expected instants are hand-calculated; see the comment beside each. These tests
// must give the same answers whatever the host zone is (npm run test:tz).
import { describe, expect, test } from 'vitest';
import { addDays, dayBounds, dayKeyOf, overlapMs, splitByDay } from '../../../src/time/days';

const at = (iso: string): number => Date.parse(iso);
const HOUR = 3_600_000;
const MIN = 60_000;
const NY = 'America/New_York';
const CHI = 'America/Chicago';
const LA = 'America/Los_Angeles';
const IST = 'Asia/Kolkata';
const SYD = 'Australia/Sydney';
const HAVANA = 'America/Havana';

describe('D-11 dayKeyOf', () => {
  test('D-11 dayKeyOf: the last ms of 14 January and the first ms of 15 January in New York (05:00Z is local midnight)', () => {
    expect(dayKeyOf(at('2027-01-15T05:00:00.000Z') - 1, NY)).toBe('2027-01-14'); // 23:59:59.999 EST
    expect(dayKeyOf(at('2027-01-15T05:00:00.000Z'), NY)).toBe('2027-01-15'); // 00:00:00.000 EST
  });

  test('D-11.2 dayKeyOf re-buckets by home zone: 04:30Z on 15 Jan is 14 Jan in both New York (23:30) and Los Angeles (20:30)', () => {
    const t = at('2027-01-15T04:30:00Z');
    expect(dayKeyOf(t, NY)).toBe('2027-01-14');
    expect(dayKeyOf(t, LA)).toBe('2027-01-14');
  });

  test('D-11.2 dayKeyOf re-buckets by home zone: 06:30Z on 15 Jan is 15 Jan in New York (01:30) but 14 Jan in Los Angeles (22:30)', () => {
    const t = at('2027-01-15T06:30:00Z');
    expect(dayKeyOf(t, NY)).toBe('2027-01-15');
    expect(dayKeyOf(t, LA)).toBe('2027-01-14');
  });

  test('D-11.1 dayKeyOf uses the given home zone, not the host zone: 2027-01-15T19:00Z is 15 Jan in New York (14:00) and 16 Jan in Kolkata (00:30)', () => {
    const t = at('2027-01-15T19:00:00Z');
    expect(dayKeyOf(t, NY)).toBe('2027-01-15');
    expect(dayKeyOf(t, IST)).toBe('2027-01-16');
    expect(dayKeyOf(t, 'UTC')).toBe('2027-01-15');
  });

  test('D-11 dayKeyOf is zero-padded YYYY-MM-DD', () => {
    expect(dayKeyOf(at('2027-03-05T12:00:00Z'), NY)).toBe('2027-03-05');
    expect(dayKeyOf(at('2027-12-31T12:00:00Z'), NY)).toBe('2027-12-31');
  });

  test('D-11 dayKeyOf: year boundary (2027-01-01T04:59:59.999Z is still 31 Dec 2026 in New York)', () => {
    expect(dayKeyOf(at('2027-01-01T04:59:59.999Z'), NY)).toBe('2026-12-31');
    expect(dayKeyOf(at('2027-01-01T05:00:00.000Z'), NY)).toBe('2027-01-01');
  });

  test('D-10 dayKeyOf around the 2027 spring-forward day: it starts at 05:00Z and ends at 04:00Z the next day (23 h)', () => {
    expect(dayKeyOf(at('2027-03-14T04:59:59.999Z'), NY)).toBe('2027-03-13'); // 23:59:59.999 EST
    expect(dayKeyOf(at('2027-03-14T05:00:00.000Z'), NY)).toBe('2027-03-14'); // 00:00 EST
    expect(dayKeyOf(at('2027-03-15T03:59:59.999Z'), NY)).toBe('2027-03-14'); // 23:59:59.999 EDT
    expect(dayKeyOf(at('2027-03-15T04:00:00.000Z'), NY)).toBe('2027-03-15'); // 00:00 EDT
  });

  test('D-10 dayKeyOf around the 2027 fall-back day: it starts at 04:00Z and ends at 05:00Z the next day (25 h)', () => {
    expect(dayKeyOf(at('2027-11-07T03:59:59.999Z'), NY)).toBe('2027-11-06'); // 23:59:59.999 EDT
    expect(dayKeyOf(at('2027-11-07T04:00:00.000Z'), NY)).toBe('2027-11-07'); // 00:00 EDT
    expect(dayKeyOf(at('2027-11-08T04:59:59.999Z'), NY)).toBe('2027-11-07'); // 23:59:59.999 EST
    expect(dayKeyOf(at('2027-11-08T05:00:00.000Z'), NY)).toBe('2027-11-08'); // 00:00 EST
  });

  test('D-10 dayKeyOf: both 1:30 AM instants of the repeated hour are on 2027-11-07', () => {
    expect(dayKeyOf(at('2027-11-07T05:30:00Z'), NY)).toBe('2027-11-07'); // 01:30 EDT
    expect(dayKeyOf(at('2027-11-07T06:30:00Z'), NY)).toBe('2027-11-07'); // 01:30 EST
  });

  test('D-10 dayKeyOf in a zone whose spring gap is at midnight (Havana, gap 00:00 -> 01:00 at 05:00Z on 2027-03-14)', () => {
    expect(dayKeyOf(at('2027-03-14T04:59:59.999Z'), HAVANA)).toBe('2027-03-13'); // 23:59:59.999 CST
    expect(dayKeyOf(at('2027-03-14T05:00:00.000Z'), HAVANA)).toBe('2027-03-14'); // 01:00 CDT
  });
});

describe('D-11 dayBounds', () => {
  const b = (day: string, zone: string) => {
    const x = dayBounds(day, zone);
    return [new Date(x.start).toISOString(), new Date(x.end).toISOString()];
  };

  test.each([
    // design 3.4 table (New York)
    ['2027-03-13 (24 h)', '2027-03-13', NY, '2027-03-13T05:00:00.000Z', '2027-03-14T05:00:00.000Z', 24],
    ['2027-03-14 spring forward (23 h)', '2027-03-14', NY, '2027-03-14T05:00:00.000Z', '2027-03-15T04:00:00.000Z', 23],
    ['2027-11-06 (24 h)', '2027-11-06', NY, '2027-11-06T04:00:00.000Z', '2027-11-07T04:00:00.000Z', 24],
    ['2027-11-07 fall back (25 h)', '2027-11-07', NY, '2027-11-07T04:00:00.000Z', '2027-11-08T05:00:00.000Z', 25],
    // 2026: spring forward 8 March, fall back 1 November
    ['2026-03-08 spring forward (23 h)', '2026-03-08', NY, '2026-03-08T05:00:00.000Z', '2026-03-09T04:00:00.000Z', 23],
    ['2026-11-01 fall back (25 h)', '2026-11-01', NY, '2026-11-01T04:00:00.000Z', '2026-11-02T05:00:00.000Z', 25],
    // plain winter day
    ['2027-01-15 in New York (24 h)', '2027-01-15', NY, '2027-01-15T05:00:00.000Z', '2027-01-16T05:00:00.000Z', 24],
    // other zones: the home zone is the argument, never the host zone
    ['2027-01-15 in UTC', '2027-01-15', 'UTC', '2027-01-15T00:00:00.000Z', '2027-01-16T00:00:00.000Z', 24],
    ['2027-01-15 in Kolkata (+05:30)', '2027-01-15', IST, '2027-01-14T18:30:00.000Z', '2027-01-15T18:30:00.000Z', 24],
    ['2027-01-15 in Los Angeles (-08:00)', '2027-01-15', LA, '2027-01-15T08:00:00.000Z', '2027-01-16T08:00:00.000Z', 24],
    // Chicago: 2:00 CST = 08:00Z. Day starts 00:00 CST = 06:00Z, ends 00:00 CDT = 05:00Z (23 h).
    ['2027-03-14 in Chicago (23 h)', '2027-03-14', CHI, '2027-03-14T06:00:00.000Z', '2027-03-15T05:00:00.000Z', 23],
    // Chicago fall back: starts 00:00 CDT = 05:00Z, ends 00:00 CST = 06:00Z next day (25 h).
    ['2027-11-07 in Chicago (25 h)', '2027-11-07', CHI, '2027-11-07T05:00:00.000Z', '2027-11-08T06:00:00.000Z', 25],
    // Sydney fall back 4 April: starts 00:00 AEDT (+11) = 13:00Z on 3 Apr, ends 00:00 AEST (+10) = 14:00Z on 4 Apr.
    ['2027-04-04 in Sydney (25 h)', '2027-04-04', SYD, '2027-04-03T13:00:00.000Z', '2027-04-04T14:00:00.000Z', 25],
    // Sydney spring forward 3 Oct: starts 00:00 AEST (+10) = 14:00Z on 2 Oct, ends 00:00 AEDT (+11) = 13:00Z on 3 Oct.
    ['2027-10-03 in Sydney (23 h)', '2027-10-03', SYD, '2027-10-02T14:00:00.000Z', '2027-10-03T13:00:00.000Z', 23],
  ])('D-10 dayBounds: %s', (_label, day, zone, start, end, hours) => {
    expect(b(day, zone)).toEqual([start, end]);
    const x = dayBounds(day, zone);
    expect(x.end - x.start).toBe(hours * HOUR);
  });

  test('D-11 dayBounds when 00:00 does not exist (Havana 2027-03-14): the day starts at the first instant after the gap, 05:00Z', () => {
    // 00:00 CST (-5) = 05:00Z jumps to 01:00 CDT (-4). Day 03-13: 05:00Z on 13th -> 05:00Z on 14th (24 h).
    // Day 03-14 starts at 05:00Z (01:00 CDT) and ends at 00:00 CDT on the 15th = 04:00Z (23 h).
    expect(b('2027-03-13', HAVANA)).toEqual(['2027-03-13T05:00:00.000Z', '2027-03-14T05:00:00.000Z']);
    expect(b('2027-03-14', HAVANA)).toEqual(['2027-03-14T05:00:00.000Z', '2027-03-15T04:00:00.000Z']);
  });

  test('D-11 dayBounds is half-open: the start belongs to the day and the end to the next day', () => {
    const x = dayBounds('2027-01-15', NY);
    expect(dayKeyOf(x.start, NY)).toBe('2027-01-15');
    expect(dayKeyOf(x.end - 1, NY)).toBe('2027-01-15');
    expect(dayKeyOf(x.end, NY)).toBe('2027-01-16');
    expect(dayKeyOf(x.start - 1, NY)).toBe('2027-01-14');
  });

  test.each([
    ['America/New_York', NY],
    ['UTC', 'UTC'],
    ['Asia/Kolkata', IST],
    ['America/Los_Angeles', LA],
    ['Australia/Sydney', SYD],
    ['America/Havana (midnight gap)', HAVANA],
  ])('D-10.4 days are contiguous with no gap or overlap for every day of 2027 in %s', (_label, zone) => {
    let day = '2027-01-01';
    for (let i = 0; i < 365; i++) {
      const next = addDays(day, 1);
      const cur = dayBounds(day, zone);
      expect(cur.end).toBe(dayBounds(next, zone).start);
      expect(cur.end).toBeGreaterThan(cur.start);
      expect(dayKeyOf(cur.start, zone)).toBe(day);
      expect(dayKeyOf(cur.end - 1, zone)).toBe(day);
      day = next;
    }
    expect(day).toBe('2028-01-01');
  });

  test('D-10.4 in New York every day of 2027 is 24 h long except 23 h on 14 March and 25 h on 7 November', () => {
    let day = '2027-01-01';
    let total = 0;
    for (let i = 0; i < 365; i++) {
      const x = dayBounds(day, NY);
      const expected = day === '2027-03-14' ? 23 : day === '2027-11-07' ? 25 : 24;
      expect(x.end - x.start, day).toBe(expected * HOUR);
      total += x.end - x.start;
      day = addDays(day, 1);
    }
    // 365 days: 363 x 24 h + 23 h + 25 h = 8760 h, i.e. the year has exactly 365 x 24 h.
    expect(total).toBe(365 * 24 * HOUR);
  });

  test('D-10.4 in New York every day of 2026 is 24 h long except 23 h on 8 March and 25 h on 1 November', () => {
    let day = '2026-01-01';
    for (let i = 0; i < 365; i++) {
      const x = dayBounds(day, NY);
      const expected = day === '2026-03-08' ? 23 : day === '2026-11-01' ? 25 : 24;
      expect(x.end - x.start, day).toBe(expected * HOUR);
      day = addDays(day, 1);
    }
  });
});

describe('D-11 addDays (calendar arithmetic, no zone)', () => {
  test.each([
    ['2027-01-15', 1, '2027-01-16'],
    ['2027-01-31', 1, '2027-02-01'],
    ['2027-02-28', 1, '2027-03-01'], // 2027 is not a leap year
    ['2028-02-28', 1, '2028-02-29'], // 2028 is
    ['2028-02-29', 1, '2028-03-01'],
    ['2027-12-31', 1, '2028-01-01'],
    ['2027-01-01', -1, '2026-12-31'],
    ['2027-03-01', -1, '2027-02-28'],
    ['2027-01-15', 0, '2027-01-15'],
    ['2027-01-01', 365, '2028-01-01'],
    ['2027-01-01', 400, '2028-02-05'], // 365 -> 2028-01-01, +35 -> 5 February
    ['2027-01-01', -30, '2026-12-02'],
    ['2027-03-14', 1, '2027-03-15'], // a DST day is still one calendar day
    ['2027-11-07', 1, '2027-11-08'],
    ['2027-03-13', 2, '2027-03-15'],
  ])('D-11 addDays(%s, %i) = %s', (day, n, expected) => {
    expect(addDays(day, n)).toBe(expected);
  });
});

describe('D-10 overlapMs (half-open [start, end))', () => {
  test('D-10 overlapMs of two partly overlapping ranges is the shared length', () => {
    expect(overlapMs({ start: 0, end: 10 * HOUR }, { start: 5 * HOUR, end: 15 * HOUR })).toBe(5 * HOUR);
  });

  test('D-10 overlapMs is symmetric', () => {
    const a = { start: 0, end: 10 * HOUR };
    const b = { start: 5 * HOUR, end: 15 * HOUR };
    expect(overlapMs(b, a)).toBe(overlapMs(a, b));
  });

  test('D-10 overlapMs of disjoint ranges is 0, never negative', () => {
    expect(overlapMs({ start: 0, end: 1 * HOUR }, { start: 5 * HOUR, end: 6 * HOUR })).toBe(0);
  });

  test('D-10 overlapMs of ranges that only touch (end = start) is 0', () => {
    expect(overlapMs({ start: 0, end: 10 * HOUR }, { start: 10 * HOUR, end: 20 * HOUR })).toBe(0);
  });

  test('D-10 overlapMs of a range inside another is the inner length', () => {
    expect(overlapMs({ start: 0, end: 24 * HOUR }, { start: 3 * HOUR, end: 3 * HOUR + 20 * MIN })).toBe(20 * MIN);
  });

  test('D-10 overlapMs of identical ranges is their length', () => {
    expect(overlapMs({ start: 7 * HOUR, end: 9 * HOUR }, { start: 7 * HOUR, end: 9 * HOUR })).toBe(2 * HOUR);
  });

  test('D-10 overlapMs of a zero-length range is 0', () => {
    expect(overlapMs({ start: 5 * HOUR, end: 5 * HOUR }, { start: 0, end: 10 * HOUR })).toBe(0);
  });

  test('D-10 overlapMs of a spring night with the 23 h day 2027-03-14 is 5 h (05:00Z-10:00Z of 03:00Z-10:00Z)', () => {
    const night = { start: at('2027-03-14T03:00:00Z'), end: at('2027-03-14T10:00:00Z') };
    expect(overlapMs(night, dayBounds('2027-03-14', NY))).toBe(5 * HOUR);
    expect(overlapMs(night, dayBounds('2027-03-13', NY))).toBe(2 * HOUR);
  });
});

describe('D-10 splitByDay (cut at home-zone midnight; decision 12)', () => {
  const iso = (t: number) => new Date(t).toISOString();
  const parts = (start: string, end: string, zone: string) =>
    splitByDay({ start: at(start), end: at(end) }, zone).map((p) => ({ day: p.day, start: iso(p.start), end: iso(p.end) }));

  test('D-10 splitByDay: an interval inside one home day is one part', () => {
    // 2027-01-15T15:00Z-17:00Z = 10:00-12:00 EST
    expect(parts('2027-01-15T15:00:00Z', '2027-01-15T17:00:00Z', NY)).toEqual([
      { day: '2027-01-15', start: '2027-01-15T15:00:00.000Z', end: '2027-01-15T17:00:00.000Z' },
    ]);
  });

  test('D-10 splitByDay: TZ-02 midnight variant 04:30Z-06:30Z is 30 min on 14 Jan and 90 min on 15 Jan', () => {
    // 04:30Z = 23:30 EST on the 14th; midnight is 05:00Z; 06:30Z = 01:30 EST on the 15th.
    const p = parts('2027-01-15T04:30:00Z', '2027-01-15T06:30:00Z', NY);
    expect(p).toEqual([
      { day: '2027-01-14', start: '2027-01-15T04:30:00.000Z', end: '2027-01-15T05:00:00.000Z' },
      { day: '2027-01-15', start: '2027-01-15T05:00:00.000Z', end: '2027-01-15T06:30:00.000Z' },
    ]);
  });

  test('D-10 splitByDay: the same interval in a Los Angeles home zone does not cross midnight (20:30-22:30 PST on 14 Jan)', () => {
    expect(parts('2027-01-15T04:30:00Z', '2027-01-15T06:30:00Z', LA)).toEqual([
      { day: '2027-01-14', start: '2027-01-15T04:30:00.000Z', end: '2027-01-15T06:30:00.000Z' },
    ]);
  });

  test('D-10 splitByDay: the same interval in a Kolkata home zone is inside 15 Jan (10:00-12:00 IST)', () => {
    expect(parts('2027-01-15T04:30:00Z', '2027-01-15T06:30:00Z', IST)).toEqual([
      { day: '2027-01-15', start: '2027-01-15T04:30:00.000Z', end: '2027-01-15T06:30:00.000Z' },
    ]);
  });

  test('D-10 splitByDay: TZ-04 spring night 03:00Z-10:00Z is 2 h on 13 Mar and 5 h on 14 Mar (sum 7 h)', () => {
    // 22:00 EST on the 13th to 06:00 EDT on the 14th. Midnight EST = 05:00Z.
    const p = parts('2027-03-14T03:00:00Z', '2027-03-14T10:00:00Z', NY);
    expect(p).toEqual([
      { day: '2027-03-13', start: '2027-03-14T03:00:00.000Z', end: '2027-03-14T05:00:00.000Z' },
      { day: '2027-03-14', start: '2027-03-14T05:00:00.000Z', end: '2027-03-14T10:00:00.000Z' },
    ]);
  });

  test('D-10 splitByDay: TZ-04 fall night 02:00Z-11:00Z is 2 h on 6 Nov and 7 h on 7 Nov (sum 9 h)', () => {
    // 22:00 EDT on the 6th to 06:00 EST on the 7th. Midnight EDT = 04:00Z.
    const p = parts('2027-11-07T02:00:00Z', '2027-11-07T11:00:00Z', NY);
    expect(p).toEqual([
      { day: '2027-11-06', start: '2027-11-07T02:00:00.000Z', end: '2027-11-07T04:00:00.000Z' },
      { day: '2027-11-07', start: '2027-11-07T04:00:00.000Z', end: '2027-11-07T11:00:00.000Z' },
    ]);
  });

  test('D-10 splitByDay: an interval over the whole 23 h day gives three parts: 9 h, 23 h, 6 h (38 h in all)', () => {
    // 2027-03-13T20:00Z (15:00 EST on the 13th) to 2027-03-15T10:00Z (06:00 EDT on the 15th).
    // 13th: 20:00Z -> 05:00Z = 9 h; 14th: 05:00Z -> 04:00Z next day = 23 h; 15th: 04:00Z -> 10:00Z = 6 h.
    const p = parts('2027-03-13T20:00:00Z', '2027-03-15T10:00:00Z', NY);
    expect(p).toEqual([
      { day: '2027-03-13', start: '2027-03-13T20:00:00.000Z', end: '2027-03-14T05:00:00.000Z' },
      { day: '2027-03-14', start: '2027-03-14T05:00:00.000Z', end: '2027-03-15T04:00:00.000Z' },
      { day: '2027-03-15', start: '2027-03-15T04:00:00.000Z', end: '2027-03-15T10:00:00.000Z' },
    ]);
  });

  test('D-10 splitByDay: an interval that ends exactly at midnight has no empty part on the next day', () => {
    // 02:00Z-05:00Z on 2027-01-15 is 21:00 EST to 00:00 EST (14th).
    expect(parts('2027-01-15T02:00:00Z', '2027-01-15T05:00:00Z', NY)).toEqual([
      { day: '2027-01-14', start: '2027-01-15T02:00:00.000Z', end: '2027-01-15T05:00:00.000Z' },
    ]);
  });

  test('D-10 splitByDay: an interval that starts exactly at midnight has no empty part on the previous day', () => {
    expect(parts('2027-01-15T05:00:00Z', '2027-01-15T07:00:00Z', NY)).toEqual([
      { day: '2027-01-15', start: '2027-01-15T05:00:00.000Z', end: '2027-01-15T07:00:00.000Z' },
    ]);
  });

  test.each([
    ['spring night', '2027-03-14T03:00:00Z', '2027-03-14T10:00:00Z', 7],
    ['fall night', '2027-11-07T02:00:00Z', '2027-11-07T11:00:00Z', 9],
    ['2026 spring night', '2026-03-08T03:00:00Z', '2026-03-08T10:00:00Z', 7],
    ['2026 fall night', '2026-11-01T02:00:00Z', '2026-11-01T11:00:00Z', 9],
    ['three-day span over spring forward', '2027-03-13T20:00:00Z', '2027-03-15T10:00:00Z', 38],
    ['24 h from 18:00 EST', '2027-01-15T23:00:00Z', '2027-01-16T23:00:00Z', 24],
  ])('D-10 splitByDay: %s parts are contiguous, ascending by day, and sum to the whole (%i h)', (_label, s, e, hours) => {
    const p = splitByDay({ start: at(s), end: at(e) }, NY);
    expect(p.length).toBeGreaterThanOrEqual(1);
    expect(p[0]!.start).toBe(at(s));
    expect(p[p.length - 1]!.end).toBe(at(e));
    let sum = 0;
    for (let i = 0; i < p.length; i++) {
      const part = p[i]!;
      expect(part.end).toBeGreaterThan(part.start);
      sum += part.end - part.start;
      if (i > 0) {
        expect(part.start).toBe(p[i - 1]!.end); // no gap and no overlap
        expect(part.day).toBe(addDays(p[i - 1]!.day, 1));
      }
      // each part lies inside its own home day
      const bounds = dayBounds(part.day, NY);
      expect(part.start).toBeGreaterThanOrEqual(bounds.start);
      expect(part.end).toBeLessThanOrEqual(bounds.end);
    }
    expect(sum).toBe(hours * HOUR);
  });

  test('D-10 splitByDay: each part equals overlapMs of the interval with that day', () => {
    const interval = { start: at('2027-11-07T02:00:00Z'), end: at('2027-11-07T11:00:00Z') };
    for (const p of splitByDay(interval, NY)) {
      expect(p.end - p.start).toBe(overlapMs(interval, dayBounds(p.day, NY)));
    }
  });
});
