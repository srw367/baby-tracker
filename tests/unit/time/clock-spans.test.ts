// #291: the parts of a day by the clock, for the 24-hour pattern (S-04, D-10, D-11; ADR 0084). Hand-calculated.
// `zero` is the instant at which that part's clock reads 00:00 of the day.
import { describe, expect, test } from 'vitest';
import { clockSpans, dayBounds } from '../../../src/time/days';
import { NY } from '../../fixtures/builders';

const z = (wall: string): number => Date.parse(`${wall.replace(' ', 'T')}:00Z`);
const spans = (day: string, zone: string) => clockSpans(day, dayBounds(day, zone), zone);

describe('S-04.2 D-10 clockSpans', () => {
  test('S-04.2 D-10 an ordinary day is one part, from its own 00:00', () => {
    expect(spans('2027-01-15', NY)).toEqual([{ start: z('2027-01-15 05:00'), end: z('2027-01-16 05:00'), zero: z('2027-01-15 05:00') }]);
  });

  test('S-04.2 D-10 forward: two parts, cut at the change, the second with its 00:00 an hour earlier', () => {
    expect(spans('2027-03-14', NY)).toEqual([
      { start: z('2027-03-14 05:00'), end: z('2027-03-14 07:00'), zero: z('2027-03-14 05:00') },
      { start: z('2027-03-14 07:00'), end: z('2027-03-15 04:00'), zero: z('2027-03-14 04:00') },
    ]);
  });

  test('S-04.2 D-10 back: two parts, the second with its 00:00 an hour later', () => {
    expect(spans('2027-11-07', NY)).toEqual([
      { start: z('2027-11-07 04:00'), end: z('2027-11-07 06:00'), zero: z('2027-11-07 04:00') },
      { start: z('2027-11-07 06:00'), end: z('2027-11-08 05:00'), zero: z('2027-11-07 05:00') },
    ]);
  });

  test('S-04.2 D-10 a change of 30 minutes', () => {
    // Lord Howe: 2:00 (+10:30) becomes 2:30 (+11:00) on 3 October 2027, at 15:30Z the day before.
    expect(spans('2027-10-03', 'Australia/Lord_Howe')).toEqual([
      { start: z('2027-10-02 13:30'), end: z('2027-10-02 15:30'), zero: z('2027-10-02 13:30') },
      { start: z('2027-10-02 15:30'), end: z('2027-10-03 13:00'), zero: z('2027-10-02 13:00') },
    ]);
  });

  test('S-04.2 D-10 a day that begins at the change is one part, and 00:00 of its clock is before its start', () => {
    // Havana: 00:00 (-05:00) becomes 01:00 (-04:00) on 14 March 2027.
    expect(spans('2027-03-14', 'America/Havana')).toEqual([
      { start: z('2027-03-14 05:00'), end: z('2027-03-15 04:00'), zero: z('2027-03-14 04:00') },
    ]);
  });

  test('S-04.2 D-10 a change in the last hour of a day', () => {
    // Santiago: 24:00 (-03:00) becomes 23:00 (-04:00) at the end of 3 April 2027.
    expect(spans('2027-04-03', 'America/Santiago')).toEqual([
      { start: z('2027-04-03 03:00'), end: z('2027-04-04 03:00'), zero: z('2027-04-03 03:00') },
      { start: z('2027-04-04 03:00'), end: z('2027-04-04 04:00'), zero: z('2027-04-03 04:00') },
    ]);
  });
});
