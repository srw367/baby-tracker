// #156c, the weight and height form (design outings-and-growth.md 3 and 9.1, F-10, F-13): its checks, the boxes of an
// edit and the "last reading" lines, all pure. Synthetic data only.
//
// What the implementer must match, in src/ui/view/growth-vm.ts:
//   growthUnits(setting, stored?) -> { weight: 'lb'|'kg', height: 'in'|'cm' }
//   growthBoxes(stored)           -> { weight, ounces, height }   the box texts of an edit ('' for a missing value)
//   checkGrowth(boxes, units, stored?) -> { details } | { error } 'weight' is the lb or the kg box; ounces is '' in kg.
//                                   With `stored` (an edit), a box left as growthBoxes(stored) gave it keeps its number.
//   lastGrowthText(measure, entry, setting, homeZone, now, phoneZone?) -> string
//
// Hand calculations: 8 oz = 8/16 lb = 0.5; 8.25 oz = 0.515625 lb; 12.5 lb * 0.45359237 = 5.6699 kg;
// 23.5 in * 2.54 = 59.69 cm; 60 cm / 2.54 = 23.622 in.
import { describe, expect, test } from 'vitest';
import { heightText, weightText } from '../../../src/domain/growth';
import type { GrowthDetails, GrowthEntry, Height, Weight } from '../../../src/domain/types';
import { checkGrowth, growthBoxes, growthUnits, lastGrowthText } from '../../../src/ui/view/growth-vm';
import { CHI, DEVICE_ID, NY, eid } from '../../fixtures/export-builders';

const US = { weight: 'lb', height: 'in' } as const;
const METRIC = { weight: 'kg', height: 'cm' } as const;
type Units = { weight: 'lb' | 'kg'; height: 'in' | 'cm' };
const boxes = (weight = '', ounces = '', height = '') => ({ weight, ounces, height });
const lb = (value: number): Weight => ({ value, unit: 'lb' });
const kg = (value: number): Weight => ({ value, unit: 'kg' });
const inch = (value: number): Height => ({ value, unit: 'in' });
const cm = (value: number): Height => ({ value, unit: 'cm' });
const growth = (weight: Weight | null, height: Height | null): GrowthDetails => ({ weight, height });

const detailsOf = (b: ReturnType<typeof boxes>, units: Units = US, stored?: GrowthDetails) => {
  const r = checkGrowth(b, units, stored);
  expect(r, JSON.stringify(b)).not.toHaveProperty('error');
  return (r as { details: GrowthDetails }).details;
};
const errorOf = (b: ReturnType<typeof boxes>, units: Units = US, stored?: GrowthDetails) => {
  const r = checkGrowth(b, units, stored);
  expect(r, JSON.stringify(b)).not.toHaveProperty('details');
  return (r as { error: string }).error;
};

const EMPTY = 'Enter a weight, a height, or both.';
const OUNCES = 'Ounces must be less than 16.';
const WHOLE = 'With ounces, enter whole pounds.';
const POUNDS = 'Enter the pounds.';
const COMMA = 'Use a point for decimals, not a comma.';
const TRAILING = 'Add a digit after the point, or remove the point.';
const DIGITS = 'Enter a number using digits, with a point for decimals.';
const range = (what: 'weight' | 'height', low: number, high: number, unit: string, ask = false) =>
  `Check the ${what}. It must be between ${low} and ${high} ${unit}.${ask ? ' Is the unit right?' : ''}`;

