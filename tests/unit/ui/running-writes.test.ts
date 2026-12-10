// F-04.47 (#40, decisions 131, 135 and 141; design entry-logging-ui 10 "Decisions for #40"): createRunningWrites sorts a failed
// input write into "can be retried" or not, remembers a retryable failure per field until Stop has looked at it, and sets all
// of that state INSIDE the queued closure, so the very next closure (a Stop's check, a retry) already sees it.
//
// API under test (design, "Failure classes"):
//   writes.run(write, { input?, field?: 'type'|'rating'|'settle'|'location'|'comment', onSettled?(r), onValidation?, onStartChanged? })
//     -> Promise<{ ok: true, value } | { ok: false, retryable: boolean }>
//   writes.clearFailure(field), writes.takeInputFailure(), writes.leave(), writes.queue
// `onSettled({ ok: true } | { ok: false, retryable })` is called inside the queued closure, before the queue moves on.
// The queue is the real one (createWriteQueue); the context is a fake with a recorded toast and navigation.
import { describe, expect, test } from 'vitest';
import { ConflictError, NotFoundError, ValidationError } from '../../../src/repo/errors';
import { createRunningWrites } from '../../../src/ui/components/running-writes';
import type { RunWriteOptions } from '../../../src/ui/components/running-writes';
import { LATE_WRITE_TEXT } from '../../../src/ui/view/issue-text';

const ID = '99999999-9999-4999-8999-999999999999';
type Field = NonNullable<RunWriteOptions['field']>;
type Settled = Parameters<NonNullable<RunWriteOptions['onSettled']>>[0];

function setup() {
  const toasts: Array<{ parts: unknown[]; action?: { label: string } }> = [];
  const went: unknown[] = [];
  const seen = { conflict: 0, validation: [] as unknown[], other: [] as unknown[] };
  const writes = createRunningWrites(
    { toast: { show: (t: (typeof toasts)[number]) => toasts.push(t) }, nav: { go: (r: unknown) => went.push(r) } } as unknown as Parameters<typeof createRunningWrites>[0],
    {
      kind: 'feed',
      id: ID,
      onConflict: () => {
        seen.conflict += 1;
      },
      onValidation: (e) => seen.validation.push(e),
      onOther: (e) => seen.other.push(e),
    },
  );
  const fail = (e: unknown) => async (): Promise<never> => {
    throw e;
  };
  const ok = async () => 'done';
  const input = (field: Field, extra: RunWriteOptions = {}): RunWriteOptions => ({ input: true, field, ...extra });
  return { writes, toasts, went, seen, fail, ok, input };
}
const validation = () => new ValidationError([{ field: 'comment', code: 'too-long' }]);

