// #291 piece 5b: `isAmbiguous` moves from the Timeline's view model to src/time/ (design stats-and-charts.md 4.5).
import { describe, expect, test } from 'vitest';
import { isAmbiguous } from '../../../src/time/zones';

const NY = 'America/New_York';
const at = (iso: string) => Date.parse(iso);

describe('S-04 D-10 a clock time that happens twice', () => {
  test('S-04.4 D-10 both passes of 1:30 on the night the clocks go back are ambiguous', () => {
    expect(isAmbiguous(at('2027-11-07T01:30:00-04:00'), NY)).toBe(true);
    expect(isAmbiguous(at('2027-11-07T01:30:00-05:00'), NY)).toBe(true);
  });
  test('S-04.4 D-10 the repeated hour is 1:00 up to 2:00, not the minutes around it', () => {
    expect(isAmbiguous(at('2027-11-07T00:59:00-04:00'), NY)).toBe(false);
    expect(isAmbiguous(at('2027-11-07T01:00:00-04:00'), NY)).toBe(true);
    expect(isAmbiguous(at('2027-11-07T02:00:00-05:00'), NY)).toBe(false);
  });
  test('S-04.4 D-10 no time is ambiguous on a spring night, an ordinary day or in a zone without a change', () => {
    expect(isAmbiguous(at('2027-03-14T03:30:00-04:00'), NY)).toBe(false);
    expect(isAmbiguous(at('2027-01-15T01:30:00-05:00'), NY)).toBe(false);
    expect(isAmbiguous(at('2027-11-07T01:30:00-07:00'), 'America/Phoenix')).toBe(false);
  });
});