describe('F-10.2 pounds and ounces', () => {
  test('F-10.2 12 lb 8 oz and 23.5 in are stored as 12.5 lb and 23.5 in', () => {
    expect(detailsOf(boxes('12', '8', '23.5'))).toStrictEqual(growth(lb(12.5), inch(23.5)));
  });

  test('F-10.2 ounces may have decimals, down to 0 and just below 16', () => {
    expect(detailsOf(boxes('12', '8.25'))).toStrictEqual(growth(lb(12.515625), null));
    expect(detailsOf(boxes('12', '0'))).toStrictEqual(growth(lb(12), null));
    expect(detailsOf(boxes('12', '15.9')).weight!.value).toBeCloseTo(12.99375, 12);
  });

  test('F-10.2 every tenth of an ounce from 2 lb 0 oz to 60 lb 0 oz is shown as typed', () => {
    const wrong: string[] = [];
    let n = 0;
    for (let pounds = 2; pounds <= 60; pounds += 1) {
      for (let tenth = 0; tenth < (pounds === 60 ? 1 : 160); tenth += 1) {
        const ounces = String(tenth / 10);
        const r = checkGrowth(boxes(String(pounds), ounces), US);
        const shown = 'details' in r ? weightText(r.details.weight, 'us') : r.error;
        if (shown !== `${pounds} lb ${ounces} oz`) wrong.push(`${pounds} lb ${ounces} oz -> ${shown}`);
        n += 1;
      }
    }
    expect(n).toBe(58 * 160 + 1);
    expect(wrong).toEqual([]);
  });

  test('F-10.2 control: 12.999 lb is shown as 13 lb 0 oz, never 16 oz', () => {
    expect(weightText(lb(12.999), 'us')).toBe('13 lb 0 oz');
  });
});

describe('F-10.3 what the boxes refuse', () => {
  test.each([
    ['ounces of 16', boxes('12', '16'), OUNCES],
    ['ounces above 16', boxes('12', '40'), OUNCES],
    ['ounces without pounds', boxes('', '8'), POUNDS],
    ['ounces without pounds beside a height', boxes('', '8', '23.5'), POUNDS],
    ['decimal pounds with ounces', boxes('12.5', '8'), WHOLE],
    ['a comma in the pounds', boxes('12,5'), COMMA],
    ['a comma in the ounces', boxes('12', '8,5'), COMMA],
    ['a comma in the height', boxes('', '', '23,5'), COMMA],
    ['a trailing point in the pounds', boxes('12.'), TRAILING],
    ['a trailing point in the ounces', boxes('12', '8.'), TRAILING],
    ['a trailing point in the height', boxes('12', '8', '23.'), TRAILING],
    ['words as a weight', boxes('about 12'), DIGITS],
    ['words as a height', boxes('12', '8', 'long'), DIGITS],
    ['an exponent', boxes('1e1'), DIGITS],
    ['nothing at all', boxes(), EMPTY],
  ])('F-10.3 %s is refused with its text', (_what, b, text) => {
    expect(errorOf(b)).toBe(text);
  });

  test('F-10.3 negative ounces are refused with the text for ounces of 16 or more', () => {
    expect(errorOf(boxes('12', '-1'))).toBe(OUNCES);
  });

  test('F-10.3 12.53 lb without ounces is accepted as typed', () => {
    expect(detailsOf(boxes('12.53'))).toStrictEqual(growth(lb(12.53), null));
  });

  test('F-10.3 a weight only, a height only and both are saved, the other one null', () => {
    expect(detailsOf(boxes('12'))).toStrictEqual(growth(lb(12), null));
    expect(detailsOf(boxes('', '', '23.5'))).toStrictEqual(growth(null, inch(23.5)));
    expect(detailsOf(boxes('5.67', '', '60'), METRIC)).toStrictEqual(growth(kg(5.67), cm(60)));
  });
});

