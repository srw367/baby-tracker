// #35 Undo of a start change is compare-and-set (design entry-logging-ui 6.6, ADR 0026): F-02.13, F-02.15.
//   update(id, patch, opts?: { ifStart?: UtcMs }): Promise<WriteResult>
//   ConflictError gains `readonly reason?: 'start-changed'`.
// Rule order inside the one rw transaction (design 6.6):
//   1. 'ifStart' in opts (own key, tested with `in`, never truthiness) and not a safe integer -> ValidationError ifStart/bad-value
//   2. load: missing -> NotFoundError   3. deleted -> ConflictError with NO reason
//   4. ifStart given and stored start differs -> ConflictError reason 'start-changed'   5. the rest of update.
//
// Hand-calculated times (harness clock = NOW = 2027-01-16T03:00Z = 10:00 PM EST):
//   the sleep starts at NOW; moved to NOW - 15 min = 2027-01-16T02:45Z = 9:45 PM EST.
import { describe, expect, test } from 'vitest';
import { ConflictError, NotFoundError, ValidationError } from '../../../src/repo/errors';
import { HOUR, MIN, NOW, NY } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

const night = { type: 'night' as const, rating: null, settleMinutes: null };
const MISSING = '99999999-9999-4999-8999-999999999999';

async function runningSleep(h: Harness, comment = '') {
  const { entry } = await h.entries.startSleep(night, { comment });
  return entry;
}
const raw = (h: Harness, id: string) => h.db.entries.get(id);
const update = (h: Harness) =>
  h.entries.update as unknown as (id: string, patch: object, opts?: object) => ReturnType<Harness['entries']['update']>;

describe('F-02.13 update with ifStart writes only when the stored start is the expected one', () => {
  test('F-02.13 the stored start equals ifStart: the new start is written, running and zone kept, localSeq bumped, dirty 1', async () => {
    const h = await openHarness();
    const e = await runningSleep(h);
    h.clock.advance(5 * MIN);
    const res = await update(h)(e.id, { start: NOW - 15 * MIN }, { ifStart: NOW });
    expect(res.entry.start).toBe(NOW - 15 * MIN);
    expect(await raw(h, e.id)).toMatchObject({
      start: NOW - 15 * MIN,
      startZone: NY,
      running: 1,
      end: null,
      localSeq: 2,
      dirty: 1,
      updatedAt: NOW + 5 * MIN,
    });
  });

  test('F-02.13 the stored start differs from ifStart: ConflictError with reason start-changed, and nothing is written (updatedAt, localSeq, dirty, start unchanged)', async () => {
    const h = await openHarness();
    const e = await runningSleep(h);
    // another screen moved the start to 9:45 PM; this screen still thinks it is NOW
    await update(h)(e.id, { start: NOW - 15 * MIN });
    await h.db.entries.update(e.id, { dirty: 0 }); // so an unwanted write would show as dirty 1 again
    const before = await raw(h, e.id);
    h.clock.advance(HOUR);
    let caught: unknown;
    try {
      await update(h)(e.id, { start: NOW - 3 * HOUR }, { ifStart: NOW });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ConflictError);
    expect((caught as Error & { reason?: string }).reason).toBe('start-changed');
    expect(await raw(h, e.id)).toEqual(before);
    expect((await raw(h, e.id))!.dirty).toBe(0);
  });

  test('F-02.13 the refusal message carries no user text: an entry with a sentinel comment and place name never shows it in the error', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(night, {
      comment: 'ZZSENTINEL comment',
      location: { placeId: null, name: 'ZZSENTINEL place' },
    });
    await update(h)(entry.id, { start: NOW - 15 * MIN });
    let caught: unknown;
    try {
      await update(h)(entry.id, { start: NOW - HOUR }, { ifStart: NOW });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ConflictError);
    expect((caught as Error).message).not.toContain('ZZSENTINEL');
    expect(String(caught)).not.toContain('ZZSENTINEL');
  });

  test('F-02.13 with no opts, or no ifStart, update behaves as before (an absolute write succeeds whatever the stored start)', async () => {
    const h = await openHarness();
    const e = await runningSleep(h);
    await update(h)(e.id, { start: NOW - 15 * MIN });
    await update(h)(e.id, { start: NOW - 30 * MIN });
    expect((await raw(h, e.id))!.start).toBe(NOW - 30 * MIN);
    await update(h)(e.id, { start: NOW - 45 * MIN }, undefined);
    expect((await raw(h, e.id))!.start).toBe(NOW - 45 * MIN);
  });

  test('F-02.13 ifStart works on a running breast feed too: equal moves the first segment, different is refused with start-changed', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startBreastFeed('left', { start: NOW - 30 * MIN });
    const ok = await update(h)(entry.id, { start: NOW - 40 * MIN }, { ifStart: NOW - 30 * MIN });
    expect(ok.entry.start).toBe(NOW - 40 * MIN);
    const stored = await raw(h, entry.id);
    expect(stored!.start).toBe(NOW - 40 * MIN);
    expect((stored!.details as { segments: Array<{ start: number }> }).segments[0]!.start).toBe(NOW - 40 * MIN);

    const before = await raw(h, entry.id);
    await expect(update(h)(entry.id, { start: NOW - HOUR }, { ifStart: NOW - 30 * MIN })).rejects.toMatchObject({
      name: 'ConflictError',
      reason: 'start-changed',
    });
    expect(await raw(h, entry.id)).toEqual(before);
  });

  test('F-02.13 ifStart is only a guard on start: a comment patch with a different ifStart is refused too (nothing written)', async () => {
    const h = await openHarness();
    const e = await runningSleep(h);
    const before = await raw(h, e.id);
    await expect(update(h)(e.id, { comment: 'x' }, { ifStart: NOW - HOUR })).rejects.toMatchObject({ reason: 'start-changed' });
    expect(await raw(h, e.id)).toEqual(before);
  });
});