describe('F-04.47 failure classes: can the failed input write be retried?', () => {
  test('F-04.47 a ValidationError on an input write is retryable: outcome { ok: false, retryable: true }, takeInputFailure() true, and its error is shown again', async () => {
    const t = setup();
    const r = await t.writes.run(t.fail(validation()), t.input('comment'));
    expect(r).toEqual({ ok: false, retryable: true });
    expect(t.seen.validation, 'shown where it failed').toHaveLength(1);
    expect(t.writes.takeInputFailure()).toBe(true);
    expect(t.seen.validation, 'shown again for Stop').toHaveLength(2);
    expect(t.toasts, 'a mounted retryable failure shows no late toast').toEqual([]);
  });

  test('F-04.47 a plain Error (a rejected put, a quota error) on an input write is retryable: { ok: false, retryable: true }, takeInputFailure() true, shown again', async () => {
    const t = setup();
    const r = await t.writes.run(t.fail(new Error('quota')), t.input('settle'));
    expect(r).toEqual({ ok: false, retryable: true });
    expect(t.seen.other).toHaveLength(1);
    expect(t.writes.takeInputFailure()).toBe(true);
    expect(t.seen.other).toHaveLength(2);
    expect(t.seen.conflict).toBe(0);
  });

  test('F-04.47 ConflictError (with and without a reason) and NotFoundError are not retryable: { ok: false, retryable: false }, the late toast once, onConflict called, takeInputFailure() false', async () => {
    for (const make of [() => new ConflictError('deleted'), () => new ConflictError('moved', 'start-changed'), () => new NotFoundError('entry')]) {
      const t = setup();
      // start-changed is the Undo message path only when the caller gave onStartChanged; here it is a plain conflict
      const r = await t.writes.run(t.fail(make()), t.input('comment'));
      expect(r).toEqual({ ok: false, retryable: false });
      expect(t.toasts, 'one late toast').toHaveLength(1);
      expect(t.toasts[0]!.parts).toEqual([LATE_WRITE_TEXT]);
      expect(t.toasts[0]!.action?.label).toBe('Open');
      expect(t.seen.conflict, 'the screen switches to the edit form').toBe(1);
      expect(t.writes.takeInputFailure(), 'a not retryable failure is never remembered').toBe(false);
    }
  });

  test('F-04.47 a second not-retryable failure gives no second toast (one late toast per screen)', async () => {
    const t = setup();
    await t.writes.run(t.fail(new ConflictError('deleted')), t.input('comment'));
    const r = await t.writes.run(t.fail(new NotFoundError('entry')), t.input('settle'));
    expect(r).toEqual({ ok: false, retryable: false });
    expect(t.toasts).toHaveLength(1);
  });

  test('F-04.47 a write on a closed queue (QUEUE_CLOSED) that carries input is not retryable: { ok: false, retryable: false } and the late toast once', async () => {
    const t = setup();
    t.writes.queue.close();
    let called = false;
    const r = await t.writes.run(async () => {
      called = true;
    }, t.input('comment'));
    expect(called, 'a closed queue never runs the write').toBe(false);
    expect(r).toEqual({ ok: false, retryable: false });
    expect(t.toasts).toHaveLength(1);
    expect(t.toasts[0]!.parts).toEqual([LATE_WRITE_TEXT]);
    expect(t.writes.takeInputFailure()).toBe(false);
  });

  test('F-04.47 a successful input write gives { ok: true, value } and calls onSettled({ ok: true })', async () => {
    const t = setup();
    const settled: Settled[] = [];
    const r = await t.writes.run(t.ok, t.input('comment', { onSettled: (x) => settled.push(x) }));
    expect(r).toEqual({ ok: true, value: 'done' });
    expect(settled).toEqual([{ ok: true }]);
  });
});

describe('F-04.47 per-field memory of a refused input write', () => {
  test('F-04.47 a failure of comment then a success of comment: takeInputFailure() is false (the later success of the same field deletes it)', async () => {
    const t = setup();
    await t.writes.run(t.fail(new Error('x')), t.input('comment'));
    await t.writes.run(t.ok, t.input('comment'));
    expect(t.writes.takeInputFailure()).toBe(false);
  });

  test('F-04.47 a failure of rating then a success of comment: takeInputFailure() is true (a success of another field leaves it)', async () => {
    const t = setup();
    await t.writes.run(t.fail(new Error('x')), t.input('rating'));
    await t.writes.run(t.ok, t.input('comment'));
    expect(t.writes.takeInputFailure()).toBe(true);
  });

  test('F-04.47 takeInputFailure() twice in a row: true, then false (the memory is cleared by the look)', async () => {
    const t = setup();
    await t.writes.run(t.fail(new Error('x')), t.input('type'));
    expect(t.writes.takeInputFailure()).toBe(true);
    expect(t.writes.takeInputFailure()).toBe(false);
  });

  test('F-04.47 one remembered failure per field: a newer failure of the same field replaces it, so it is shown again once, and every other field is shown too', async () => {
    const t = setup();
    await t.writes.run(t.fail(new Error('first')), t.input('comment'));
    await t.writes.run(t.fail(new Error('second')), t.input('comment'));
    await t.writes.run(t.fail(new Error('rating')), t.input('rating'));
    t.seen.other.length = 0;
    expect(t.writes.takeInputFailure()).toBe(true);
    expect((t.seen.other as Error[]).map((e) => e.message).sort(), 'comment (the newer one) and rating, each once').toEqual(['rating', 'second']);
  });

  test('F-04.47 after leave() any failure gives the late toast only and nothing is remembered or shown on the screen', async () => {
    const t = setup();
    t.writes.leave();
    const r = await t.writes.run(t.fail(new Error('x')), t.input('comment'));
    expect(r).toEqual({ ok: false, retryable: true });
    expect(t.toasts).toHaveLength(1);
    expect(t.seen.other, 'the old screen is not touched').toEqual([]);
    expect(t.seen.validation).toEqual([]);
    expect(t.writes.takeInputFailure()).toBe(false);
    // not mounted: even a conflict never navigates and never calls the edit-form switch
    await t.writes.run(t.fail(new ConflictError('x')), t.input('settle'));
    expect(t.seen.conflict).toBe(0);
    expect(t.went).toEqual([]);
    expect(t.toasts, 'still one toast').toHaveLength(1);
  });
});

