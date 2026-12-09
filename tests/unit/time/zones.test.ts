// Zone math (design 3.1 rules 8-9, 3.2, 3.4; ADR 0006; D-10, D-11).
// Every expected instant is hand-calculated and written in the comment beside it.
// Nothing here may depend on the host machine's zone: CI runs this file under
// TZ=UTC and TZ=Asia/Kolkata (npm run test:tz).
//
// US rules used (2026 and 2027, both real):
//   spring forward: 2026-03-08 and 2027-03-14, 02:00 local standard time -> 03:00
//     New York 02:00 EST = 07:00Z; Chicago 02:00 CST = 08:00Z
//   fall back:      2026-11-01 and 2027-11-07, 02:00 local daylight time -> 01:00
//     New York 02:00 EDT = 06:00Z; Chicago 02:00 CDT = 07:00Z
import { describe, expect, test } from 'vitest';
import { fromLocal, offsetMinutes, toLocalParts } from '../../../src/time/zones';

const at = (iso: string): number => Date.parse(iso);
const NY = 'America/New_York';
const CHI = 'America/Chicago';
const LA = 'America/Los_Angeles';
const IST = 'Asia/Kolkata';
const SYD = 'Australia/Sydney';

describe('D-10 offsetMinutes', () => {
  test.each([
    // [label, instant, zone, minutes east of UTC]
    ['New York in winter (EST)', '2027-01-15T12:00:00Z', NY, -300],
    ['New York in summer (EDT)', '2027-07-15T12:00:00Z', NY, -240],
    ['Chicago in winter (CST)', '2027-01-15T12:00:00Z', CHI, -360],
    ['Chicago in summer (CDT)', '2027-07-15T12:00:00Z', CHI, -300],
    ['Los Angeles in winter (PST)', '2027-01-15T12:00:00Z', LA, -480],
    ['Asia/Kolkata has no DST and a half-hour offset', '2027-01-15T12:00:00Z', IST, 330],
    ['Asia/Kolkata in July is the same', '2027-07-15T12:00:00Z', IST, 330],
    ['UTC is zero', '2027-01-15T12:00:00Z', 'UTC', 0],
    ['Asia/Kathmandu has a 45-minute offset', '2027-01-15T12:00:00Z', 'Asia/Kathmandu', 345],
    ['Sydney in January is on daylight time (+11 h)', '2027-01-15T12:00:00Z', SYD, 660],
    ['Sydney in July is on standard time (+10 h)', '2027-07-15T12:00:00Z', SYD, 600],
  ])('D-10 offsetMinutes: %s', (_label, iso, zone, expected) => {
    expect(offsetMinutes(at(iso), zone)).toBe(expected);
  });

  test('D-10 offsetMinutes switches exactly at the 2027 spring-forward instant (New York 07:00Z)', () => {
    // 2027-03-14 02:00 EST = 07:00Z. One ms before: still EST (-300). At 07:00Z: EDT (-240).
    expect(offsetMinutes(at('2027-03-14T07:00:00.000Z') - 1, NY)).toBe(-300);
    expect(offsetMinutes(at('2027-03-14T07:00:00.000Z'), NY)).toBe(-240);
  });

  test('D-10 offsetMinutes switches exactly at the 2027 fall-back instant (New York 06:00Z)', () => {
    // 2027-11-07 02:00 EDT = 06:00Z. One ms before: EDT (-240). At 06:00Z: EST (-300).
    expect(offsetMinutes(at('2027-11-07T06:00:00.000Z') - 1, NY)).toBe(-240);
    expect(offsetMinutes(at('2027-11-07T06:00:00.000Z'), NY)).toBe(-300);
  });

  test('D-10 offsetMinutes switches exactly at the 2026 transitions (07:00Z on 8 March, 06:00Z on 1 November)', () => {
    expect(offsetMinutes(at('2026-03-08T07:00:00.000Z') - 1, NY)).toBe(-300);
    expect(offsetMinutes(at('2026-03-08T07:00:00.000Z'), NY)).toBe(-240);
    expect(offsetMinutes(at('2026-11-01T06:00:00.000Z') - 1, NY)).toBe(-240);
    expect(offsetMinutes(at('2026-11-01T06:00:00.000Z'), NY)).toBe(-300);
  });

  test('D-10 offsetMinutes: Chicago switches an hour after New York (08:00Z), so the zones differ by 2 h for one hour', () => {
    // 2027-03-14 between 07:00Z and 08:00Z: New York is EDT (-240), Chicago still CST (-360).
    const t = at('2027-03-14T07:30:00Z');
    expect(offsetMinutes(t, NY)).toBe(-240);
    expect(offsetMinutes(t, CHI)).toBe(-360);
    expect(offsetMinutes(at('2027-03-14T08:00:00Z'), CHI)).toBe(-300);
  });

  test('D-10 offsetMinutes follows the zone argument, not the host zone (Southern Hemisphere DST end: Sydney 2027-04-03T16:00Z)', () => {
    // 2027-04-04 03:00 AEDT (+11) = 02:00 AEST (+10); 03:00 AEDT = 16:00Z on 3 April.
    expect(offsetMinutes(at('2027-04-03T16:00:00.000Z') - 1, SYD)).toBe(660);
    expect(offsetMinutes(at('2027-04-03T16:00:00.000Z'), SYD)).toBe(600);
  });
});

