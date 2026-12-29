// #156b, version 4 (outings-and-growth.md 2 and 9, ADR 0051, ADR 0052): validation and field-by-field rebuild of the
// kinds `growth` and `outing`. The 2 to 60 lb style limits are for the form only, so nothing here applies them (decision
// 326, design 2). Synthetic data only.
import { describe, expect, test } from 'vitest';
import { cleanDetails, rebuildEntry } from '../../../src/domain/rebuild';
import type { Entry } from '../../../src/domain/types';
import { validateEntry } from '../../../src/domain/validate';
import { HOUR, MIN, NOW, NY, type Rec } from '../../fixtures/export-builders';
import { fGrowth, fOuting, fRunningOuting, GROWTH } from '../../fixtures/growth-outing';

const user = { now: NOW, mode: 'user' } as const;
const imported = { now: 0, mode: 'import' } as const;
const MODES = [user, imported] as const;

const issues = (r: Rec, ctx: { now: number; mode: 'user' | 'import' } = user) => validateEntry(r as unknown as Entry, ctx);
const fields = (r: Rec) => issues(r).map((i) => i.field);
/** Refused in both modes, and only because of the details. */
function expectDetailsRefused(details: Rec, label: string): void {
  for (const ctx of MODES) {
    const found = issues(fGrowth(1, details), ctx);
    expect(found.length, `${label} (${ctx.mode})`).toBeGreaterThan(0);
    expect(found.filter((i) => !i.field.startsWith('details')), `${label} (${ctx.mode})`).toEqual([]);
  }
}
const expectAccepted = (r: Rec, label = '') => {
  for (const ctx of MODES) expect(issues(r, ctx), `${label} (${ctx.mode})`).toEqual([]);
};

describe('F-10.1 a growth entry holds a weight, a height or both', () => {
  test.each([
    ['both, lb and in', {}],
    ['weight only', { height: null }],
    ['height only', { weight: null }],
    ['both, kg and cm', { weight: { value: 5.5, unit: 'kg' }, height: { value: 63.5, unit: 'cm' } }],
    ['mixed units', { weight: { value: 5.5, unit: 'kg' }, height: { value: 23.5, unit: 'in' } }],
  ])('F-10.1 %s is valid', (label, details) => {
    expectAccepted(fGrowth(1, details), label);
  });

  test('F-10.1 neither weight nor height is refused as details/required', () => {
    for (const ctx of MODES) {
      expect(issues(fGrowth(1, { weight: null, height: null }), ctx)).toEqual([{ field: 'details', code: 'required' }]);
    }
  });

  const BAD: Array<[string, unknown]> = [
    ['zero', 0],
    ['negative', -1],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['-Infinity', Number.NEGATIVE_INFINITY],
    ['text', '12.5'],
    ['null', null],
    ['missing', undefined],
  ];
  test.each(BAD)('F-10.1 a weight or height value that is %s is refused', (label, value) => {
    expectDetailsRefused({ weight: { value, unit: 'lb' } }, `weight ${label}`);
    expectDetailsRefused({ height: { value, unit: 'in' } }, `height ${label}`);
  });

  test.each(['oz', 'g', 'in', '', 'LB', undefined])('F-10.1 a weight in the unit %j is refused', (unit) => {
    expectDetailsRefused({ weight: { value: 12, unit } }, `weight ${String(unit)}`);
  });

  test.each(['lb', 'ft', 'mm', '', 'IN', undefined])('F-10.1 a height in the unit %j is refused', (unit) => {
    expectDetailsRefused({ height: { value: 23, unit } }, `height ${String(unit)}`);
  });

  test.each([
    ['a number', 12.5],
    ['a string', '12 lb'],
    ['an array', [12.5, 'lb']],
    ['missing', undefined],
  ])('F-10.1 a weight or height that is %s instead of null or a quantity is refused', (label, value) => {
    expectDetailsRefused({ weight: value }, `weight ${label}`);
    expectDetailsRefused({ height: value }, `height ${label}`);
  });

  test('F-10.1 a growth entry is a point in time: an end or a running flag is refused', () => {
    expect(issues(fGrowth(1, {}, { end: NOW, endZone: NY }))).toContainEqual({ field: 'end', code: 'must-be-null' });
    expect(issues(fGrowth(1, {}, { running: 1 }))).toContainEqual({ field: 'running', code: 'not-a-timer' });
  });

  test('F-10.1 D-10 the zone rule is the one of sleep: an offset zone is accepted, a made-up one is not', () => {
    expectAccepted(fGrowth(1, {}, { startZone: '+05:45' }), 'offset zone');
    expect(fields(fGrowth(1, {}, { startZone: 'Not/AZone' }))).toEqual(['startZone']);
  });
});

