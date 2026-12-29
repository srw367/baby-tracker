// #226 several "Mixed with" choices (docs/design/solids.md 17.1, 17.5; ADR 0064): the stored shape, its validation, the
// helper that builds it and the rebuild. F-18.45 to F-18.47. Synthetic data only.
//
// INTERFACE ASSUMED: the design asks for "a pure helper in src/domain/" and names neither the file nor the function. These
// tests take `mixedWithOf(choices: readonly ('formula' | 'breast_milk' | 'cereal')[])` from src/domain/mixed-with.ts.
import { describe, expect, test } from 'vitest';
import { cleanDetails } from '../../../src/domain/rebuild';
import type { Entry } from '../../../src/domain/types';
import { validateEntry } from '../../../src/domain/validate';
import { buildSolids, NOW } from '../../fixtures/builders';

const user = { now: NOW, mode: 'user' as const };
const imported = { now: NOW, mode: 'import' as const };
const codes = (mixedWith: unknown, ctx: { now: number; mode: 'user' | 'import' }) => {
  const base = buildSolids();
  return validateEntry({ ...base, details: { ...base.details, mixedWith } } as unknown as Entry, ctx)
    .map((i) => `${i.field}/${i.code}`);
};

// eslint-disable-next-line no-sparse-arrays
const HOLE = ['formula', , 'cereal'];

const VALID: unknown[] = [
  null, 'formula', 'breast_milk', 'cereal', 'nothing', 'other',
  ['formula', 'breast_milk'], ['formula', 'cereal'], ['breast_milk', 'cereal'], ['formula', 'breast_milk', 'cereal'],
];
const FAULTY: Array<[string, unknown]> = [
  ['an empty list', []],
  ['a list of one', ['cereal']],
  ['a wrong order', ['cereal', 'formula']],
  ['a wrong order of three', ['formula', 'cereal', 'breast_milk']],
  ['a duplicate', ['cereal', 'cereal']],
  ['a duplicate among two', ['formula', 'formula', 'cereal']],
  ['four items', ['formula', 'breast_milk', 'cereal', 'cereal']],
  ['nothing in a list', ['formula', 'nothing']],
  ['other in a list', ['cereal', 'other']],
  ['an unknown code', ['formula', 'water']],
  ['an unknown single code', 'water'],
  ['a capitalised code', 'Cereal'],
  ['a nested list', ['formula', ['cereal']]],
  ['a whole list nested', [['formula', 'cereal']]],
  ['an object', { formula: true, cereal: true }],
  ['a joined text', 'formula; cereal'],
  ['a list with a hole', HOLE],
  ['a missing value', undefined],
];

describe('F-18.45 the shape of mixedWith', () => {
  test.each(VALID.map((v) => [JSON.stringify(v), v]))('F-18.45 %s is valid in both modes', (_label, v) => {
    expect(codes(v, user)).toEqual([]);
    expect(codes(v, imported)).toEqual([]);
  });

  test.each(FAULTY)('F-18.45 %s is details.mixedWith/bad-value in both modes', (_label, v) => {
    expect(codes(v, user)).toEqual(['details.mixedWith/bad-value']);
    expect(codes(v, imported)).toEqual(['details.mixedWith/bad-value']);
  });
});

type Choice = 'formula' | 'breast_milk' | 'cereal';
async function helper(): Promise<(choices: readonly Choice[]) => unknown> {
  const path = '../../../src/domain/mixed-with'; // not there yet: a variable keeps typecheck quiet
  const mod = (await import(/* @vite-ignore */ path)) as { mixedWithOf(choices: readonly Choice[]): unknown };
  return mod.mixedWithOf;
}

describe('F-18.46 the stored form of a set of choices', () => {
  test('F-18.46 no choice is null, one choice is a plain code', async () => {
    const of = await helper();
    expect(of([])).toBeNull();
    for (const c of ['formula', 'breast_milk', 'cereal'] as const) expect(of([c])).toBe(c);
  });

  test.each([
    [['formula', 'breast_milk']],
    [['formula', 'cereal']],
    [['breast_milk', 'cereal']],
    [['formula', 'breast_milk', 'cereal']],
  ] as const)('F-18.46 every tapping order of %j gives that list', async (want) => {
    const of = await helper();
    const orders = (xs: readonly Choice[]): Choice[][] =>
      xs.length <= 1 ? [[...xs]] : xs.flatMap((x, i) => orders(xs.filter((_, j) => j !== i)).map((rest) => [x, ...rest]));
    for (const order of orders(want)) expect(of(order), order.join()).toEqual(want);
  });

  test('F-18.46 the input is not changed', async () => {
    const of = await helper();
    const input: Choice[] = ['cereal', 'formula'];
    of(input);
    expect(input).toEqual(['cereal', 'formula']);
  });
});

describe('F-18.47 rebuild', () => {
  const rebuilt = (mixedWith: unknown) =>
    (cleanDetails('solids', { food: 'Pear', liking: 3, reaction: 'none', amount: null, mixedWith }) as { mixedWith: unknown }).mixedWith;

  test('F-18.47 a list is copied into a new plain array with the same items', () => {
    const list = ['formula', 'cereal'];
    const out = rebuilt(list);
    expect(out).toEqual(['formula', 'cereal']);
    expect(out).not.toBe(list);
    expect(Object.getPrototypeOf(out)).toBe(Array.prototype);
  });

  test.each([[['cereal', 'formula']], [['cereal', 'cereal']], [['cereal']], [[]]])('F-18.47 the faulty list %j is left as it is', (list) => {
    expect(rebuilt(list)).toEqual(list);
  });

  test.each(['nothing', 'other', 'cereal', null])('F-18.47 control: %j passes through unchanged', (v) => {
    expect(rebuilt(v)).toBe(v);
  });
});
