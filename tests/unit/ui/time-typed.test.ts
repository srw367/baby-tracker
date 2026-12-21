// #87 / #73 typed time entry (ADR 0043): F-06.20 to F-06.27. Pure functions in src/ui/view/time-vm.ts.
// Signatures these tests pin down (the sw-engineer implements exactly these):
//   parseTyped(text: string): { hour: number; minute: number; h24: boolean } | null
//     h24 is true for hour 0 and 13..23 (the AM/PM toggle is ignored), false for 1..12.
//   resolveTyped(day: { year: number; month: number; day: number }, parsed, ampm: 'AM' | 'PM' | null, now: UtcMs, zone: IanaZone): UtcMs
//     the wall clock `day` + time in `zone` via fromLocal. ampm null = default: the later of AM/PM on that day that is
//     not in the future; if both are future, the AM instant (so checkTime then reports 'future').
//   TimeChoice gains { mode: 'at'; at; via: 'typed' }; OFFSETS_MIN = [5, 10, 15, 30, 60].
// Hand-calculated fixtures (EST = UTC-5, CST = UTC-6, 2027):
//   NOW = 2027-01-16T03:00Z = 10:00 PM EST Fri 15 Jan.
//   "21:00 on 15 Jan EST" = 02:00Z 16 Jan; "09:00 on 15 Jan EST" = 14:00Z 15 Jan; "06:00 on 15 Jan EST" = 11:00Z 15 Jan.
import { describe, expect, test } from 'vitest';
import { checkTime, chooseOffset, fromPickerValue, parseTyped, resolveTime, resolveTyped } from '../../../src/ui/view/time-vm';
import { OFFSETS_MIN } from '../../../src/ui/view/time-vm';
import { CHI, MIN, NOW, NY } from '../../fixtures/builders';

const JAN14 = { year: 2027, month: 1, day: 14 };
const JAN15 = { year: 2027, month: 1, day: 15 };
const at = (iso: string) => Date.parse(iso);

describe('F-06.20 offsets include 10 minutes', () => {
  test('F-06.20 OFFSETS_MIN is exactly 5, 10, 15, 30 and 60', () => {
    expect([...OFFSETS_MIN]).toEqual([5, 10, 15, 30, 60]);
  });
  test('F-06.20 a -10 min chip tapped at T gives T - 10 min', () => {
    const c = chooseOffset(10, NOW);
    expect(c).toMatchObject({ mode: 'at', via: 'offset', offsetMin: 10 });
    expect(resolveTime(c)).toBe(NOW - 10 * MIN);
  });
});

describe('F-06.21 parseTyped accepted forms', () => {
  test.each([
    ['7', 7, 0, false],
    ['745', 7, 45, false],
    ['1230', 12, 30, false],
    ['7:45', 7, 45, false],
    ['12:30', 12, 30, false],
    ['0:15', 0, 15, true],
    ['13:05', 13, 5, true],
    ['1305', 13, 5, true],
    ['23:59', 23, 59, true],
  ])('F-06.21 %j reads as hour %i minute %i (24-hour: %s)', (text, hour, minute, h24) => {
    expect(parseTyped(text)).toEqual({ hour, minute, h24 });
  });
});

describe('F-06.22 parseTyped rejections', () => {
  test.each(['7:60', '760', '2400', '24:00', '1260', 'abc', '7pm', '', '   ', '12345', '7:5', '7:45:00', '-7'])(
    'F-06.22 %j is not a time: null',
    (text) => {
      expect(parseTyped(text)).toBeNull();
    },
  );
});

describe('F-06.23 AM/PM resolution on past days and explicit choice', () => {
  const p = (t: string) => parseTyped(t)!;
  test('F-06.23 a past day with no AM/PM tap defaults to PM: 7:45 on 14 Jan = 7:45 PM EST = 00:45Z 15 Jan', () => {
    expect(resolveTyped(JAN14, p('7:45'), null, NOW, NY)).toBe(at('2027-01-15T00:45:00Z'));
  });
  test('F-06.23 an explicit AM wins on a past day: 7:45 AM EST 14 Jan = 12:45Z', () => {
    expect(resolveTyped(JAN14, p('7:45'), 'AM', NOW, NY)).toBe(at('2027-01-14T12:45:00Z'));
  });
  test('F-06.23 an explicit PM on a past day: 7:45 PM EST = 00:45Z 15 Jan', () => {
    expect(resolveTyped(JAN14, p('745'), 'PM', NOW, NY)).toBe(at('2027-01-15T00:45:00Z'));
  });
  test('F-06.23 12 AM is 00:xx and 12 PM is 12:xx: 12:15 on 14 Jan EST is 05:15Z (AM) and 17:15Z (PM)', () => {
    expect(resolveTyped(JAN14, p('12:15'), 'AM', NOW, NY)).toBe(at('2027-01-14T05:15:00Z'));
    expect(resolveTyped(JAN14, p('12:15'), 'PM', NOW, NY)).toBe(at('2027-01-14T17:15:00Z'));
  });
  test('F-06.23 24-hour input ignores the AM/PM toggle: 13:05 with AM is 13:05 EST = 18:05Z; 0:15 with PM is 00:15 EST = 05:15Z', () => {
    expect(resolveTyped(JAN14, p('13:05'), 'AM', NOW, NY)).toBe(at('2027-01-14T18:05:00Z'));
    expect(resolveTyped(JAN14, p('0:15'), 'PM', NOW, NY)).toBe(at('2027-01-14T05:15:00Z'));
  });
});

