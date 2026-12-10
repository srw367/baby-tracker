// #33 solids (docs/design/solids.md 2, 4, 13): validateEntry for kind 'solids'. F-18.2 to F-18.10, P-09.S17 (pure part).
// Issue codes are the design's `field/code` strings (solids.md 4). Synthetic data only.
import { describe, expect, test } from 'vitest';
import type { Entry } from '../../../src/domain/types';
import { validateEntry } from '../../../src/domain/validate';
import { buildSolids, NOW, NY } from '../../fixtures/builders';

const user = { now: NOW, mode: 'user' as const };
const imported = { now: NOW, mode: 'import' as const };
const codes = (e: unknown, ctx: { now: number; mode: 'user' | 'import' } = user) =>
  validateEntry(e as Entry, ctx).map((i) => `${i.field}/${i.code}`);
/** A valid solids entry with `details` changed (a plain object, so tests can build invalid ones). */
const withDetails = (d: Record<string, unknown>) => {
  const base = buildSolids();
  return { ...base, details: { ...base.details, ...d } };
};
const withAmount = (amount: unknown) => withDetails({ amount });

describe('F-18 a valid solids entry', () => {
  test('F-18.1 the builder example (banana, liking 4, scale 3, formula, reaction none) is valid in both modes', () => {
    expect(codes(buildSolids())).toEqual([]);
    expect(codes(buildSolids(), imported)).toEqual([]);
  });
  test('F-18.1 a record with null liking, null amount and null mixedWith is valid ("not recorded")', () => {
    expect(codes(withDetails({ liking: null, amount: null, mixedWith: null }))).toEqual([]);
  });
});

describe('F-18.2 reaction', () => {
  test.each(['none', 's', 'm', 'l'])('F-18.2 reaction %j is accepted', (reaction) => {
    expect(codes(withDetails({ reaction }))).toEqual([]);
  });
  test.each(['S', 'small', '', null, 1])('F-18.2 reaction %j is details.reaction/bad-value', (reaction) => {
    expect(codes(withDetails({ reaction }))).toEqual(['details.reaction/bad-value']);
  });
});

describe('F-18.3 the validator does not fill the reaction default', () => {
  test('F-18.3 a record without reaction is details.reaction/bad-value (the default belongs to the repository)', () => {
    const { reaction: _r, ...rest } = buildSolids().details;
    expect(codes({ ...buildSolids(), details: rest })).toEqual(['details.reaction/bad-value']);
  });
});

describe('F-18.4 scale amount', () => {
  test.each([1, 2, 3, 4, 5])('F-18.4 scale %i is accepted', (value) => {
    expect(codes(withAmount({ value, unit: 'scale' }))).toEqual([]);
  });
  test.each([0, 6, 2.5, '3', Number.NaN])('F-18.4 scale %j is details.amount.value/out-of-range', (value) => {
    expect(codes(withAmount({ value, unit: 'scale' }))).toEqual(['details.amount.value/out-of-range']);
  });
});

describe('F-18.5 volume amount (0.1 to 16 oz, 3 to 500 ml, 2 decimals)', () => {
  test.each([
    [0.1, 'oz'],
    [1.5, 'oz'],
    [16, 'oz'],
    [3, 'ml'],
    [30, 'ml'],
    [500, 'ml'],
  ])('F-18.5 %f %s is accepted', (value, unit) => {
    expect(codes(withAmount({ value, unit }))).toEqual([]);
    expect(codes(withAmount({ value, unit }), imported)).toEqual([]);
  });
  test.each([
    [0.09, 'oz'],
    [16.01, 'oz'],
    [0, 'oz'],
    [-1, 'oz'],
    [Number.POSITIVE_INFINITY, 'oz'],
    [2.99, 'ml'],
    [500.01, 'ml'],
  ])('F-18.5 %f %s is details.amount.value/out-of-range', (value, unit) => {
    expect(codes(withAmount({ value, unit }))).toEqual(['details.amount.value/out-of-range']);
  });
  test('F-18.5 1.234 oz is details.amount.value/too-many-decimals', () => {
    expect(codes(withAmount({ value: 1.234, unit: 'oz' }))).toEqual(['details.amount.value/too-many-decimals']);
  });
});

