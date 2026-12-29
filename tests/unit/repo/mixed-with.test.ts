// #226 (docs/design/solids.md 17.1, 17.2; ADR 0064): the repository stores a list, refuses a faulty one without repairing
// it, and Undo brings an old value back. F-18.45, F-18.51, N-09. Synthetic data only.
import { describe, expect, test } from 'vitest';
import type { SolidsDetails } from '../../../src/domain/types';
import { NOW } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

const details = (mixedWith: unknown, food = 'Banana') =>
  ({ food, liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith }) as unknown as SolidsDetails;
const solids = (mixedWith: unknown, food?: string) => ({ kind: 'solids' as const, details: details(mixedWith, food), start: NOW - 60_000 });
const mixedOf = (e: unknown) => (e as { details: { mixedWith: unknown } }).details.mixedWith;

describe('F-18.45 the repository and mixedWith', () => {
  test.each([['cereal'], [['formula', 'cereal']], [['formula', 'breast_milk', 'cereal']]])('F-18.45 %j is stored and read back after a restart', async (v) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids(v));
    expect(mixedOf(entry)).toEqual(v);
    const again = await h.reopen();
    expect(mixedOf(await again.entries.get(entry.id))).toEqual(v);
    again.db.close();
  });

  test.each([[['cereal', 'formula']], [['cereal']], [[]]])('F-18.45 control: the faulty list %j is refused, not repaired, and nothing is written', async (v) => {
    const h = await openHarness();
    await expect(h.entries.create(solids(v))).rejects.toThrow();
    expect(await h.db.entries.count()).toBe(0);
    h.db.close();
  });

  test('F-18.35 the food of an entry with a list is among the recent foods', async () => {
    const h = await openHarness();
    await h.entries.create(solids(['formula', 'cereal'], 'Oatmeal'));
    expect(await h.entries.recentFoods()).toEqual(['Oatmeal']);
    h.db.close();
  });

  test.each(['nothing', 'other'])('F-18.51 replacing %s with a list, then Undo, brings the old value back', async (old) => {
    const h = await openHarness();
    const { entry } = await h.entries.create(solids(old));
    const r = await h.entries.update(entry.id, { details: details(['formula', 'cereal']) });
    expect(mixedOf(await h.entries.get(entry.id))).toEqual(['formula', 'cereal']);
    await h.entries.undoLast(r.undo);
    expect(mixedOf(await h.entries.get(entry.id))).toBe(old);
    h.db.close();
  });
});
