// #158: Home repaints every second, so an outing is validated once per data load, not once per tick (S-13, P-09;
// design outings-and-growth.md 6). The validator is the real one, only counted. Synthetic data only.
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { summarizeDay } from '../../../src/domain/summary';
import type { Entry } from '../../../src/domain/types';
import { validateEntry } from '../../../src/domain/validate';
import { dayBounds } from '../../../src/time/days';
import { buildDiaper, MIN, NOW, NY } from '../../fixtures/builders';

vi.mock('../../../src/domain/validate', async (load) => {
  const real = await load<typeof import('../../../src/domain/validate')>();
  return { ...real, validateEntry: vi.fn(real.validateEntry) };
});

const DAY = dayBounds('2027-01-15', NY);
/** A 10 min walk of 15 Jan, starting `hour` UTC. */
function walk(n: number, hour: number): Entry {
  const start = Date.parse(`2027-01-15T${hour}:00:00Z`);
  return {
    ...buildDiaper({ id: `0000000${n}-0000-4000-8000-000000000000` }),
    kind: 'outing',
    details: { type: 'walk' },
    start,
    startZone: NY,
    end: start + 10 * MIN,
    endZone: NY,
    running: 0,
  } as Entry;
}
/** Time outside at `ticks` moments one second apart. */
const overTicks = (entries: Entry[], ticks = 5) =>
  Array.from({ length: ticks }, (_, i) => summarizeDay(entries, DAY, NOW + i * 1000, 'us').outsideMs);

beforeEach(() => vi.mocked(validateEntry).mockClear());

describe('S-13 P-09 outings are validated once per data load, not per tick', () => {
  test('S-13.23 P-09 five ticks over three outings validate three times', () => {
    expect(overTicks([walk(1, 14), walk(2, 15), walk(3, 16)])).toEqual(Array(5).fill(30 * MIN));
    expect(validateEntry).toHaveBeenCalledTimes(3);
  });
  test('S-13.23 an invalid outing counts for nothing on every tick and is judged once', () => {
    const bad = { ...walk(2, 15), startZone: 'Not/AZone' } as Entry;
    expect(overTicks([walk(1, 14), bad])).toEqual(Array(5).fill(10 * MIN));
    expect(validateEntry).toHaveBeenCalledTimes(2);
  });
  test('S-13.23 an entry changed by the next data load is judged again, both ways', () => {
    const first = walk(1, 14);
    expect(overTicks([first])).toEqual(Array(5).fill(10 * MIN));
    expect(overTicks([{ ...first, details: { type: 'run' } } as unknown as Entry])).toEqual(Array(5).fill(0));
    expect(overTicks([{ ...first }])).toEqual(Array(5).fill(10 * MIN));
    expect(validateEntry).toHaveBeenCalledTimes(3);
  });
});
