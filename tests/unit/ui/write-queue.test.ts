// #35 one write queue per running screen (design entry-logging-ui 6.6, ADR 0026): F-04.31 and F-04.38.
//
// API (design 6.6), src/ui/components/write-queue.ts:
//   export const QUEUE_CLOSED: unique symbol;
//   createWriteQueue(): { run<T>(write: () => Promise<T>): Promise<T | typeof QUEUE_CLOSED>; idle(): Promise<void>; close(): void }
// ASSUMPTION (design: "a failure of one write is handled where it was queued"): the promise returned by `run` rejects
// with the write's own error, so the caller that queued it can handle it. The queue itself carries on.
import { describe, expect, test } from 'vitest';
import { QUEUE_CLOSED, createWriteQueue } from '../../../src/ui/components/write-queue';

interface Deferred<T> {
  promise: Promise<T>;
  resolve(v: T): void;
  reject(e: unknown): void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}
/** Lets every already-resolved promise callback run. */
const flush = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

describe('F-04.31 the write queue runs writes one at a time, in call order', () => {
  test('F-04.31 a slow first write finishes before a fast second one starts; the log is A start, A end, B start, B end', async () => {
    const q = createWriteQueue();
    const log: string[] = [];
    const a = deferred<string>();
    const pa = q.run(async () => {
      log.push('A start');
      const v = await a.promise;
      log.push('A end');
      return v;
    });
    const pb = q.run(async () => {
      log.push('B start');
      log.push('B end');
      return 'b';
    });
    await flush();
    expect(log).toEqual(['A start']); // B waits while A is still in flight
    a.resolve('a');
    expect(await pa).toBe('a');
    expect(await pb).toBe('b');
    expect(log).toEqual(['A start', 'A end', 'B start', 'B end']);
  });

  test('F-04.31 never two at once: with five writes of different speeds the number running at a time never exceeds 1', async () => {
    const q = createWriteQueue();
    let running = 0;
    let peak = 0;
    const order: number[] = [];
    const gates = [0, 1, 2, 3, 4].map(() => deferred<void>());
    const ps = gates.map((g, i) =>
      q.run(async () => {
        running += 1;
        peak = Math.max(peak, running);
        order.push(i);
        await g.promise;
        running -= 1;
        return i;
      }),
    );
    // release them in the reverse of call order: the queue must still keep call order
    for (const i of [4, 3, 2, 1, 0]) {
      gates[i]!.resolve();
      await flush();
    }
    expect(await Promise.all(ps)).toEqual([0, 1, 2, 3, 4]);
    expect(order).toEqual([0, 1, 2, 3, 4]);
    expect(peak).toBe(1);
  });

  test('F-04.31 each run resolves to its own write result', async () => {
    const q = createWriteQueue();
    const out = await Promise.all([q.run(async () => 1), q.run(async () => 'two'), q.run(async () => ({ three: 3 }))]);
    expect(out).toEqual([1, 'two', { three: 3 }]);
  });

  test('F-04.31 a write queued after an earlier one finished still runs after the ones queued before it', async () => {
    const q = createWriteQueue();
    const log: string[] = [];
    const p1 = q.run(async () => {
      log.push('1');
    });
    const p2 = q.run(async () => {
      log.push('2');
    });
    await p1;
    const p3 = q.run(async () => {
      log.push('3');
    });
    await Promise.all([p2, p3]);
    expect(log).toEqual(['1', '2', '3']);
  });

  test('F-04.31 a rejected write does not stop later writes: its own run rejects with its error, the next two still run', async () => {
    const q = createWriteQueue();
    const log: string[] = [];
    const boom = new Error('boom');
    const p1 = q.run(async () => {
      log.push('1');
      throw boom;
    });
    const p2 = q.run(async () => {
      log.push('2');
      return 'two';
    });
    const p3 = q.run(async () => {
      log.push('3');
      return 'three';
    });
    await expect(p1).rejects.toBe(boom);
    expect(await p2).toBe('two');
    expect(await p3).toBe('three');
    expect(log).toEqual(['1', '2', '3']);
  });

  test('F-04.31 a write function that throws synchronously (not async) is also just a failed write: later ones run', async () => {
    const q = createWriteQueue();
    const p1 = q.run((() => {
      throw new Error('sync boom');
    }) as () => Promise<never>);
    const p2 = q.run(async () => 'ok');
    await expect(p1).rejects.toThrow('sync boom');
    expect(await p2).toBe('ok');
  });

  test('F-04.31 idle() resolves only after everything queued so far has settled, a rejected write included', async () => {
    const q = createWriteQueue();
    const gate = deferred<void>();
    let done = 0;
    const p1 = q.run(async () => {
      await gate.promise;
      done += 1;
      throw new Error('first fails');
    });
    p1.catch(() => {});
    const p2 = q.run(async () => {
      done += 1;
    });
    let idled = false;
    const idle = q.idle().then(() => {
      idled = true;
    });
    await flush();
    expect(idled).toBe(false);
    gate.resolve();
    await idle;
    expect(done).toBe(2);
    await p2;
  });

  test('F-04.31 idle() on an empty queue resolves at once', async () => {
    await expect(createWriteQueue().idle()).resolves.toBeUndefined();
  });

  test('F-04.31 idle() does not wait for writes queued after it was called', async () => {
    const q = createWriteQueue();
    const first = deferred<void>();
    const late = deferred<void>();
    void q.run(() => first.promise);
    const idle = q.idle();
    const pLate = q.run(() => late.promise); // queued after idle() was asked for
    first.resolve();
    await idle; // must not hang on `late`
    late.resolve();
    await pLate;
  });
});