describe('F-04.47 (h) failure state is visible to the very next queued closure (decision 141)', () => {
  test('F-04.47 (h) a comment write that rejects with a plain Error: the next queued closure sees onSettled({ ok: false, retryable: true }) already called and takeInputFailure() true', async () => {
    const t = setup();
    let hook: Settled | undefined;
    const p1 = t.writes.run(t.fail(new Error('x')), t.input('comment', { onSettled: (r) => (hook = r) }));
    let next: { hook: Settled | undefined; taken: boolean } | undefined;
    const p2 = t.writes.queue.run(async () => {
      next = { hook, taken: t.writes.takeInputFailure() }; // same task as the queueing: no await between the two run calls
    });
    await Promise.all([p1, p2]);
    expect(next).toEqual({ hook: { ok: false, retryable: true }, taken: true });
  });

  test('F-04.47 (h) the same with ConflictError: the next queued closure sees onSettled({ ok: false, retryable: false }) already called and takeInputFailure() false', async () => {
    const t = setup();
    let hook: Settled | undefined;
    const p1 = t.writes.run(t.fail(new ConflictError('deleted')), t.input('comment', { onSettled: (r) => (hook = r) }));
    let next: { hook: Settled | undefined; taken: boolean } | undefined;
    const p2 = t.writes.queue.run(async () => {
      next = { hook, taken: t.writes.takeInputFailure() };
    });
    await Promise.all([p1, p2]);
    expect(next).toEqual({ hook: { ok: false, retryable: false }, taken: false });
  });

  test('F-04.47 (h) a NotFoundError and a success are visible to the next closure the same way', async () => {
    const t = setup();
    const hooks: Settled[] = [];
    const seenByNext: Settled[][] = [];
    const p1 = t.writes.run(t.fail(new NotFoundError('entry')), t.input('settle', { onSettled: (r) => hooks.push(r) }));
    const p2 = t.writes.queue.run(async () => void seenByNext.push([...hooks]));
    const p3 = t.writes.run(t.ok, t.input('comment', { onSettled: (r) => hooks.push(r) }));
    const p4 = t.writes.queue.run(async () => void seenByNext.push([...hooks]));
    await Promise.all([p1, p2, p3, p4]);
    expect(seenByNext).toEqual([[{ ok: false, retryable: false }], [{ ok: false, retryable: false }, { ok: true }]]);
  });
});

describe('F-04.47 (i) clearFailure(field)', () => {
  test('F-04.47 (i) a comment failure then clearFailure("comment"): takeInputFailure() is false', async () => {
    const t = setup();
    await t.writes.run(t.fail(new Error('x')), t.input('comment'));
    t.writes.clearFailure('comment');
    expect(t.writes.takeInputFailure()).toBe(false);
  });

  test('F-04.47 (i) clearFailure("rating") leaves a comment failure in place', async () => {
    const t = setup();
    await t.writes.run(t.fail(new Error('x')), t.input('comment'));
    t.writes.clearFailure('rating');
    expect(t.writes.takeInputFailure()).toBe(true);
  });

  test('F-04.47 (i) clearFailure of a field with nothing remembered is harmless', async () => {
    const t = setup();
    t.writes.clearFailure('location');
    expect(t.writes.takeInputFailure()).toBe(false);
  });
});
