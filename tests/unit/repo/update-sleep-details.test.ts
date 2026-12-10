// #35 sleep details are patched, not replaced (design entry-logging-ui 6.6, ADR 0026): F-04.30 and F-04.35.
//   updateSleepDetails(id, part: Partial<{ type; rating; settleMinutes }>): Promise<WriteResult>
// Exact rules (design 6.6), all in one rw transaction, in order:
//   1. part must be a plain record (non-null object, not an array) else ValidationError details/not-object
//   2. only OWN keys are read; any own key other than type, rating, settleMinutes (an own `__proto__` included)
//      -> ValidationError details/not-editable (the key name is not echoed); nothing written
//   3. keys whose value is undefined are ignored
//   4. load(id): missing -> NotFoundError; deleted or not a sleep -> ConflictError (no reason)
//   5. stored details not a plain record -> ConflictError (a damaged record is never repaired by a merge)
//   6. no key left, or every value equals the stored one -> return the stored entry, WRITE NOTHING
//   7. next.details = cleanDetails('sleep', { ...stored, ...picked }) (exactly type, rating, settleMinutes)
//   8. updatedAt = now; validateEntry (user mode); commit (dirty 1, localSeq + 1). Works on running and stopped sleeps.
//
// AMBIGUITY (design case table F-04.30 says "missing, deleted or non-sleep -> ConflictError", but rule 4 and the rating
// ask section say a missing record is NotFoundError). These tests follow rule 4: missing = NotFoundError.
import { describe, expect, test } from 'vitest';
import { ConflictError, NotFoundError, ValidationError } from '../../../src/repo/errors';
import { HOUR, MIN, NOW } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';
import type { Harness } from '../../fixtures/harness';

type Part = Record<string, unknown>;
const usd = (h: Harness) => h.entries as unknown as { updateSleepDetails(id: string, part: unknown): ReturnType<Harness['entries']['update']> };
const patch = (h: Harness, id: string, part: unknown) => usd(h).updateSleepDetails(id, part);
const raw = (h: Harness, id: string) => h.db.entries.get(id);
const MISSING = '99999999-9999-4999-8999-999999999999';
const nap = { type: 'nap' as const, rating: null, settleMinutes: null };
const night = { type: 'night' as const, rating: null, settleMinutes: null };

/** A running night. The clock then moves 1 h, so any unwanted write shows as a changed updatedAt. */
async function running(h: Harness, d: typeof night | typeof nap = night) {
  const { entry } = await h.entries.startSleep(d);
  h.clock.advance(HOUR);
  return entry;
}
/** Another writer changes the stored details directly (a second tab, the edit form). */
const writeDetails = (h: Harness, id: string, details: unknown) => h.db.entries.update(id, { details } as never);