describe('F-10.4 the limits of a new value', () => {
  test.each([
    ['2 lb', boxes('2'), US, growth(lb(2), null)],
    ['60 lb', boxes('60'), US, growth(lb(60), null)],
    ['1 kg', boxes('1'), METRIC, growth(kg(1), null)],
    ['27 kg', boxes('27'), METRIC, growth(kg(27), null)],
    ['10 in', boxes('', '', '10'), US, growth(null, inch(10))],
    ['48 in', boxes('', '', '48'), US, growth(null, inch(48))],
    ['25 cm', boxes('', '', '25'), METRIC, growth(null, cm(25))],
    ['122 cm', boxes('', '', '122'), METRIC, growth(null, cm(122))],
  ] as const)('F-10.4 %s is accepted, limits included', (_what, b, units, expected) => {
    expect(detailsOf(b, units)).toStrictEqual(expected);
  });

  // "Is the unit right?" exactly when the number fits the other unit's range.
  test.each([
    ['1.999 lb', boxes('1.999'), US, range('weight', 2, 60, 'lb', true)], // fits 1 to 27 kg
    ['0.9 lb', boxes('0.9'), US, range('weight', 2, 60, 'lb')],
    ['60.001 lb', boxes('60.001'), US, range('weight', 2, 60, 'lb')],
    ['125 lb for 12.5', boxes('125'), US, range('weight', 2, 60, 'lb')],
    ['0 lb', boxes('0'), US, range('weight', 2, 60, 'lb')],
    ['-3 lb', boxes('-3'), US, range('weight', 2, 60, 'lb')],
    ['0.999 kg', boxes('0.999'), METRIC, range('weight', 1, 27, 'kg')],
    ['27.001 kg', boxes('27.001'), METRIC, range('weight', 1, 27, 'kg', true)], // fits 2 to 60 lb
    ['61 kg', boxes('61'), METRIC, range('weight', 1, 27, 'kg')],
    ['9.999 in', boxes('', '', '9.999'), US, range('height', 10, 48, 'in')],
    ['48.001 in', boxes('', '', '48.001'), US, range('height', 10, 48, 'in', true)], // fits 25 to 122 cm
    ['59.7 cm typed as inches', boxes('', '', '59.7'), US, range('height', 10, 48, 'in', true)],
    ['125 in', boxes('', '', '125'), US, range('height', 10, 48, 'in')],
    ['24.999 cm', boxes('', '', '24.999'), METRIC, range('height', 25, 122, 'cm', true)], // fits 10 to 48 in
    ['9 cm', boxes('', '', '9'), METRIC, range('height', 25, 122, 'cm')],
    ['122.001 cm', boxes('', '', '122.001'), METRIC, range('height', 25, 122, 'cm')],
  ] as const)('F-10.4 %s is refused without rounding it into range', (_what, b, units, text) => {
    expect(errorOf(b, units)).toBe(text);
  });

  test('F-10.4 pounds with ounces are limited by their sum', () => {
    expect(detailsOf(boxes('2', '0'))).toStrictEqual(growth(lb(2), null));
    expect(detailsOf(boxes('59', '15.9')).weight!.value).toBeCloseTo(59.99375, 12);
    expect(errorOf(boxes('60', '0.1'))).toMatch(/^Check the weight\. It must be between 2 and 60 lb\./);
    expect(errorOf(boxes('1', '15.9'))).toMatch(/^Check the weight\. It must be between 2 and 60 lb\./);
  });

  test('F-10.4 one bad value refuses the whole entry', () => {
    expect(errorOf(boxes('12', '8', '59.7'))).toBe(range('height', 10, 48, 'in', true));
    expect(errorOf(boxes('125', '', '23.5'))).toBe(range('weight', 2, 60, 'lb'));
  });
});

describe('F-10.8 the units and boxes of an edit', () => {
  test('F-13 a new entry takes its units from the Settings unit', () => {
    expect(growthUnits('us')).toStrictEqual(US);
    expect(growthUnits('metric')).toStrictEqual(METRIC);
  });

  test.each(['us', 'metric'] as const)('F-10.8 an edit keeps each stored unit with Settings on %s', (setting) => {
    expect(growthUnits(setting, growth(lb(12.5), cm(60)))).toStrictEqual({ weight: 'lb', height: 'cm' });
    expect(growthUnits(setting, growth(kg(5.67), inch(23.5)))).toStrictEqual({ weight: 'kg', height: 'in' });
  });

  test('F-10.8 a value the entry does not have takes the Settings unit', () => {
    expect(growthUnits('metric', growth(lb(12.5), null))).toStrictEqual({ weight: 'lb', height: 'cm' });
    expect(growthUnits('us', growth(null, cm(60)))).toStrictEqual({ weight: 'lb', height: 'cm' });
  });

  test('F-10.8 the boxes show the stored values, pounds split into lb and oz', () => {
    expect(growthBoxes(growth(lb(12.5), inch(23.5)))).toStrictEqual(boxes('12', '8', '23.5'));
    expect(growthBoxes(growth(kg(5.67), cm(60)))).toStrictEqual(boxes('5.67', '', '60'));
    expect(growthBoxes(growth(null, inch(23.5)))).toStrictEqual(boxes('', '', '23.5'));
    expect(growthBoxes(growth(kg(5.67), null))).toStrictEqual(boxes('5.67', '', ''));
  });
});

