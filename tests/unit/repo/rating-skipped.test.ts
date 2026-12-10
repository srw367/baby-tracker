// Verifier 118 follow-up (issue #35 comments, item 1): the "rating skipped" store (design entry-logging-ui 10, F-15.11;
// decision 100, #36). markRatingSkipped / wasRatingSkipped, device-local, last RATING_SKIPPED_MAX (20) ids.
//
// NOTE: the store exists since #36, so these are coverage tests and are expected to PASS now. They pin the cap
// (N-10: old records must not pile up), the no-duplicates rule, the UUID check and the damaged-value filter.
//
// Ids are sequential valid v4 UUIDs: 00000000-0000-4000-8000-0000000000NN (NN = hex of n).
import { describe, expect, test } from 'vitest';
import { RATING_SKIPPED_MAX } from '../../../src/repo/settings';
import { ValidationError } from '../../../src/repo/errors';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

const id = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, '0')}`;
const UPPER = 'AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA'; // a v4 shape, but upper case: ids are lower case
const stored = (h: Harness) => h.db.deviceMeta.get('ratingSkipped');

describe('F-15.11 markRatingSkipped / wasRatingSkipped', () => {
  test('F-15.11 the cap is 20 ids', () => {
    expect(RATING_SKIPPED_MAX).toBe(20);
  });

  test('F-15.11 mark then was: true for that id, false for another id and false before any mark', async () => {
    const h = await openHarness();
    expect(await h.settings.wasRatingSkipped(id(1))).toBe(false);
    await h.settings.markRatingSkipped(id(1));
    expect(await h.settings.wasRatingSkipped(id(1))).toBe(true);
    expect(await h.settings.wasRatingSkipped(id(2))).toBe(false);
  });

  test('F-15.11 the key lives in deviceMeta (device-local, no dirty or localSeq), not in sharedSettings', async () => {
    const h = await openHarness();
    await h.settings.markRatingSkipped(id(1));
    const rec = await stored(h);
    expect(rec).toBeDefined();
    expect(rec).not.toHaveProperty('dirty');
    expect(rec).not.toHaveProperty('localSeq');
    expect(await h.db.sharedSettings.get('ratingSkipped')).toBeUndefined();
    expect((await h.db.sharedSettings.toArray()).some((s) => /rating/i.test(s.key))).toBe(false);
  });

  test('F-15.11 marking the same id twice keeps ONE copy', async () => {
    const h = await openHarness();
    await h.settings.markRatingSkipped(id(1));
    await h.settings.markRatingSkipped(id(1));
    await h.settings.markRatingSkipped(id(1));
    const value = (await stored(h))!.value as unknown[];
    expect(value.filter((x) => x === id(1))).toHaveLength(1);
    expect(value).toHaveLength(1);
  });

  test('F-15.11 marking an id again moves it to the end: after 19 more ids the OLDEST other id is dropped, not the re-marked one', async () => {
    const h = await openHarness();
    await h.settings.markRatingSkipped(id(1)); // a
    await h.settings.markRatingSkipped(id(2)); // b
    await h.settings.markRatingSkipped(id(1)); // a again: now b is the oldest
    for (let n = 3; n <= 20; n++) await h.settings.markRatingSkipped(id(n)); // 18 more: 20 distinct ids in all
    expect(await h.settings.wasRatingSkipped(id(2))).toBe(true); // still within the cap
    await h.settings.markRatingSkipped(id(21)); // the 21st distinct id
    expect(await h.settings.wasRatingSkipped(id(2))).toBe(false); // b was the oldest
    expect(await h.settings.wasRatingSkipped(id(1))).toBe(true); // a was moved to the end, so it stays
    expect(await h.settings.wasRatingSkipped(id(21))).toBe(true);
  });

  test('F-15.11 exactly 20 ids are all kept', async () => {
    const h = await openHarness();
    for (let n = 1; n <= RATING_SKIPPED_MAX; n++) await h.settings.markRatingSkipped(id(n));
    for (let n = 1; n <= RATING_SKIPPED_MAX; n++) expect(await h.settings.wasRatingSkipped(id(n)), `id ${n}`).toBe(true);
    expect(((await stored(h))!.value as unknown[]).length).toBe(20);
  });

  test('F-15.11 the 21st id drops the oldest (the first one marked); 2 to 21 remain; the stored list never exceeds 20', async () => {
    const h = await openHarness();
    for (let n = 1; n <= 21; n++) await h.settings.markRatingSkipped(id(n));
    expect(await h.settings.wasRatingSkipped(id(1))).toBe(false);
    for (let n = 2; n <= 21; n++) expect(await h.settings.wasRatingSkipped(id(n)), `id ${n}`).toBe(true);
    expect(((await stored(h))!.value as unknown[]).length).toBe(20);
  });

  test('F-15.11 many more ids (50) never grow the stored list past 20; only the last 20 remain', async () => {
    const h = await openHarness();
    for (let n = 1; n <= 50; n++) await h.settings.markRatingSkipped(id(n));
    expect(((await stored(h))!.value as unknown[]).length).toBe(20);
    expect(await h.settings.wasRatingSkipped(id(30))).toBe(false);
    expect(await h.settings.wasRatingSkipped(id(31))).toBe(true);
    expect(await h.settings.wasRatingSkipped(id(50))).toBe(true);
  });

  test('F-15.11 the list survives a restart', async () => {
    const h = await openHarness();
    await h.settings.markRatingSkipped(id(7));
    const h2 = await h.reopen();
    expect(await h2.settings.wasRatingSkipped(id(7))).toBe(true);
    expect(await h2.settings.wasRatingSkipped(id(8))).toBe(false);
  });

  const BAD_IDS = ['', 'abc', '12345678-1234-1234-1234-123456789abc' /* version 1 */, '00000000-0000-4000-8000-00000000000G', UPPER, '00000000000040008000000000000001'];
  for (const bad of BAD_IDS) {
    test(`F-15.11 a non-UUID id (${JSON.stringify(bad)}) is a ValidationError id/bad-uuid and nothing is written`, async () => {
      const h = await openHarness();
      await h.settings.markRatingSkipped(id(1));
      const before = await stored(h);
      let caught: unknown;
      try {
        await h.settings.markRatingSkipped(bad);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ValidationError);
      expect((caught as ValidationError).issues).toEqual([{ field: 'id', code: 'bad-uuid' }]);
      expect(await stored(h)).toEqual(before);
    });
  }

  test('F-15.11 a bad id on an empty store writes no record at all', async () => {
    const h = await openHarness();
    await expect(h.settings.markRatingSkipped('nope')).rejects.toBeInstanceOf(ValidationError);
    expect(await stored(h)).toBeUndefined();
  });

  test('F-15.11 wasRatingSkipped never throws for a bad id: it is just false', async () => {
    const h = await openHarness();
    await h.settings.markRatingSkipped(id(1));
    await expect(h.settings.wasRatingSkipped('nope')).resolves.toBe(false);
    await expect(h.settings.wasRatingSkipped('')).resolves.toBe(false);
  });
});

describe('F-15.11 a damaged stored value is filtered and never throws', () => {
  const DAMAGED: Array<[string, unknown]> = [
    ['a string', 'not-a-list'],
    ['a number', 42],
    ['null', null],
    ['an object', { 0: id(1) }],
    ['true', true],
  ];
  for (const [label, value] of DAMAGED) {
    test(`F-15.11 a stored value that is ${label} reads as empty (no id is skipped, nothing throws)`, async () => {
      const h = await openHarness();
      await h.db.deviceMeta.put({ key: 'ratingSkipped', value } as never);
      await expect(h.settings.wasRatingSkipped(id(1))).resolves.toBe(false);
      await expect(h.settings.wasRatingSkipped('x')).resolves.toBe(false);
    });

    test(`F-15.11 marking an id over a stored value that is ${label} replaces it with a clean list of that one id`, async () => {
      const h = await openHarness();
      await h.db.deviceMeta.put({ key: 'ratingSkipped', value } as never);
      await h.settings.markRatingSkipped(id(5));
      expect(await h.settings.wasRatingSkipped(id(5))).toBe(true);
      expect((await stored(h))!.value).toEqual([id(5)]);
    });
  }

  test('F-15.11 a list holding non-UUID items keeps only the valid ids: junk reads as not skipped and is dropped on the next mark', async () => {
    const h = await openHarness();
    const junk = [id(1), 7, null, 'nope', { a: 1 }, UPPER, id(3), ['x']];
    await h.db.deviceMeta.put({ key: 'ratingSkipped', value: junk } as never);
    expect(await h.settings.wasRatingSkipped(id(1))).toBe(true);
    expect(await h.settings.wasRatingSkipped(id(3))).toBe(true);
    expect(await h.settings.wasRatingSkipped('nope')).toBe(false);
    expect(await h.settings.wasRatingSkipped(UPPER)).toBe(false);
    await h.settings.markRatingSkipped(id(9));
    expect((await stored(h))!.value).toEqual([id(1), id(3), id(9)]);
  });

  test('F-15.11 a damaged list that is longer than the cap (30 valid ids) is cut to the last 20 by the next mark', async () => {
    const h = await openHarness();
    const many = Array.from({ length: 30 }, (_, i) => id(i + 1));
    await h.db.deviceMeta.put({ key: 'ratingSkipped', value: many } as never);
    await h.settings.markRatingSkipped(id(31));
    const value = (await stored(h))!.value as string[];
    expect(value).toHaveLength(20);
    expect(value[value.length - 1]).toBe(id(31));
    expect(value[0]).toBe(id(12)); // 12..30 is 19 ids, then 31
  });
});
