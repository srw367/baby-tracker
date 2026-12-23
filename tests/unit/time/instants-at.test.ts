// #57, design outings-and-growth.md 8.3: every instant of a wall time. Hand-calculated (America/New_York):
// 2026-11-01 1:00-2:00 AM happens twice (EDT = UTC-4, then EST = UTC-5); 2027-03-14 2:00-3:00 AM does not exist.
import { describe, expect, test } from 'vitest';
import { instantsAt } from '../../../src/time/zones';
import { CHI, NY, d, z } from '../../fixtures/feed-sides';

const nov1 = (hour: number, minute: number) => ({ year: 2026, month: 11, day: 1, hour, minute });

describe('F-07.50 instantsAt', () => {
  test('F-07.50 a repeated wall time gives both instants, earliest first', () => {
    expect(instantsAt(nov1(1, 30), NY)).toEqual([d('05:30'), d('06:30')]);
    expect(instantsAt(nov1(1, 0), NY)).toEqual([d('05:00'), d('06:00')]);
  });

  test('F-07.50 the minute before and the hour after the repeated hour give one', () => {
    expect(instantsAt(nov1(0, 59), NY)).toEqual([d('04:59')]);
    expect(instantsAt(nov1(2, 0), NY)).toEqual([d('07:00')]);
  });

  test('F-07.50 an ordinary evening time gives one', () => {
    expect(instantsAt({ year: 2027, month: 1, day: 14, hour: 21, minute: 15 }, NY)).toEqual([z('02:15')]);
  });

  test('F-07.50 a skipped spring time gives one instant, moved forward (2:30 reads 3:30 EDT)', () => {
    expect(instantsAt({ year: 2027, month: 3, day: 14, hour: 2, minute: 30 }, NY)).toEqual([Date.parse('2027-03-14T07:30:00Z')]);
  });

  test('F-07.50 the zone given is used: Chicago repeats 1:30 an hour later in UTC', () => {
    expect(instantsAt(nov1(1, 30), CHI)).toEqual([d('06:30'), d('07:30')]);
  });
});