describe('F-10.5 F-10.8 what an edit saves', () => {
  // None of these can be typed back from what the boxes would round them to, and the second pair is outside the limits.
  test.each([
    ['many decimals', growth(lb(12.53), inch(23.456789))],
    ['outside the US limits', growth(lb(70.0001), inch(59.7))],
    ['outside the metric limits', growth(kg(0.123456789), cm(200.123456))],
    ['a weight only', growth(lb(1.23456), null)],
    ['a height only', growth(null, cm(10.005))],
  ])('F-10.5 F-10.8 untouched boxes keep the stored numbers exactly: %s', (_what, stored) => {
    expect(detailsOf(growthBoxes(stored), growthUnits('us', stored), stored)).toStrictEqual(stored);
  });

  test('F-10.8 changing the height keeps an out-of-limits weight as stored', () => {
    const stored = growth(lb(70.0001), inch(23.456789));
    expect(detailsOf({ ...growthBoxes(stored), height: '24' }, US, stored)).toStrictEqual(growth(lb(70.0001), inch(24)));
  });

  test('F-10.8 changing the ounces changes the weight and leaves the height', () => {
    const stored = growth(lb(12.5), inch(23.456789));
    expect(detailsOf({ ...growthBoxes(stored), ounces: '12' }, US, stored)).toStrictEqual(growth(lb(12.75), inch(23.456789)));
  });

  test('F-10.4 F-10.8 a changed value outside the limits is refused, also when the stored one was outside', () => {
    const stored = growth(lb(70), inch(23.5));
    expect(errorOf({ ...growthBoxes(stored), weight: '71' }, US, stored)).toBe(range('weight', 2, 60, 'lb'));
    expect(errorOf({ ...growthBoxes(stored), height: '59.7' }, US, stored)).toBe(range('height', 10, 48, 'in', true));
  });

  test('F-10.8 one of two values can be cleared, not both', () => {
    const stored = growth(lb(12.5), inch(23.5));
    expect(detailsOf(boxes('', '', '23.5'), US, stored)).toStrictEqual(growth(null, inch(23.5)));
    expect(detailsOf(boxes('12', '8', ''), US, stored)).toStrictEqual(growth(lb(12.5), null));
    expect(errorOf(boxes(), US, stored)).toBe(EMPTY);
  });

  test('F-10.8 a missing value can be added, and is limit-checked', () => {
    const stored = growth(lb(12.5), null);
    expect(detailsOf({ ...growthBoxes(stored), height: '23.5' }, US, stored)).toStrictEqual(growth(lb(12.5), inch(23.5)));
    expect(errorOf({ ...growthBoxes(stored), height: '9' }, US, stored)).toBe(range('height', 10, 48, 'in'));
  });
});

// "Now" is Dec 23, 11:00 AM EST (16:00Z).
const NOW = Date.UTC(2026, 11, 23, 16, 0);
const reading = (start: number, details: GrowthDetails = growth(lb(12.5), inch(23.5)), startZone = NY): GrowthEntry => ({
  id: eid(1), kind: 'growth', schemaVersion: 4, createdBy: DEVICE_ID, createdAt: start, updatedAt: start, rev: null,
  deleted: 0, start, startZone, end: null, endZone: null, running: 0,
  location: { placeId: 'home', name: 'Home' }, comment: '', details,
});

