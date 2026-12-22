// Counts the rw transactions that have not settled, and says when one is slow (design pwa-shell.md 9.5, ADR 0047).
// No DOM, no Dexie. It only watches: a write is never aborted, retried or changed.

export const SLOW_WRITE_MS = 5_000;

/** waiting: the first write passed SLOW_WRITE_MS; failed: a slow write rejected; clear: no slow write is left. */
export type SlowEvent = 'waiting' | 'failed' | 'clear';

export interface PendingWrites {
  /** rw transactions not yet settled. */
  pending(): number;
  /** Resolves only when nothing is pending and still nothing is after a macrotask: one save can be several transactions. */
  whenIdle(): Promise<void>;
  onSlow(cb: (e: SlowEvent) => void): () => void;
}

export function createPendingWrites(): PendingWrites & { track(write: PromiseLike<unknown>): void } {
  let count = 0;
  let slow = 0;
  let listeners: Array<(e: SlowEvent) => void> = [];
  let waiting: Array<() => void> = [];

  const emit = (e: SlowEvent) => {
    for (const l of listeners) {
      try {
        l(e);
      } catch {
        // A listener must never disturb the count or the write.
      }
    }
  };

  return {
    pending: () => count,
    whenIdle: () =>
      new Promise<void>((resolve) => {
        const check = () => {
          if (count > 0) waiting.push(check);
          else setTimeout(() => (count === 0 ? resolve() : check()), 0);
        };
        check();
      }),
    onSlow(cb) {
      listeners = [...listeners, cb];
      return () => void (listeners = listeners.filter((l) => l !== cb));
    },
    track(write) {
      count += 1;
      let isSlow = false;
      const timer = setTimeout(() => {
        isSlow = true;
        slow += 1;
        if (slow === 1) emit('waiting');
      }, SLOW_WRITE_MS);
      const settled = (ok: boolean) => {
        clearTimeout(timer);
        count -= 1;
        if (isSlow) {
          slow -= 1;
          if (!ok) emit('failed');
          if (slow === 0) emit('clear');
        }
        if (count === 0) {
          const idle = waiting;
          waiting = [];
          for (const check of idle) check();
        }
      };
      write.then(
        () => settled(true),
        () => settled(false),
      );
    },
  };
}