describe('F-06.24 AM/PM default on Today is the later one that is not in the future', () => {
  const p = () => parseTyped('7:45')!;
  test('F-06.24 typed 7:45 at 9:00 PM -> 7:45 PM (19:45 EST = 00:45Z 16 Jan)', () => {
    expect(resolveTyped(JAN15, p(), null, at('2027-01-16T02:00:00Z'), NY)).toBe(at('2027-01-16T00:45:00Z'));
  });
  test('F-06.24 typed 7:45 at 9:00 AM -> 7:45 AM (12:45Z 15 Jan), because 7:45 PM is ahead', () => {
    expect(resolveTyped(JAN15, p(), null, at('2027-01-15T14:00:00Z'), NY)).toBe(at('2027-01-15T12:45:00Z'));
  });
  test('F-06.24 typed 7:45 at 6:00 AM: both are ahead, so the result is in the future and checkTime flags it', () => {
    const now = at('2027-01-15T11:00:00Z');
    const r = resolveTyped(JAN15, p(), null, now, NY);
    expect(checkTime('start', r, now)).toEqual([{ field: 'start', code: 'future' }]);
  });
  test('F-06.24 an explicit PM at 9:00 AM is honoured and is a future instant (flagged, not silently moved)', () => {
    const now = at('2027-01-15T14:00:00Z');
    const r = resolveTyped(JAN15, p(), 'PM', now, NY);
    expect(r).toBe(at('2027-01-16T00:45:00Z'));
    expect(checkTime('start', r, now)).toEqual([{ field: 'start', code: 'future' }]);
  });
  test('F-06.24 midnight boundary: typed 12:10 at 12:20 AM Today with no tap -> 12:10 AM (not 12:10 PM, which is ahead)', () => {
    // 00:20 EST 15 Jan = 05:20Z
    expect(resolveTyped(JAN15, parseTyped('12:10')!, null, at('2027-01-15T05:20:00Z'), NY)).toBe(at('2027-01-15T05:10:00Z'));
  });
});

describe('F-06.25 resolution in a zone other than home', () => {
  test('F-06.25 7:45 PM on 14 Jan in America/Chicago (home Eastern) = 19:45 CST = 01:45Z 15 Jan', () => {
    expect(resolveTyped(JAN14, parseTyped('745')!, 'PM', NOW, CHI)).toBe(at('2027-01-15T01:45:00Z'));
  });
  test('F-06.25 the same wall time in New York is an hour earlier on the clock: 00:45Z', () => {
    expect(resolveTyped(JAN14, parseTyped('745')!, 'PM', NOW, NY)).toBe(at('2027-01-15T00:45:00Z'));
  });
});

describe('F-06.26 daylight saving parity with fromPickerValue (no new rule)', () => {
  const NOW_MAR = at('2027-03-15T00:00:00Z');
  const NOW_NOV = at('2027-11-08T00:00:00Z');
  test('F-06.26 spring forward 14 Mar 2027: 2:30 AM (does not exist) = 03:30 EDT = 07:30Z, same as the picker', () => {
    const r = resolveTyped({ year: 2027, month: 3, day: 14 }, parseTyped('2:30')!, 'AM', NOW_MAR, NY);
    expect(r).toBe(at('2027-03-14T07:30:00Z'));
    expect(r).toBe(fromPickerValue('2027-03-14T02:30', NY));
  });
  test('F-06.26 fall back 7 Nov 2027: 1:30 AM (happens twice) = the earlier EDT instant 05:30Z, same as the picker', () => {
    const r = resolveTyped({ year: 2027, month: 11, day: 7 }, parseTyped('1:30')!, 'AM', NOW_NOV, NY);
    expect(r).toBe(at('2027-11-07T05:30:00Z'));
    expect(r).toBe(fromPickerValue('2027-11-07T01:30', NY));
  });
  test('F-06.26 a 24-hour time on the spring-forward day after the gap is unaffected: 14:00 EDT = 18:00Z', () => {
    expect(resolveTyped({ year: 2027, month: 3, day: 14 }, parseTyped('14:00')!, null, NOW_MAR, NY)).toBe(at('2027-03-14T18:00:00Z'));
  });
});

describe('F-06.27 a typed choice resolves like a picker choice', () => {
  test('F-06.27 resolveTime of { mode: at, via: typed } is its instant', () => {
    const t = at('2027-01-15T00:45:00Z');
    expect(resolveTime({ mode: 'at', at: t, via: 'typed' })).toBe(t);
  });
});