describe('D-10 toLocalParts', () => {
  test('D-10 toLocalParts: 2027-01-15T02:00Z in New York is Thursday 14 January 2027, 21:00:00', () => {
    // 02:00Z - 5 h = 21:00 the day before. 14 Jan 2027 is a Thursday (1 Jan 2027 was a Friday),
    // which is 4 under both the JS (Sunday = 0) and ISO (Monday = 1) conventions.
    expect(toLocalParts(at('2027-01-15T02:00:00Z'), NY)).toEqual({
      year: 2027,
      month: 1,
      day: 14,
      hour: 21,
      minute: 0,
      second: 0,
      weekday: 4,
    });
  });

  test('D-10 toLocalParts: the same instant in Chicago is 20:00 on 14 January, in Kolkata 07:30 on 15 January', () => {
    expect(toLocalParts(at('2027-01-15T02:00:00Z'), CHI)).toMatchObject({ year: 2027, month: 1, day: 14, hour: 20, minute: 0 });
    expect(toLocalParts(at('2027-01-15T02:00:00Z'), IST)).toMatchObject({ year: 2027, month: 1, day: 15, hour: 7, minute: 30 });
  });

  test('D-10 toLocalParts: seconds are returned and milliseconds ignored (02:00:30.999Z -> 21:00:30)', () => {
    expect(toLocalParts(at('2027-01-15T02:00:30.999Z'), NY)).toMatchObject({ hour: 21, minute: 0, second: 30 });
  });

  test('D-10 toLocalParts: local midnight is hour 0, never 24 (2027-01-15T05:00Z in New York)', () => {
    // 05:00Z - 5 h = 00:00 on 15 January.
    expect(toLocalParts(at('2027-01-15T05:00:00Z'), NY)).toMatchObject({ year: 2027, month: 1, day: 15, hour: 0, minute: 0, second: 0 });
  });

  test('D-10 toLocalParts: one ms before local midnight is 23:59:59 of the previous day', () => {
    expect(toLocalParts(at('2027-01-15T05:00:00Z') - 1, NY)).toMatchObject({ day: 14, hour: 23, minute: 59, second: 59 });
  });

  test('D-10 toLocalParts: a new year in UTC is still the old year in New York (2027-01-01T03:00Z -> 2026-12-31 22:00)', () => {
    expect(toLocalParts(at('2027-01-01T03:00:00Z'), NY)).toMatchObject({ year: 2026, month: 12, day: 31, hour: 22 });
  });

  test('D-10 toLocalParts: leap day (2028-02-29T12:00Z in New York is 07:00 on 29 February)', () => {
    expect(toLocalParts(at('2028-02-29T12:00:00Z'), NY)).toMatchObject({ year: 2028, month: 2, day: 29, hour: 7 });
  });

  test('D-10 toLocalParts: across the 2027 spring gap, 06:59Z is 01:59 EST and 07:00Z is 03:00 EDT (02:xx never appears)', () => {
    expect(toLocalParts(at('2027-03-14T06:59:00Z'), NY)).toMatchObject({ day: 14, hour: 1, minute: 59 });
    expect(toLocalParts(at('2027-03-14T07:00:00Z'), NY)).toMatchObject({ day: 14, hour: 3, minute: 0 });
  });

  test('D-10 toLocalParts: the repeated hour shows 01:30 twice, at 05:30Z (EDT) and 06:30Z (EST) on 2027-11-07', () => {
    expect(toLocalParts(at('2027-11-07T05:30:00Z'), NY)).toMatchObject({ month: 11, day: 7, hour: 1, minute: 30 });
    expect(toLocalParts(at('2027-11-07T06:30:00Z'), NY)).toMatchObject({ month: 11, day: 7, hour: 1, minute: 30 });
  });
});