describe('F-02.15 ifStart refusals and rule order', () => {
  const BAD: Array<[string, unknown]> = [
    ['null', null],
    ['NaN', Number.NaN],
    ["the string '123'", '123'],
    ['a fraction (1.5)', 1.5],
    ['2 ** 53 (not a safe integer)', 2 ** 53],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['undefined written explicitly', undefined],
    ['an object', {}],
  ];
  for (const [label, value] of BAD) {
    test(`F-02.15 ifStart ${label} (own key present): ValidationError ifStart/bad-value and nothing is written`, async () => {
      const h = await openHarness();
      const e = await runningSleep(h);
      const before = await raw(h, e.id);
      h.clock.advance(MIN);
      let caught: unknown;
      try {
        await update(h)(e.id, { start: NOW - 15 * MIN }, { ifStart: value });
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ValidationError);
      expect((caught as ValidationError).issues).toEqual([{ field: 'ifStart', code: 'bad-value' }]);
      expect(await raw(h, e.id)).toEqual(before);
    });
  }

  test('F-02.15 an ifStart of 0 is a safe integer: it is compared (and refused as start-changed), not skipped as falsy', async () => {
    const h = await openHarness();
    const e = await runningSleep(h);
    const before = await raw(h, e.id);
    await expect(update(h)(e.id, { start: NOW - 15 * MIN }, { ifStart: 0 })).rejects.toMatchObject({
      name: 'ConflictError',
      reason: 'start-changed',
    });
    expect(await raw(h, e.id)).toEqual(before);
  });

  test('F-02.15 {} as opts behaves as no ifStart', async () => {
    const h = await openHarness();
    const e = await runningSleep(h);
    await update(h)(e.id, { start: NOW - 15 * MIN }, {});
    await update(h)(e.id, { start: NOW - 30 * MIN }, {});
    expect((await raw(h, e.id))!.start).toBe(NOW - 30 * MIN);
  });

  test('F-02.15 a deleted entry is ConflictError with NO reason, even when ifStart differs (the deleted check comes first)', async () => {
    const h = await openHarness();
    const e = await runningSleep(h);
    await h.entries.softDelete(e.id);
    let caught: unknown;
    try {
      await update(h)(e.id, { start: NOW - 15 * MIN }, { ifStart: NOW - 5 * HOUR });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ConflictError);
    expect((caught as Error & { reason?: string }).reason).toBeUndefined();
  });

  test('F-02.15 a missing id is NotFoundError, with or without a valid ifStart', async () => {
    const h = await openHarness();
    await expect(update(h)(MISSING, { start: NOW - MIN }, { ifStart: NOW })).rejects.toBeInstanceOf(NotFoundError);
    await expect(update(h)(MISSING, { start: NOW - MIN })).rejects.toBeInstanceOf(NotFoundError);
  });

  test('F-02.15 a bad ifStart on a missing id is a ValidationError: the ifStart check is rule 1, before the load', async () => {
    const h = await openHarness();
    await expect(update(h)(MISSING, { start: NOW - MIN }, { ifStart: Number.NaN })).rejects.toBeInstanceOf(ValidationError);
  });

  test('F-02.15 a bad ifStart on a deleted entry is a ValidationError, not a ConflictError', async () => {
    const h = await openHarness();
    const e = await runningSleep(h);
    await h.entries.softDelete(e.id);
    await expect(update(h)(e.id, { start: NOW - MIN }, { ifStart: '5' })).rejects.toBeInstanceOf(ValidationError);
  });

  test('F-02.15 the refusals leave localSeq and dirty exactly as they were', async () => {
    const h = await openHarness();
    const e = await runningSleep(h);
    const before = await raw(h, e.id);
    for (const v of [null, Number.NaN, '1', 1.5]) {
      await update(h)(e.id, { start: NOW - MIN }, { ifStart: v }).catch(() => {});
    }
    await update(h)(e.id, { start: NOW - MIN }, { ifStart: NOW - HOUR }).catch(() => {});
    const after = await raw(h, e.id);
    expect(after!.localSeq).toBe(before!.localSeq);
    expect(after!.dirty).toBe(before!.dirty);
    expect(after).toEqual(before);
  });
});
