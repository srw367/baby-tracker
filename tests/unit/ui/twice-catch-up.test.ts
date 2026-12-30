// F-22.70 (docs/design/same-event.md 2.1): Catch up takes the 10-minute constant from the rule of D-12 and keeps its own,
// wider warnings. These pass before the feature exists: they pin that the warnings don't change.
import { describe, expect, test } from 'vitest';
import type { Entry } from '../../../src/domain/types';
import { SAME_TIME_MS } from '../../../src/domain/same-event';
import { checkCatchUp, DUPLICATE_WINDOW_MS } from '../../../src/ui/view/catch-up-vm';
import { localDay } from '../../../src/ui/view/time-vm';
import { buildBottle, buildDiaper, MIN, NOW, NY } from '../../fixtures/builders';

// 8:00 PM EST on 15 Jan 2027, two hours before NOW.
const EIGHT_PM = Date.parse('2027-01-16T01:00:00Z');
const toggle = { ampm: 'PM' as const, explicit: false };
const row = (kind: 'diaper' | 'bottle', over: Record<string, unknown> = {}) => ({
  key: 'r1', kind, startText: '8:00', startToggle: toggle, endText: '', endToggle: toggle,
  diaperType: 'wet', amountText: '4', milk: 'formula', sleepType: null, rating: null, side: null, ...over,
});
const warnings = (r: ReturnType<typeof row>, existing: Entry[]) =>
  checkCatchUp([r] as never, { day: localDay(NOW, NY), zone: NY, now: NOW, unit: 'us', existing } as never).warnings.map((w) => w.code);

describe('F-22.70 Catch up warns as before', () => {
  test('F-22.70 the window is the constant of the D-12 rule', () => {
    expect(DUPLICATE_WINDOW_MS).toBe(SAME_TIME_MS);
  });
  test('F-22.70 a diaper of another type 10 minutes away still warns', () => {
    const dirty = buildDiaper({ start: EIGHT_PM + 10 * MIN, details: { type: 'dirty' } });
    expect(warnings(row('diaper'), [dirty])).toEqual(['possible-duplicate']);
  });
  test('F-22.70 1 ms over 10 minutes does not', () => {
    expect(warnings(row('diaper'), [buildDiaper({ start: EIGHT_PM + 10 * MIN + 1 })])).toEqual([]);
  });
  test('F-22.70 a bottle of the other milk still warns', () => {
    const other = buildBottle({ start: EIGHT_PM, details: { method: 'bottle', milk: 'breast_milk', amount: { value: 2, unit: 'oz' } } });
    expect(warnings(row('bottle'), [other])).toEqual(['possible-duplicate']);
  });
});
