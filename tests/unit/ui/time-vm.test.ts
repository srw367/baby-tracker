// #6 time field view model (design 4.1, ADR 0019): F-06.5 to F-06.7, F-06.9. Pure functions.
// Hand-calculated fixtures (all UTC unless noted):
//   NOW = 2027-01-16T03:00Z = 10:00 PM EST (Jan 15) = 9:00 PM CST (Chicago)
//   spring-forward 2027: Sun 14 Mar, 02:00 EST -> 03:00 EDT (07:00Z). 02:30 does not exist.
//   fall-back 2027: Sun 7 Nov, 02:00 EDT -> 01:00 EST (06:00Z). 01:30 happens twice: 05:30Z (EDT) and 06:30Z (EST).
// Signatures are the ones in design 4.1. ASSUMPTION (not named there): chooseOffset(offsetMin, nowAtTap)
// builds the 'offset' TimeChoice at the tap, in src/ui/view/time-vm.ts.
import { describe, expect, test } from 'vitest';
import { FUTURE_TOLERANCE_MS } from '../../../src/domain/limits';
import {
  OFFSETS_MIN,
  checkTime,
  chooseOffset,
  fromPickerValue,
  resolveTime,
  timeLabel,
  toPickerValue,
} from '../../../src/ui/view/time-vm';
import { CHI, MIN, NOW, NY } from '../../fixtures/builders';

const norm = (s: string): string => s.replace(/[\u00a0\u202f]/g, ' ');

describe('F-06.5 resolveTime', () => {
  test('F-06.5 the offsets are exactly 5, 10, 15, 30 and 60 minutes', () => {
    expect([...OFFSETS_MIN]).toEqual([5, 10, 15, 30, 60]);
  });
  test('F-06.5 now resolves to undefined so the repository stamps now() (start omitted)', () => {
    expect(resolveTime({ mode: 'now' })).toBeUndefined();
  });
  test.each([5, 10, 15, 30, 60] as const)('F-06.5 an offset chip tapped at T gives T - %i min', (m) => {
    const c = chooseOffset(m, NOW);
    expect(c).toMatchObject({ mode: 'at', via: 'offset', offsetMin: m });
    expect(resolveTime(c)).toBe(NOW - m * MIN);
  });
  test('F-06.5 a picker choice gives its instant unchanged', () => {
    const at = Date.UTC(2027, 0, 16, 0, 0); // 7:00 PM EST
    expect(resolveTime({ mode: 'at', at, via: 'picker' })).toBe(at);
  });
});

describe('F-06.6 picker value conversion (YYYY-MM-DDTHH:mm in a named zone)', () => {
  test('F-06.6 NOW is 2027-01-15T22:00 in New York and 2027-01-15T21:00 in Chicago', () => {
    expect(toPickerValue(NOW, NY)).toBe('2027-01-15T22:00');
    expect(toPickerValue(NOW, CHI)).toBe('2027-01-15T21:00');
  });
  test('F-06.6 round trip in both zones (minute precision)', () => {
    expect(fromPickerValue('2027-01-15T22:00', NY)).toBe(NOW);
    expect(fromPickerValue('2027-01-15T21:00', CHI)).toBe(NOW);
    expect(fromPickerValue(toPickerValue(NOW + 7 * MIN, NY), NY)).toBe(NOW + 7 * MIN);
  });
  test('F-06.6 DST gap: 02:30 on 14 Mar 2027 (does not exist) becomes 03:30 EDT = 07:30Z', () => {
    expect(fromPickerValue('2027-03-14T02:30', NY)).toBe(Date.UTC(2027, 2, 14, 7, 30));
  });
  test('F-06.6 DST overlap: 01:30 on 7 Nov 2027 resolves to the earlier (EDT) instant, 05:30Z', () => {
    expect(fromPickerValue('2027-11-07T01:30', NY)).toBe(Date.UTC(2027, 10, 7, 5, 30));
  });
  test.each(['', 'garbage', '2027-13-45T99:99', '2027-01-15'])('F-06.6 %j is not a picker value: null', (v) => {
    expect(fromPickerValue(v, NY)).toBeNull();
  });
});

describe('F-06.7 checkTime', () => {
  test('F-06.7 now + 5 min is accepted, now + 5 min + 1 ms is a future issue on the field', () => {
    expect(FUTURE_TOLERANCE_MS).toBe(5 * MIN);
    expect(checkTime('start', NOW + 5 * MIN, NOW)).toEqual([]);
    expect(checkTime('start', NOW + 5 * MIN + 1, NOW)).toEqual([{ field: 'start', code: 'future' }]);
  });
  test('F-06.7 an undefined time (now) is always fine; the field name is passed through', () => {
    expect(checkTime('start', undefined, NOW)).toEqual([]);
    expect(checkTime('end', NOW + 10 * MIN, NOW)).toEqual([{ field: 'end', code: 'future' }]);
  });
  test('F-06.7 a past time is fine', () => {
    expect(checkTime('start', NOW - 3 * 60 * MIN, NOW)).toEqual([]);
  });
});

describe('F-06.9 timeLabel', () => {
  test('F-06.9 now mode reads "Now · 10:00 PM" for NOW in New York', () => {
    expect(norm(timeLabel({ mode: 'now' }, NOW, NY, NY))).toBe('Now · 10:00 PM');
  });
  test('F-06.9 15 min chip reads "9:45 PM · 15 min ago"', () => {
    expect(norm(timeLabel(chooseOffset(15, NOW), NOW, NY, NY))).toBe('9:45 PM · 15 min ago');
  });
  test('F-06.9 the label adds CST when the zone offset differs from home (Chicago vs New York)', () => {
    expect(norm(timeLabel({ mode: 'now' }, NOW, CHI, NY))).toBe('Now · 9:00 PM CST');
  });
  test('F-06.9 no abbreviation when the zone offset equals home', () => {
    expect(norm(timeLabel({ mode: 'now' }, NOW, NY, NY))).not.toMatch(/EST|CST/);
  });
});
