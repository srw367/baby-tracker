// #33 solids (solids.md 11, 13): src/domain/foods.ts, foodKey(name) and pickRecentFoods(records, limit). F-18.14.
// foodKey: normalizeFoodName, then NFKC, then lower case. Pure. Synthetic data only.
import { describe, expect, test } from 'vitest';
import { foodKey, pickRecentFoods } from '../../../src/domain/foods';
import { buildSolids, ID1, ID2, NOW, MIN } from '../../fixtures/builders';

const solids = (id: string, food: string, minsAgo: number, over: Record<string, unknown> = {}) =>
  buildSolids({ id, start: NOW - minsAgo * MIN, details: { ...buildSolids().details, food }, ...over });

describe('F-18.14 foodKey', () => {
  test.each([
    ['Banana', 'banana'],
    ['  BANANA ', 'banana'],
    ['Ripe   Banana', 'ripe banana'],
    ['\uFF22anana', 'banana'], // full-width B: NFKC folds it
  ])('F-18.14 foodKey(%j) = %j', (name, key) => {
    expect(foodKey(name)).toBe(key);
  });
  test('F-18.14 case, NFKC and space variants share one key', () => {
    expect(new Set(['banana', 'Banana', ' banana ', '\uFF42anana'].map(foodKey)).size).toBe(1);
  });
});

describe('F-18.14 pickRecentFoods', () => {
  // records are given newest first, as the repository reads them
  test('F-18.14 distinct by key, newest spelling kept, newest first', () => {
    const recs = [solids(ID1, 'banana', 1), solids(ID2, 'Oatmeal', 2), solids('33333333-3333-4333-8333-333333333333', 'Banana', 3)];
    expect(pickRecentFoods(recs, 8)).toEqual(['banana', 'Oatmeal']);
  });
  test('F-18.14 at most `limit` names', () => {
    const recs = ['A', 'B', 'C', 'D'].map((f, i) => solids(`0000000${i}-0000-4000-8000-000000000000`, `Food ${f}`, i + 1));
    expect(pickRecentFoods(recs, 2)).toEqual(['Food A', 'Food B']);
  });
  test('F-18.14 non-object records and invalid or deleted solids records are skipped without throwing', () => {
    const recs: unknown[] = [
      null,
      'x',
      42,
      [],
      { kind: 'solids', details: null },
      solids(ID1, 'Ba\u202Enana', 1), // un-normalised food: invalid in import mode
      solids(ID2, 'Gone', 2, { deleted: 1 }),
      solids('33333333-3333-4333-8333-333333333333', 'Pear', 3),
    ];
    expect(() => pickRecentFoods(recs, 8)).not.toThrow();
    expect(pickRecentFoods(recs, 8)).toEqual(['Pear']);
  });
  test('F-18.14 an empty list gives []', () => {
    expect(pickRecentFoods([], 8)).toEqual([]);
  });
});