describe('D-10 fromLocal (ADR 0006 rule: compatible disambiguation)', () => {
  const parts = (year: number, month: number, day: number, hour: number, minute: number) => ({ year, month, day, hour, minute });

  test.each([
    // [label, local time, zone, expected instant]
    ['21:00 EST on 14 Jan is 02:00Z on 15 Jan', parts(2027, 1, 14, 21, 0), NY, '2027-01-15T02:00:00.000Z'],
    ['08:00 EDT on 15 Jul is 12:00Z', parts(2027, 7, 15, 8, 0), NY, '2027-07-15T12:00:00.000Z'],
    ['20:00 CST on 14 Jan is 02:00Z on 15 Jan', parts(2027, 1, 14, 20, 0), CHI, '2027-01-15T02:00:00.000Z'],
    ['07:30 IST on 15 Jan is 02:00Z', parts(2027, 1, 15, 7, 30), IST, '2027-01-15T02:00:00.000Z'],
    ['midnight, 00:00 EST on 15 Jan is 05:00Z', parts(2027, 1, 15, 0, 0), NY, '2027-01-15T05:00:00.000Z'],
    ['UTC is the identity', parts(2027, 1, 15, 2, 0), 'UTC', '2027-01-15T02:00:00.000Z'],
    ['leap day 2028-02-29 12:00 EST is 17:00Z', parts(2028, 2, 29, 12, 0), NY, '2028-02-29T17:00:00.000Z'],
  ])('D-10 fromLocal: %s', (_label, p, zone, iso) => {
    expect(fromLocal(p, zone)).toBe(at(iso));
  });

  test('D-10 fromLocal: seconds are optional and default to 0; given seconds are kept', () => {
    expect(fromLocal({ ...parts(2027, 1, 14, 21, 0), second: 30 }, NY)).toBe(at('2027-01-15T02:00:30.000Z'));
    expect(fromLocal(parts(2027, 1, 14, 21, 0), NY)).toBe(at('2027-01-15T02:00:00.000Z'));
  });

  describe('spring-forward gap: the time moves forward by the gap length (1 h)', () => {
    test.each([
      // New York 2027: local 02:00-02:59 does not exist. 02:30 -> 03:30 EDT = 07:30Z.
      ['New York 2027-03-14 02:30 -> 03:30 EDT', parts(2027, 3, 14, 2, 30), NY, '2027-03-14T07:30:00.000Z'],
      ['New York 2027-03-14 02:00 (first gap minute) -> 03:00 EDT', parts(2027, 3, 14, 2, 0), NY, '2027-03-14T07:00:00.000Z'],
      ['New York 2027-03-14 02:59 (last gap minute) -> 03:59 EDT', parts(2027, 3, 14, 2, 59), NY, '2027-03-14T07:59:00.000Z'],
      ['New York 2027-03-14 01:59 is before the gap: 01:59 EST', parts(2027, 3, 14, 1, 59), NY, '2027-03-14T06:59:00.000Z'],
      ['New York 2027-03-14 03:00 is after the gap: 03:00 EDT', parts(2027, 3, 14, 3, 0), NY, '2027-03-14T07:00:00.000Z'],
      // New York 2026: gap on 8 March. 02:30 -> 03:30 EDT = 07:30Z.
      ['New York 2026-03-08 02:30 -> 03:30 EDT', parts(2026, 3, 8, 2, 30), NY, '2026-03-08T07:30:00.000Z'],
      // Chicago 2027: 02:00 CST = 08:00Z. 02:30 -> 03:30 CDT = 08:30Z.
      ['Chicago 2027-03-14 02:30 -> 03:30 CDT', parts(2027, 3, 14, 2, 30), CHI, '2027-03-14T08:30:00.000Z'],
      // Sydney 2027-10-03: 02:00 AEST (+10) = 16:00Z on 2 Oct; 02:30 -> 03:30 AEDT (+11) = 16:30Z.
      ['Sydney 2027-10-03 02:30 -> 03:30 AEDT (Southern Hemisphere)', parts(2027, 10, 3, 2, 30), SYD, '2027-10-02T16:30:00.000Z'],
    ])('D-10 fromLocal gap: %s', (_label, p, zone, iso) => {
      expect(fromLocal(p, zone)).toBe(at(iso));
    });

    test('D-10 fromLocal gap in a zone whose gap is at midnight (Havana 2027-03-14 00:30 does not exist -> 01:30 CDT = 05:30Z)', () => {
      // Havana: 00:00 CST (-5) = 05:00Z on 14 March jumps to 01:00 CDT (-4).
      expect(fromLocal(parts(2027, 3, 14, 0, 30), 'America/Havana')).toBe(at('2027-03-14T05:30:00.000Z'));
    });
  });

  describe('fall-back overlap: the earlier instant (the daylight-time one) wins', () => {
    test.each([
      // New York 2027-11-07: 01:00-01:59 happens twice. EDT (first) = 05:xxZ; EST (second) = 06:xxZ.
      ['New York 2027-11-07 01:30 -> 01:30 EDT = 05:30Z (not 06:30Z)', parts(2027, 11, 7, 1, 30), NY, '2027-11-07T05:30:00.000Z'],
      ['New York 2027-11-07 01:00 (first overlap minute) -> EDT = 05:00Z', parts(2027, 11, 7, 1, 0), NY, '2027-11-07T05:00:00.000Z'],
      ['New York 2027-11-07 01:59 (last overlap minute) -> EDT = 05:59Z', parts(2027, 11, 7, 1, 59), NY, '2027-11-07T05:59:00.000Z'],
      ['New York 2027-11-07 00:59 is before the overlap: EDT = 04:59Z', parts(2027, 11, 7, 0, 59), NY, '2027-11-07T04:59:00.000Z'],
      ['New York 2027-11-07 02:00 is after the overlap: EST = 07:00Z', parts(2027, 11, 7, 2, 0), NY, '2027-11-07T07:00:00.000Z'],
      // New York 2026-11-01: same rule. 01:30 EDT = 05:30Z.
      ['New York 2026-11-01 01:30 -> EDT = 05:30Z', parts(2026, 11, 1, 1, 30), NY, '2026-11-01T05:30:00.000Z'],
      // Chicago 2027-11-07: 02:00 CDT = 07:00Z; 01:30 CDT (first) = 06:30Z.
      ['Chicago 2027-11-07 01:30 -> CDT = 06:30Z', parts(2027, 11, 7, 1, 30), CHI, '2027-11-07T06:30:00.000Z'],
      // Sydney 2027-04-04: 03:00 AEDT (+11) = 16:00Z on 3 Apr back to 02:00 AEST. 02:30 first = AEDT (+11) = 15:30Z.
      ['Sydney 2027-04-04 02:30 -> AEDT = 15:30Z on 3 April', parts(2027, 4, 4, 2, 30), SYD, '2027-04-03T15:30:00.000Z'],
    ])('D-10 fromLocal overlap: %s', (_label, p, zone, iso) => {
      expect(fromLocal(p, zone)).toBe(at(iso));
    });

    test('D-10 fromLocal: the second 01:30 (EST) is reachable only as an instant, 06:30Z, one hour after the typed 01:30', () => {
      // design 3.4: "via an instant, not a typed time".
      const typed = fromLocal(parts(2027, 11, 7, 1, 30), NY);
      expect(typed).toBe(at('2027-11-07T05:30:00.000Z'));
      expect(toLocalParts(at('2027-11-07T06:30:00.000Z'), NY)).toMatchObject({ hour: 1, minute: 30 });
      expect(at('2027-11-07T06:30:00.000Z') - typed).toBe(3_600_000);
    });
  });

  test('D-10 fromLocal inverts toLocalParts for every 30-minute local time of a normal day (New York 2027-01-15)', () => {
    const start = at('2027-01-15T05:00:00Z'); // 00:00 EST
    for (let i = 0; i < 48; i++) {
      const t = start + i * 30 * 60_000;
      const p = toLocalParts(t, NY);
      expect(fromLocal({ year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second }, NY)).toBe(t);
    }
  });

  test('D-10 fromLocal inverts toLocalParts on the 2027 spring-forward day for every instant outside the gap (hourly, 24 h from 05:00Z)', () => {
    const start = at('2027-03-14T05:00:00Z'); // 00:00 EST; the day is 23 h long
    for (let i = 0; i < 23; i++) {
      const t = start + i * 3_600_000;
      const p = toLocalParts(t, NY);
      expect(fromLocal({ year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second }, NY)).toBe(t);
    }
  });
});