describe('F-04.30 updateSleepDetails merges the part into the details read inside the transaction', () => {
  test('F-04.30 a rating patch keeps type and settle minutes; sets dirty, bumps localSeq, stamps updatedAt', async () => {
    const h = await openHarness();
    const e = await running(h);
    await writeDetails(h, e.id, { type: 'night', rating: null, settleMinutes: 15 });
    const res = await patch(h, e.id, { rating: 4 });
    expect(res.entry.details).toEqual({ type: 'night', rating: 4, settleMinutes: 15 });
    expect(await raw(h, e.id)).toMatchObject({
      details: { type: 'night', rating: 4, settleMinutes: 15 },
      dirty: 1,
      localSeq: 2,
      updatedAt: NOW + HOUR,
      running: 1,
      end: null,
    });
  });

  test('F-04.30 a value written directly between the screen load and the call survives for every field not in the part', async () => {
    const h = await openHarness();
    const e = await running(h);
    // the screen loaded { night, null, null }; meanwhile another tab stored type nap, rating 5, settle 30
    await writeDetails(h, e.id, { type: 'nap', rating: 5, settleMinutes: 30 });
    await patch(h, e.id, { settleMinutes: 20 }); // this screen only changed the settle
    expect((await raw(h, e.id))!.details).toEqual({ type: 'nap', rating: 5, settleMinutes: 20 });
    await patch(h, e.id, { type: 'night' });
    expect((await raw(h, e.id))!.details).toEqual({ type: 'night', rating: 5, settleMinutes: 20 });
    await patch(h, e.id, { rating: null });
    expect((await raw(h, e.id))!.details).toEqual({ type: 'night', rating: null, settleMinutes: 20 });
  });

  test('F-04.30 two calls started together ({ rating: 4 } and { settleMinutes: 20 }) both land', async () => {
    const h = await openHarness();
    const e = await running(h);
    await Promise.all([patch(h, e.id, { rating: 4 }), patch(h, e.id, { settleMinutes: 20 })]);
    expect((await raw(h, e.id))!.details).toEqual({ type: 'night', rating: 4, settleMinutes: 20 });
    expect((await raw(h, e.id))!.localSeq).toBe(3); // start + two writes
  });

  test('F-04.30 three calls started together for three different fields all land, whatever order they were issued in', async () => {
    const h = await openHarness();
    const e = await running(h);
    await Promise.all([patch(h, e.id, { settleMinutes: 0 }), patch(h, e.id, { type: 'nap' }), patch(h, e.id, { rating: 1 })]);
    expect((await raw(h, e.id))!.details).toEqual({ type: 'nap', rating: 1, settleMinutes: 0 });
  });

  test('F-04.30 works on a STOPPED sleep: the rating changes, end and zones stay', async () => {
    const h = await openHarness();
    const e = await running(h);
    await h.entries.stopTimer(e.id);
    const before = await raw(h, e.id);
    h.clock.advance(MIN);
    await patch(h, e.id, { rating: 2, settleMinutes: 10 });
    const after = await raw(h, e.id);
    expect(after!.details).toEqual({ type: 'night', rating: 2, settleMinutes: 10 });
    expect(after).toMatchObject({ running: 0, end: before!.end, endZone: before!.endZone, start: before!.start, startZone: before!.startZone });
    expect(after!.localSeq).toBe(before!.localSeq + 1);
  });

  test('F-04.30 a missing id is NotFoundError and nothing is written', async () => {
    const h = await openHarness();
    await expect(patch(h, MISSING, { rating: 3 })).rejects.toBeInstanceOf(NotFoundError);
    expect(await h.db.entries.count()).toBe(0);
  });

  test('F-04.30 a deleted sleep is ConflictError and nothing is written', async () => {
    const h = await openHarness();
    const e = await running(h);
    await h.entries.softDelete(e.id);
    const before = await raw(h, e.id);
    await expect(patch(h, e.id, { rating: 3 })).rejects.toBeInstanceOf(ConflictError);
    expect(await raw(h, e.id)).toEqual(before);
  });

  test('F-04.30 an entry of another kind (diaper, feed) is ConflictError and nothing is written', async () => {
    const h = await openHarness();
    const { entry: d } = await h.entries.create({ kind: 'diaper', details: { type: 'wet' } });
    const { entry: f } = await h.entries.startBreastFeed('left');
    const dBefore = await raw(h, d.id);
    const fBefore = await raw(h, f.id);
    await expect(patch(h, d.id, { rating: 3 })).rejects.toBeInstanceOf(ConflictError);
    await expect(patch(h, f.id, { rating: 3 })).rejects.toBeInstanceOf(ConflictError);
    expect(await raw(h, d.id)).toEqual(dBefore);
    expect(await raw(h, f.id)).toEqual(fBefore);
  });

  const INVALID: Array<[string, Part]> = [
    ['settleMinutes 241', { settleMinutes: 241 }],
    ['settleMinutes -1', { settleMinutes: -1 }],
    ['settleMinutes 2.5', { settleMinutes: 2.5 }],
    ['rating 6', { rating: 6 }],
    ['rating 0', { rating: 0 }],
    ["type 'bad'", { type: 'bad' }],
  ];
  for (const [label, part] of INVALID) {
    test(`F-04.30 an invalid merged result (${label}) is a ValidationError and nothing is written`, async () => {
      const h = await openHarness();
      const e = await running(h);
      const before = await raw(h, e.id);
      await expect(patch(h, e.id, part)).rejects.toBeInstanceOf(ValidationError);
      expect(await raw(h, e.id)).toEqual(before);
    });
  }

  test('F-04.30 the boundaries 0 and 240 minutes and ratings 1 and 5 are accepted', async () => {
    const h = await openHarness();
    const e = await running(h);
    await patch(h, e.id, { settleMinutes: 240, rating: 5 });
    expect((await raw(h, e.id))!.details).toMatchObject({ settleMinutes: 240, rating: 5 });
    await patch(h, e.id, { settleMinutes: 0, rating: 1 });
    expect((await raw(h, e.id))!.details).toMatchObject({ settleMinutes: 0, rating: 1 });
  });

  test('F-04.30 the patch survives a restart (it is stored, not held in memory)', async () => {
    const h = await openHarness();
    const e = await running(h);
    await patch(h, e.id, { rating: 3 });
    const h2 = await h.reopen();
    expect((await raw(h2, e.id))!.details).toEqual({ type: 'night', rating: 3, settleMinutes: null });
  });
});

