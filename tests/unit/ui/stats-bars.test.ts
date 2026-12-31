// #288 piece 3a: the pure drawing helpers of ui/charts/bars.ts (S-01.10; design stats-and-charts.md 6; ADR 0083;
// wireframe charts/2-sleep-light.png). Pixels are from the top of the plot; `height` is the baseline.
//
//   axisSteps(max, unit) -> the labelled values, from 0 up to at least max
//   stack(parts, top, height) -> { y, height } per part, bottom up, where `top` is the value at y = 0
//   columnSlots(count, width) -> { x, width } per column, left to right
//   nearestColumn(slots, x) -> index of the column whose centre is nearest
import { describe, expect, test } from 'vitest';
import { axisSteps, columnSlots, nearestColumn, stack } from '../../../src/ui/charts/bars';
import { HOUR, MIN } from '../../fixtures/builders';

const h = (hours: number) => hours * HOUR;

describe('S-01.10 axis steps', () => {
  test('S-01.10 the two sleep charts of the wireframe: 0 5 10 15 h and 0 4 8 h', () => {
    expect(axisSteps(h(13.5), 'time')).toEqual([0, h(5), h(10), h(15)]);
    expect(axisSteps(h(7), 'time')).toEqual([0, h(4), h(8)]);
  });

  test.each([
    ['time', 20 * MIN],
    ['time', h(1)],
    ['time', h(9)],
    ['time', h(16)],
    ['time', h(25)],
    ['count', 1],
    ['count', 7],
    ['count', 23],
    ['volume', 31],
  ] as const)('S-01.10 %s up to %d: from 0, even steps, 2 or 3 lines above 0, reaching the highest value', (unit, max) => {
    const steps = axisSteps(max, unit);
    expect([3, 4]).toContain(steps.length);
    expect(steps[0]).toBe(0);
    const step = steps[1]!;
    expect(step).toBeGreaterThan(0);
    steps.forEach((value, i) => expect(value).toBeCloseTo(i * step, 6));
    expect(steps.at(-1)!).toBeGreaterThanOrEqual(max);
    if (unit === 'count') expect(steps.every(Number.isInteger)).toBe(true);
  });

  test.each(['time', 'count', 'volume'] as const)('S-01.10 %s with nothing to show still has an axis above 0', (unit) => {
    const steps = axisSteps(0, unit);
    expect(steps[0]).toBe(0);
    expect(steps.at(-1)!).toBeGreaterThan(0);
  });
});

describe('S-01.10 scale and stacked segments', () => {
  test('S-01.10 10 h night and 3 h nap on a 15 h axis of 150 px', () => {
    const [nightPart, napPart] = stack([h(10), h(3)], h(15), 150);
    expect(nightPart!.y + nightPart!.height).toBeCloseTo(150, 6); // on the baseline
    expect(Math.abs(nightPart!.y - 50)).toBeLessThanOrEqual(1);
    expect(Math.abs(napPart!.y - 20)).toBeLessThanOrEqual(1);
    const space = nightPart!.y - (napPart!.y + napPart!.height);
    expect(space).toBeGreaterThanOrEqual(1);
    expect(space).toBeLessThanOrEqual(3);
  });

  test('S-01.10 a real zero is a short mark on the baseline', () => {
    const marks = stack([0], h(15), 150);
    expect(marks).toHaveLength(1);
    expect(marks[0]!.height).toBeGreaterThan(0);
    expect(marks[0]!.height).toBeLessThanOrEqual(6);
    expect(marks[0]!.y + marks[0]!.height).toBeCloseTo(150, 6);
  });

  test('S-01.10 a part of 0 under another takes no room: the nap stands on the baseline', () => {
    const [nightPart, napPart] = stack([0, h(3)], h(15), 150);
    expect(nightPart!.height).toBe(0);
    expect(napPart!.y + napPart!.height).toBeCloseTo(150, 6);
    expect(Math.abs(napPart!.height - 30)).toBeLessThanOrEqual(1);
  });
});

describe('S-01.10 columns', () => {
  test.each([
    [7, 254],
    [7, 346],
    [30, 254],
    [30, 309],
    [92, 254],
  ])('S-01.10 %d columns in %d px: equal, in order, apart and inside', (count, width) => {
    const slots = columnSlots(count, width);
    expect(slots).toHaveLength(count);
    expect(slots[0]!.x).toBeGreaterThanOrEqual(0);
    expect(slots.at(-1)!.x + slots.at(-1)!.width).toBeLessThanOrEqual(width + 0.001);
    slots.forEach((s, i) => {
      expect(s.width).toBeGreaterThan(0);
      expect(s.width).toBeCloseTo(slots[0]!.width, 6);
      if (i > 0) expect(s.x).toBeGreaterThanOrEqual(slots[i - 1]!.x + slots[i - 1]!.width - 0.001);
    });
  });

  test('S-01.10 a tap picks the nearest column, also left of the first and right of the last', () => {
    const slots = columnSlots(30, 300);
    const centre = (i: number) => slots[i]!.x + slots[i]!.width / 2;
    expect(nearestColumn(slots, 0)).toBe(0);
    expect(nearestColumn(slots, 300)).toBe(29);
    for (const i of [0, 13, 29]) expect(nearestColumn(slots, centre(i))).toBe(i);
    expect(nearestColumn(slots, (centre(4) + centre(5)) / 2 + 0.5)).toBe(5);
  });
});
