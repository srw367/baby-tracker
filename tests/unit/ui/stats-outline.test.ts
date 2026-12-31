// #315: very small outlined bars (S-19.2; design stats-and-charts.md 6.3). barsChart is drawn into a stand-in for the
// document, and the heights are read from the paths it makes. A height here includes the outline: 1.5 px on a bar that
// is not in the average, 1 px on the box of a zero (ui/styles/stats.css).
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { barsChart } from '../../../src/ui/charts/bars';
import type { BarsVm } from '../../../src/ui/charts/bars';
import { HOUR, MIN } from '../../fixtures/builders';
import type { DayState } from '../../../src/domain/stats/days';

interface El {
  tag: string;
  attrs: Record<string, string>;
  children: unknown[];
  setAttribute(k: string, v: string): void;
  append(...c: unknown[]): void;
}

beforeEach(() => {
  vi.stubGlobal('document', {
    createElementNS: (_ns: string, tag: string): El => ({
      tag,
      attrs: {},
      children: [],
      setAttribute(k, v) {
        this.attrs[k] = v;
      },
      append(...c) {
        this.children.push(...c);
      },
    }),
  });
});
afterEach(() => vi.unstubAllGlobals());

/** The bars of one column, bottom up, as top and bottom in px, the outline included. The axis goes to 15 h or more. */
function drawn(parts: number[], state: DayState): { top: number; bottom: number; height: number }[] {
  const vm: BarsVm = {
    title: 'T',
    unit: 'time',
    columns: [
      { day: '2027-01-10', state, parts, text: '' },
      { day: '2027-01-11', state: 'counted', parts: [14 * HOUR], text: '' },
    ],
    series: [],
    average: null,
    notes: [],
    table: { head: [], rows: [] },
  };
  const svg = barsChart(vm, 328) as unknown as El;
  const paths = svg.children.filter((c): c is El => (c as El).tag === 'path' && !!(c as El).attrs.class?.startsWith('bar'));
  return paths.slice(0, -1).map((p) => {
    const cls = p.attrs.class!;
    const stroke = cls.includes('zero') ? 1 : cls.includes('hollow') ? 1.5 : 0;
    // 'M{x} {bottom}V..Q{x} {top} ..' as bars.ts draws a box.
    const m = /^M\S+ (\S+?)V\S+?Q\S+ (\S+?) /.exec(p.attrs.d!)!;
    const bottom = Number(m[1]) + stroke / 2;
    const top = Number(m[2]) - stroke / 2;
    return { top, bottom, height: bottom - top };
  });
}

describe('S-19.2 very small outlined bars', () => {
  test.each([1, 2])('S-19.2 an outlined part of %d min is 6 px high', (min) => {
    const [bar] = drawn([min * MIN], 'partial');
    expect(bar!.height).toBeCloseTo(6, 1);
  });

  test.each(['today', 'first', 'none'] as const)('S-19.2 also on a day that is %s', (state) => {
    expect(drawn([MIN], state)[0]!.height).toBeCloseTo(6, 1);
  });

  test('S-19.2 a part on top of it moves up with it', () => {
    const [night, nap] = drawn([MIN, 2 * HOUR], 'partial');
    expect(night!.height).toBeCloseTo(6, 1);
    expect(nap!.bottom).toBeLessThanOrEqual(night!.top);
    expect(night!.top - nap!.bottom).toBeLessThanOrEqual(2);
  });

  test('S-19.2 a small outlined part on top of a large one is 6 px high too', () => {
    const [, nap] = drawn([2 * HOUR, MIN], 'partial');
    expect(nap!.height).toBeCloseTo(6, 1);
  });

  test('S-19.2 a zero that is in no average stays a box of 4 px', () => {
    expect(drawn([0], 'partial')[0]!.height).toBeCloseTo(4, 1);
  });

  test('S-19.2 a solid part of 1 min keeps 1 px', () => {
    expect(drawn([MIN], 'counted')[0]!.height).toBeCloseTo(1, 1);
  });

  test('S-19.2 an outlined part that is high enough already keeps its height', () => {
    // 3 h on an axis of 15 h and 110 px is 22 px.
    expect(drawn([3 * HOUR], 'partial')[0]!.height).toBeCloseTo(22, 0);
  });
});