describe('F-18.6 whichever amount is entered', () => {
  test('F-18.6 unit g is details.amount.unit/bad-value', () => {
    expect(codes(withAmount({ value: 3, unit: 'g' }))).toEqual(['details.amount.unit/bad-value']);
  });
  test('F-18.6 a string amount is details.amount/bad-value', () => {
    expect(codes(withAmount('x'))).toEqual(['details.amount/bad-value']);
  });
});

describe('F-18.7 mixed with', () => {
  test.each([null, 'nothing', 'formula', 'breast_milk', 'other'])('F-18.7 mixedWith %j is accepted', (mixedWith) => {
    expect(codes(withDetails({ mixedWith }))).toEqual([]);
  });
  test.each(['Formula', 'water'])('F-18.7 mixedWith %j is details.mixedWith/bad-value', (mixedWith) => {
    expect(codes(withDetails({ mixedWith }))).toEqual(['details.mixedWith/bad-value']);
  });
});

describe('F-18.8 liking', () => {
  test.each([1, 2, 3, 4, 5, null])('F-18.8 liking %j is accepted', (liking) => {
    expect(codes(withDetails({ liking }))).toEqual([]);
  });
  test.each([0, 6, 2.5, '3'])('F-18.8 liking %j is details.liking/bad-value', (liking) => {
    expect(codes(withDetails({ liking }))).toEqual(['details.liking/bad-value']);
  });
});

describe('F-18.9 food name', () => {
  test('F-18.9 80 characters are accepted, 81 are details.food/length', () => {
    expect(codes(withDetails({ food: 'a'.repeat(80) }))).toEqual([]);
    expect(codes(withDetails({ food: 'a'.repeat(81) }))).toEqual(['details.food/length']);
  });
  test('F-18.9 an empty name is details.food/length', () => {
    expect(codes(withDetails({ food: '' }))).toEqual(['details.food/length']);
  });
  test('F-18.9 a name of only a blank braille character (U+2800) is details.food/no-visible', () => {
    expect(codes(withDetails({ food: '\u2800' }))).toEqual(['details.food/no-visible']); // braille blank: not removed by normalising, not visible
  });
  test('F-18.9 a number is details.food/not-string', () => {
    expect(codes(withDetails({ food: 5 }))).toEqual(['details.food/not-string']);
  });
  test.each([
    ['surrounding space', ' Banana'],
    ['repeated spaces', 'Ripe  banana'],
    ['a line break', 'Ban\nana'],
    ['a bidi control', 'Ban\u202Eana'],
    ['a zero-width space', 'Ban\u200Bana'],
  ])('F-18.9 a name with %s is details.food/not-normalized, in user and import mode', (_l, food) => {
    expect(codes(withDetails({ food }))).toEqual(['details.food/not-normalized']);
    expect(codes(withDetails({ food }), imported)).toEqual(['details.food/not-normalized']);
  });
});

describe('F-18.10 solids is a point entry', () => {
  test('F-18.10 an end time is end/must-be-null', () => {
    const e = buildSolids({ end: NOW - 60_000, endZone: NY });
    expect(codes(e)).toContain('end/must-be-null');
  });
  test('F-18.10 running = 1 is running/not-a-timer', () => {
    expect(codes(buildSolids({ running: 1 }))).toContain('running/not-a-timer');
  });
});

describe('P-09.S17 damaged records are reported, never thrown on', () => {
  test.each([
    ['details null', { details: null }],
    ['amount "x"', { details: { food: 'Banana', liking: 4, reaction: 'none', amount: 'x', mixedWith: null } }],
    ['liking that is HTML text', { details: { food: 'Banana', liking: '<img src=x onerror=alert(1)>', reaction: 'none', amount: null, mixedWith: null } }],
    ['a food with U+202E never normalised', { details: { food: 'Ba\u202Enana', liking: 1, reaction: 'none', amount: null, mixedWith: null } }],
  ])('P-09.S17 %s gives issues and does not throw', (_l, over) => {
    const out = validateEntry({ ...buildSolids(), ...over } as unknown as Entry, imported);
    expect(out.length).toBeGreaterThan(0);
  });
  test('P-09.S17 a valid name that looks like HTML (<b>x</b>) is just text and valid', () => {
    expect(codes(withDetails({ food: '<b>x</b><img src=x onerror=alert(1)>' }), imported)).toEqual([]);
  });
});