describe('F-10.5 the form limits do not apply to stored or imported values', () => {
  test.each([
    ['under 2 lb', { weight: { value: 0.5, unit: 'lb' } }],
    ['over 60 lb', { weight: { value: 500, unit: 'lb' } }],
    ['under 1 kg', { weight: { value: 0.2, unit: 'kg' } }],
    ['over 27 kg', { weight: { value: 200, unit: 'kg' } }],
    ['under 10 in', { height: { value: 3, unit: 'in' } }],
    ['over 48 in', { height: { value: 99, unit: 'in' } }],
    ['under 25 cm', { height: { value: 4, unit: 'cm' } }],
    ['over 122 cm', { height: { value: 1000, unit: 'cm' } }],
  ])('F-10.5 a value %s is a valid record', (label, details) => {
    expectAccepted(fGrowth(1, details), label);
  });
});

describe('F-10.11 a finite value that overflows when converted is refused', () => {
  // Pounds * 160 must be finite (design 2). 1e306 * 160 = 1.6e308 is; 1.2e306 * 160 = 1.92e308 is not.
  // kg: 5e305 / 0.45359237 * 160 = 1.76e308 is finite; 6e305 gives 2.1e308, which is not.
  // Height in the other unit: 7e307 in * 2.54 = 1.78e308 is finite; 7.2e307 in gives 1.83e308, which is not.
  test.each([
    ['1.7e308 lb', { weight: { value: 1.7e308, unit: 'lb' } }],
    ['1.2e306 lb', { weight: { value: 1.2e306, unit: 'lb' } }],
    ['5e307 kg', { weight: { value: 5e307, unit: 'kg' } }],
    ['6e305 kg', { weight: { value: 6e305, unit: 'kg' } }],
    ['1.7e308 in', { height: { value: 1.7e308, unit: 'in' } }],
    ['7.2e307 in', { height: { value: 7.2e307, unit: 'in' } }],
  ])('F-10.11 %s is refused on write and on import', (label, details) => {
    expectDetailsRefused(details, label);
  });

  test.each([
    ['1e306 lb', { weight: { value: 1e306, unit: 'lb' } }],
    ['5e305 kg', { weight: { value: 5e305, unit: 'kg' } }],
    ['7e307 in', { height: { value: 7e307, unit: 'in' } }],
  ])('F-10.11 %s still converts, so it is a valid record', (label, details) => {
    expectAccepted(fGrowth(1, details), label);
  });
});