describe('F-04.38 closing the queue refuses new calls and cancels nothing', () => {
  test('F-04.38 QUEUE_CLOSED is a symbol, so it can never be mistaken for a write result', () => {
    expect(typeof QUEUE_CLOSED).toBe('symbol');
  });

  test('F-04.38 writes queued before close() all run to the end and resolve with their results, in order', async () => {
    const q = createWriteQueue();
    const log: string[] = [];
    const g = deferred<void>();
    const p1 = q.run(async () => {
      await g.promise;
      log.push('1');
      return 'one';
    });
    const p2 = q.run(async () => {
      log.push('2');
      return 'two';
    });
    const p3 = q.run(async () => {
      log.push('3');
      return 'three';
    });
    q.close(); // while p1 is in flight and p2, p3 are waiting
    g.resolve();
    expect(await Promise.all([p1, p2, p3])).toEqual(['one', 'two', 'three']);
    expect(log).toEqual(['1', '2', '3']);
  });

  test('F-04.38 run after close() resolves to QUEUE_CLOSED and the write function is never called', async () => {
    const q = createWriteQueue();
    q.close();
    let called = 0;
    const out = await q.run(async () => {
      called += 1;
      return 'x';
    });
    expect(out).toBe(QUEUE_CLOSED);
    expect(out).not.toBeUndefined();
    expect(called).toBe(0);
  });

  test('F-04.38 a run after close() while an earlier write is still in flight is refused; the earlier write is not cancelled', async () => {
    const q = createWriteQueue();
    const g = deferred<string>();
    const p1 = q.run(() => g.promise);
    q.close();
    let called = false;
    const refused = await q.run(async () => {
      called = true;
    });
    expect(refused).toBe(QUEUE_CLOSED);
    expect(called).toBe(false);
    g.resolve('finished');
    expect(await p1).toBe('finished');
  });

  test('F-04.38 a write that returns undefined resolves to undefined, not QUEUE_CLOSED; after close() every run gives the same signal', async () => {
    const q = createWriteQueue();
    const ok = await q.run(async () => undefined);
    expect(ok).toBeUndefined();
    q.close();
    const a = await q.run(async () => undefined);
    const b = await q.run(async () => 5);
    expect(a).toBe(QUEUE_CLOSED);
    expect(b).toBe(QUEUE_CLOSED);
  });

  test('F-04.38 close() twice is harmless', async () => {
    const q = createWriteQueue();
    const p = q.run(async () => 'a');
    q.close();
    expect(() => q.close()).not.toThrow();
    expect(await p).toBe('a');
    expect(await q.run(async () => 'b')).toBe(QUEUE_CLOSED);
  });

  test('F-04.38 idle() still resolves after close(), once the writes queued before it have settled', async () => {
    const q = createWriteQueue();
    const g = deferred<void>();
    let finished = false;
    void q.run(async () => {
      await g.promise;
      finished = true;
    });
    q.close();
    const idle = q.idle();
    g.resolve();
    await idle;
    expect(finished).toBe(true);
  });

  test('F-04.38 a rejected write queued before close() still rejects its own caller, and close() still refuses new calls', async () => {
    const q = createWriteQueue();
    const p = q.run(async () => {
      throw new Error('late failure');
    });
    q.close();
    await expect(p).rejects.toThrow('late failure');
    expect(await q.run(async () => 1)).toBe(QUEUE_CLOSED);
  });
});