describe('F-13.20 the last reading lines', () => {
  const dec3 = reading(Date.UTC(2026, 11, 3, 15, 0)); // Dec 3, 10:00 AM EST, 20 days and 1 h before NOW

  test('F-13.20 F-10.7 the US lines, as the design writes them', () => {
    expect(lastGrowthText('weight', dec3, 'us', NY, NOW)).toBe('Last weight \u00b7 Dec 3, 10:00 AM \u00b7 20 days ago \u00b7 12 lb 8 oz');
    expect(lastGrowthText('height', dec3, 'us', NY, NOW)).toBe('Last height \u00b7 Dec 3, 10:00 AM \u00b7 20 days ago \u00b7 23.5 in');
  });

  test('F-13.20 the metric setting shows kg and cm, and the record does not change', () => {
    const before = structuredClone(dec3);
    expect(lastGrowthText('weight', dec3, 'metric', NY, NOW)).toBe('Last weight \u00b7 Dec 3, 10:00 AM \u00b7 20 days ago \u00b7 5.67 kg');
    expect(lastGrowthText('height', dec3, 'metric', NY, NOW)).toBe('Last height \u00b7 Dec 3, 10:00 AM \u00b7 20 days ago \u00b7 59.7 cm');
    expect(dec3).toStrictEqual(before);
  });

  test('F-13.20 a kg and cm entry reads in lb, oz and in with the US setting', () => {
    const e = reading(dec3.start, growth(kg(5.67), cm(60)));
    expect(lastGrowthText('weight', e, 'us', NY, NOW)).toMatch(/ \u00b7 12 lb 8 oz$/);
    expect(lastGrowthText('height', e, 'us', NY, NOW)).toMatch(/ \u00b7 23\.62 in$/);
    expect(heightText(cm(60), 'us')).toBe('23.62 in');
  });

  test('F-10.7 a reading under two days old says hours and minutes', () => {
    const e = reading(NOW - (20 * 60 + 5) * 60_000); // Dec 22, 2:55 PM EST
    expect(lastGrowthText('weight', e, 'us', NY, NOW)).toBe('Last weight \u00b7 Dec 22, 2:55 PM \u00b7 20 h 5 min ago \u00b7 12 lb 8 oz');
  });

  test('F-10.7 D-11 a reading just before home midnight is dated by the home day', () => {
    const e = reading(Date.UTC(2026, 11, 3, 4, 30)); // Dec 2, 11:30 PM EST
    expect(lastGrowthText('weight', e, 'us', NY, NOW)).toBe('Last weight \u00b7 Dec 2, 11:30 PM \u00b7 20 days ago \u00b7 12 lb 8 oz');
  });

  test('F-10.7 D-10 D-11 a reading logged in another zone also shows its local time', () => {
    const e = reading(dec3.start, dec3.details, CHI);
    expect(lastGrowthText('weight', e, 'us', NY, NOW)).toBe('Last weight \u00b7 Dec 3, 10:00 AM (9:00 AM CST) \u00b7 20 days ago \u00b7 12 lb 8 oz');
  });

  test('F-10.7 D-11 with the phone in another zone than home, the home clock names its zone', () => {
    expect(lastGrowthText('weight', dec3, 'us', NY, NOW, CHI)).toBe('Last weight \u00b7 Dec 3, 10:00 AM ET \u00b7 20 days ago \u00b7 12 lb 8 oz');
  });

  test('F-10.7 D-10 across the spring clock change the age is elapsed time and the clock is each day its own', () => {
    // Mar 10, 10:00 AM EST (15:00Z) to Mar 20, 10:00 AM EDT (14:00Z): 9 days and 23 h.
    const e = reading(Date.UTC(2027, 2, 10, 15, 0));
    expect(lastGrowthText('weight', e, 'us', NY, Date.UTC(2027, 2, 20, 14, 0)))
      .toBe('Last weight \u00b7 Mar 10, 10:00 AM \u00b7 9 days ago \u00b7 12 lb 8 oz');
  });
});

describe('F-10 no text judges the baby', () => {
  test('F-10 refusals and last lines say nothing about what a value means', () => {
    const texts = [
      errorOf(boxes()), errorOf(boxes('1.5')), errorOf(boxes('125')), errorOf(boxes('', '', '9')), errorOf(boxes('', '', '59.7')),
      errorOf(boxes('12', '16')), errorOf(boxes('12.5', '8')), errorOf(boxes('', '8')),
      lastGrowthText('weight', reading(NOW - 3 * 86_400_000, growth(lb(3), null)), 'us', NY, NOW),
      lastGrowthText('height', reading(NOW - 3 * 86_400_000, growth(null, inch(47))), 'us', NY, NOW),
    ];
    for (const t of texts) {
      expect(t).not.toMatch(/normal|healthy|percentile|average|expected|typical|overweight|underweight|too (low|high|small|big|light|heavy|short|tall)|gain|lost|grow(n|ing)|good|concern|doctor/i);
    }
  });
});