describe('F-10.10 growth details are rebuilt field by field', () => {
  const EXACT = { weight: { value: 12.5, unit: 'lb' }, height: { value: 23.5, unit: 'in' } };

  test('F-10.10 extra keys at every level are dropped', () => {
    const got = cleanDetails('growth', {
      weight: { value: 12.5, unit: 'lb', ounces: 8 },
      height: { value: 23.5, unit: 'in', note: 'x' },
      headCircumference: { value: 40, unit: 'cm' },
    });
    expect(got).toStrictEqual(EXACT);
  });

  test('F-10.10 null stays null', () => {
    expect(cleanDetails('growth', { weight: null, height: null, x: 1 })).toStrictEqual({ weight: null, height: null });
  });

  test('F-10.10 __proto__, constructor and prototype keys from a file reach neither the record nor a prototype', () => {
    const hostile = JSON.parse(
      '{"weight":{"value":12.5,"unit":"lb","__proto__":{"polluted":1},"constructor":2},' +
        '"height":{"value":23.5,"unit":"in","prototype":3},"__proto__":{"weight":null},"constructor":4}',
    ) as unknown;
    const got = cleanDetails('growth', hostile) as { weight: object; height: object };
    expect(got).toStrictEqual(EXACT);
    expect(Object.keys(got)).toEqual(['weight', 'height']);
    expect(Object.keys(got.weight)).toEqual(['value', 'unit']);
    expect(Object.getPrototypeOf(got)).toBe(Object.prototype);
    expect(({} as { polluted?: number }).polluted).toBeUndefined();
  });

  test('F-10.10 inherited properties are not data, at either level', () => {
    const inheritedDetails = Object.create(EXACT) as unknown;
    expect(cleanDetails('growth', inheritedDetails)).toStrictEqual({ weight: undefined, height: undefined });
    const got = cleanDetails('growth', { weight: Object.create({ value: 12.5, unit: 'lb' }), height: null });
    expect(got).toStrictEqual({ weight: { value: undefined, unit: undefined }, height: null });
  });

  test.each([
    ['weight', { height: { value: 23.5, unit: 'in' } }],
    ['height', { weight: { value: 12.5, unit: 'lb' } }],
  ])('F-10.10 a missing %s stays undefined and is refused, not filled with null', (missing, details) => {
    const rebuilt = rebuildEntry({ ...fGrowth(1), details }) as Rec;
    expect(rebuilt.details).toHaveProperty(missing, undefined);
    expect(fields(rebuilt).length).toBeGreaterThan(0);
    expect(fields(rebuilt).filter((f) => !f.startsWith('details'))).toEqual([]);
  });

  test('F-10.10 rebuildEntry gives exactly the fixed fields of a growth entry, in the usual order', () => {
    const rebuilt = rebuildEntry({ ...fGrowth(1), stray: 1, details: { ...GROWTH, stray: 1 } }) as Rec;
    expect(rebuilt).toStrictEqual(fGrowth(1));
    expect(Object.keys(rebuilt)).toEqual(Object.keys(fGrowth(1)));
  });
});

describe('F-14.1 validation and rebuild of an outing', () => {
  test.each(['outing', 'walk'])('F-14.1 a stopped and a running %s are valid', (type) => {
    expectAccepted(fOuting(1, type), 'stopped');
    expectAccepted(fRunningOuting(2, type), 'running');
  });

  test('F-14.1 a stopped outing needs an end, a running one has none', () => {
    expect(issues(fOuting(1, 'walk', { end: null, endZone: null }))).toEqual([{ field: 'end', code: 'required' }]);
    expect(issues(fRunningOuting(1, 'walk', { end: NOW, endZone: NY }))).toEqual([{ field: 'end', code: 'running-with-end' }]);
    expect(issues(fOuting(1, 'walk', { end: NOW, endZone: null }))).toContainEqual({ field: 'endZone', code: 'missing' });
  });

  test('F-14.1 exactly 24 h is accepted, one millisecond more is refused', () => {
    const start = NOW - 25 * HOUR;
    expectAccepted(fOuting(1, 'walk', { start, end: start + 24 * HOUR }), '24 h');
    expect(issues(fOuting(1, 'walk', { start, end: start + 24 * HOUR + 1 }))).toEqual([{ field: 'end', code: 'too-long' }]);
  });

  test.each(['run', 'Walk', 'hike', '', null, undefined, 1])('F-14.1 the type %j is refused', (type) => {
    for (const ctx of MODES) {
      expect(issues(fOuting(1, 'walk', { details: { type } }), ctx)).toEqual([{ field: 'details.type', code: 'bad-value' }]);
    }
  });

  test('F-14.1 an end before the start is refused', () => {
    expect(issues(fOuting(1, 'walk', { end: NOW - 2 * HOUR - MIN }))).toEqual([{ field: 'end', code: 'before-start' }]);
  });

  test('F-14.1 D-10 the zone rule is the one of sleep, so an odd phone zone never blocks Stop', () => {
    expectAccepted(fOuting(1, 'walk', { startZone: '+05:45', endZone: '+05:45' }), 'offset zone');
    expect(fields(fOuting(1, 'walk', { endZone: 'Not/AZone' }))).toEqual(['endZone']);
  });

  test('F-14.1 rebuild keeps only the type: extra, inherited and __proto__ keys are dropped', () => {
    const hostile = JSON.parse('{"type":"walk","gps":{"lat":1},"__proto__":{"polluted":1}}') as unknown;
    expect(cleanDetails('outing', hostile)).toStrictEqual({ type: 'walk' });
    expect(cleanDetails('outing', Object.create({ type: 'walk' }))).toStrictEqual({ type: undefined });
    expect(rebuildEntry({ ...fOuting(1), details: { type: 'walk', stray: 1 }, stray: 1 })).toStrictEqual(fOuting(1));
  });
});