describe('F-04.35 updateSleepDetails input and stored-shape rules', () => {
  /** Runs a refused call and checks that nothing changed, including after the clock moved. */
  async function refused(h: Harness, id: string, part: unknown, kind: new (...a: never[]) => Error, code?: string) {
    const before = await raw(h, id);
    let caught: unknown;
    try {
      await patch(h, id, part);
    } catch (err) {
      caught = err;
    }
    expect(caught, 'the call must be refused').toBeInstanceOf(kind);
    if (code) expect((caught as ValidationError).issues).toEqual([{ field: 'details', code }]);
    const after = await raw(h, id);
    expect(after).toEqual(before);
    expect(after!.localSeq).toBe(before!.localSeq);
    expect(after!.dirty).toBe(before!.dirty);
    expect(after!.updatedAt).toBe(before!.updatedAt);
    return caught as Error;
  }

  test('F-04.35 a part with an extra key ({ rating: 3, foo: 1 }) is details/not-editable; nothing is written, not even the rating', async () => {
    const h = await openHarness();
    const e = await running(h);
    const err = await refused(h, e.id, { rating: 3, foo: 1 }, ValidationError, 'not-editable');
    expect(err.message).not.toContain('foo'); // the unknown key's name is not echoed
  });

  test('F-04.35 an own __proto__ key (JSON.parse) is details/not-editable, and Object.prototype is untouched', async () => {
    const h = await openHarness();
    const e = await running(h);
    const hostile = JSON.parse('{"__proto__":{"polluted":1},"rating":3}') as unknown;
    expect(Object.keys(hostile as object)).toContain('__proto__'); // it really is an own key
    await refused(h, e.id, hostile, ValidationError, 'not-editable');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.prototype.hasOwnProperty.call(Object.prototype, 'polluted')).toBe(false);
  });

  test('F-04.35 other special own keys (constructor, prototype, toString) are details/not-editable', async () => {
    const h = await openHarness();
    const e = await running(h);
    for (const key of ['constructor', 'prototype', 'toString', 'hasOwnProperty', 'running', 'end', 'kind']) {
      await refused(h, e.id, { [key]: 1 }, ValidationError, 'not-editable');
    }
  });

  test('F-04.35 an inherited key is not read: a part whose prototype carries rating is "no key left" and writes nothing', async () => {
    const h = await openHarness();
    const e = await running(h);
    const before = await raw(h, e.id);
    const inherited = Object.create({ rating: 5 }) as Part; // no own keys: only own keys are read
    await patch(h, e.id, inherited);
    expect(await raw(h, e.id)).toEqual(before);
  });

  test('F-04.35 an array, a string, a number, null and undefined are details/not-object', async () => {
    const h = await openHarness();
    const e = await running(h);
    for (const bad of [[], [{ rating: 3 }], 'rating', 5, null, undefined, true]) {
      await refused(h, e.id, bad, ValidationError, 'not-object');
    }
  });

  test('F-04.35 { rating: undefined } and {} write nothing: localSeq, dirty, updatedAt unchanged, and the entry comes back', async () => {
    const h = await openHarness();
    const e = await running(h);
    const before = await raw(h, e.id);
    for (const part of [{ rating: undefined }, {}, { type: undefined, rating: undefined, settleMinutes: undefined }]) {
      const res = await patch(h, e.id, part);
      expect(res.entry.id).toBe(e.id);
      expect(res.entry.details).toEqual(before!.details);
    }
    expect(await raw(h, e.id)).toEqual(before);
  });

  test('F-04.35 a part equal to the stored values writes nothing', async () => {
    const h = await openHarness();
    const e = await running(h);
    await patch(h, e.id, { rating: 3, settleMinutes: 15 });
    h.clock.advance(MIN);
    const before = await raw(h, e.id);
    await patch(h, e.id, { rating: 3 });
    await patch(h, e.id, { type: 'night', rating: 3, settleMinutes: 15 });
    await patch(h, e.id, { settleMinutes: 15, rating: undefined });
    expect(await raw(h, e.id)).toEqual(before);
  });

  test('F-04.35 a no-op does not replace the undo result: the stored entry returned is the current one', async () => {
    const h = await openHarness();
    const e = await running(h);
    await patch(h, e.id, { rating: 3 });
    const res = await patch(h, e.id, { rating: 3 });
    expect(res.entry.details).toEqual({ type: 'night', rating: 3, settleMinutes: null });
    expect(res.entry.updatedAt).toBe(NOW + HOUR); // the stamp of the real write, not of the no-op
  });

  test('F-04.35 a stored record whose details carry an extra key: after a valid patch the stored details have exactly type, rating, settleMinutes', async () => {
    const h = await openHarness();
    const e = await running(h);
    await writeDetails(h, e.id, { type: 'night', rating: 2, settleMinutes: 5, junk: 1, nested: { a: 1 } });
    await patch(h, e.id, { rating: 4 });
    const stored = (await raw(h, e.id))!.details as unknown as Part;
    expect(Object.keys(stored).sort()).toEqual(['rating', 'settleMinutes', 'type']);
    expect(stored).toEqual({ type: 'night', rating: 4, settleMinutes: 5 });
  });

  test('F-04.35 stored details null is ConflictError and nothing is written (a damaged record is not repaired by a merge)', async () => {
    const h = await openHarness();
    const e = await running(h);
    await writeDetails(h, e.id, null);
    await refused(h, e.id, { rating: 3 }, ConflictError);
    expect((await raw(h, e.id))!.details).toBeNull();
  });

  test('F-04.35 stored details that are an array or a string are ConflictError too', async () => {
    const h = await openHarness();
    const e = await running(h);
    for (const bad of [[], ['night'], 'night', 7]) {
      await writeDetails(h, e.id, bad);
      await refused(h, e.id, { rating: 3 }, ConflictError);
    }
  });

  test('F-04.35 stored details that are damaged are refused even for a no-op part ({}): rule 5 comes before rule 6', async () => {
    const h = await openHarness();
    const e = await running(h);
    await writeDetails(h, e.id, null);
    await refused(h, e.id, {}, ConflictError);
  });

  test('F-04.35 after every refused or no-op call Object.prototype has no new property and a fresh {} has no stray keys', async () => {
    const h = await openHarness();
    const e = await running(h);
    const protoKeysBefore = Reflect.ownKeys(Object.prototype).sort().join(',');
    const hostile = JSON.parse('{"__proto__":{"x":1},"constructor":{"prototype":{"y":2}},"rating":3}') as unknown;
    for (const part of [hostile, { rating: 3, foo: 1 }, [], 'x', null, {}, { rating: undefined }, { rating: 3 }]) {
      await patch(h, e.id, part).catch(() => {});
    }
    expect(Reflect.ownKeys(Object.prototype).sort().join(',')).toBe(protoKeysBefore);
    const probe = {} as Record<string, unknown>;
    expect(probe.x).toBeUndefined();
    expect(probe.y).toBeUndefined();
    expect(Object.keys(probe)).toEqual([]);
    expect((await raw(h, e.id))!.details).toEqual({ type: 'night', rating: 3, settleMinutes: null });
  });

  test('F-04.35 error messages carry field and code only, never user text: a sentinel comment never appears in a refusal', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.startSleep(night, { comment: 'ZZSENTINEL' });
    for (const part of [{ rating: 9 }, { foo: 1 }, []]) {
      const err = await patch(h, entry.id, part).then(
        () => undefined,
        (e: unknown) => e as Error,
      );
      expect(err).toBeDefined();
      expect(err!.message).not.toContain('ZZSENTINEL');
    }
    await writeDetails(h, entry.id, null);
    const conflict = await patch(h, entry.id, { rating: 3 }).then(
      () => undefined,
      (e: unknown) => e as Error,
    );
    expect(conflict!.message).not.toContain('ZZSENTINEL');
  });
});
