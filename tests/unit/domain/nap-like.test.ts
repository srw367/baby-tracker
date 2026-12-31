// #313 piece B1: when a sleep logged as a night looks like a nap (F-23; design whole-nights-and-nap-warning.md 4.1).
//
//   isNapLike(type: 'nap' | 'night', start: UtcMs, startZone: IanaZone): boolean      (src/domain/nap-like.ts)
//   true for 'night' when the clock in startZone reads from 12:00 up to, not including, 16:00.
//
// The zone is the entry's own. The function takes no home zone. Every UTC instant below is worked out by hand.
import { describe, expect, test } from 'vitest';
import { isNapLike } from '../../../src/domain/nap-like';

const at = (iso: string): number => Date.parse(iso);
const NY = 'America/New_York';
/** New York standard time (-05:00), Friday 15 January 2027. */
const jan = (clock: string): number => at(`2027-01-15T${clock}-05:00`);

describe('F-23.1 the hours', () => {
  test.each([
    ['00:00', false],
    ['06:00', false],
    ['11:59', false],
    ['11:59:59.999', false],
    ['12:00', true],
    ['13:30', true],
    ['15:59', true],
    ['15:59:59.999', true],
    ['16:00', false],
    ['20:00', false],
    ['23:59', false],
  ])('F-23.1 a night that starts at %s', (clock, expected) => {
    expect(isNapLike('night', jan(clock), NY)).toBe(expected);
  });

  test.each(['11:59', '12:00', '13:30', '15:59', '16:00', '20:00'])('F-23.1 a nap never looks like a nap to change: %s', (clock) => {
    expect(isNapLike('nap', jan(clock), NY)).toBe(false);
  });
});

describe("F-23.1 D-10 D-11 the clock of the entry's own zone", () => {
  test('F-23.1 D-11 8 PM in Paris is 2 PM Eastern and does not warn; read on the Eastern clock it would', () => {
    const start = at('2027-01-15T19:00:00Z'); // 20:00 in Paris (+01:00), 14:00 in New York
    expect(isNapLike('night', start, 'Europe/Paris')).toBe(false);
    expect(isNapLike('night', start, NY)).toBe(true);
  });

  test('F-23.1 D-10 1 PM in Paris warns, although it is 7 AM Eastern', () => {
    expect(isNapLike('night', at('2027-01-15T12:00:00Z'), 'Europe/Paris')).toBe(true);
  });

  test('F-23.1 D-10 a zone half an hour off: noon in Kolkata (+05:30) is 06:30 UTC', () => {
    expect(isNapLike('night', at('2027-01-15T06:29:00Z'), 'Asia/Kolkata')).toBe(false);
    expect(isNapLike('night', at('2027-01-15T06:30:00Z'), 'Asia/Kolkata')).toBe(true);
    expect(isNapLike('night', at('2027-01-15T10:29:00Z'), 'Asia/Kolkata')).toBe(true);
    expect(isNapLike('night', at('2027-01-15T10:30:00Z'), 'Asia/Kolkata')).toBe(false);
  });
});

describe('F-23.1 TZ-04 the daylight saving days in New York', () => {
  // Sunday 14 March 2027: 2:00 becomes 3:00, so noon is 16:00 UTC (the day before, 17:00 UTC).
  test.each([
    ['11:00 EDT, noon by the offset of the night before', '2027-03-14T15:00:00Z', false],
    ['11:59 EDT', '2027-03-14T15:59:00Z', false],
    ['12:00 EDT', '2027-03-14T16:00:00Z', true],
    ['15:59 EDT', '2027-03-14T19:59:00Z', true],
    ['16:00 EDT', '2027-03-14T20:00:00Z', false],
  ])('F-23.1 TZ-04 clocks go forward, %s', (_label, iso, expected) => {
    expect(isNapLike('night', at(iso), NY)).toBe(expected);
  });

  // Sunday 7 November 2027: 2:00 becomes 1:00, so noon is 17:00 UTC (the day before, 16:00 UTC).
  test.each([
    ['11:00 EST, noon by the offset of the night before', '2027-11-07T16:00:00Z', false],
    ['11:59 EST', '2027-11-07T16:59:00Z', false],
    ['12:00 EST', '2027-11-07T17:00:00Z', true],
    ['15:59 EST', '2027-11-07T20:59:00Z', true],
    ['16:00 EST', '2027-11-07T21:00:00Z', false],
  ])('F-23.1 TZ-04 clocks go back, %s', (_label, iso, expected) => {
    expect(isNapLike('night', at(iso), NY)).toBe(expected);
  });
});
