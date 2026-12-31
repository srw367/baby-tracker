// #315: the day a Stats tab shows as chosen (S-20.1; design stats-and-charts.md 6.1, ADR 0088).
//
//   shownDay({ from, to, today }, picked) -> `picked` if the range has it, else the newest day before today,
//   else the last day of the range.
import { describe, expect, test } from 'vitest';
import { shownDay } from '../../../src/ui/view/stats/shared';

const week = { from: '2026-12-24', to: '2026-12-30', today: '2026-12-30' };

describe('S-20.1 the day that is shown', () => {
  test.each(['2026-12-24', '2026-12-27', '2026-12-30'])('S-20.1 the chosen day %s, in the range, also its ends and today', (picked) => {
    expect(shownDay(week, picked)).toBe(picked);
  });

  test.each(['2026-12-23', '2026-12-31', '2026-12-01'])('S-20.1 a chosen day outside the range (%s) gives the newest day before today', (picked) => {
    expect(shownDay(week, picked)).toBe('2026-12-29');
  });

  test('S-20.1 nothing chosen: the newest day before today', () => {
    expect(shownDay(week, null)).toBe('2026-12-29');
  });

  test('S-20.1 a range that ends before today: its last day, and a chosen day in it', () => {
    const past = { from: '2026-12-01', to: '2026-12-07', today: '2026-12-30' };
    expect(shownDay(past, null)).toBe('2026-12-07');
    expect(shownDay(past, '2026-12-03')).toBe('2026-12-03');
    expect(shownDay(past, '2026-12-29')).toBe('2026-12-07');
  });

  test('S-20.1 a range of one day, today or earlier', () => {
    expect(shownDay({ from: '2026-12-30', to: '2026-12-30', today: '2026-12-30' }, null)).toBe('2026-12-30');
    expect(shownDay({ from: '2026-12-20', to: '2026-12-20', today: '2026-12-30' }, '2026-12-19')).toBe('2026-12-20');
  });

  test('S-20.1 D-10 over a month, a year and a daylight saving day the day before today is the calendar day before', () => {
    expect(shownDay({ from: '2026-12-26', to: '2027-01-01', today: '2027-01-01' }, null)).toBe('2026-12-31');
    expect(shownDay({ from: '2027-03-09', to: '2027-03-15', today: '2027-03-15' }, null)).toBe('2027-03-14');
    expect(shownDay({ from: '2027-11-02', to: '2027-11-08', today: '2027-11-08' }, null)).toBe('2027-11-07');
  });
});
