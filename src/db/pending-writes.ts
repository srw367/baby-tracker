// Counts the rw transactions that have not settled, and says when one is slow (design pwa-shell.md 9.5, ADR 0047).
// No DOM, no Dexie. It only watches: a write is never aborted, retried or changed.

export const SLOW_WRITE_MS = 5_000;

/** waiting: the first write passed SLOW_WRITE_MS; failed: a slow write rejected; clear: no slow write is left. */
export type SlowEvent = 'waiting' | 'failed' | 'clear';

export interface PendingWrites {
  /** rw transactions not yet settled. */
  pending(): number;
  /**
   * Resolves only when nothing is pending or held, and still nothing is after a macrotask: one save can be several
   * transactions.
   */
  whenIdle(): Promise<void>;
  onSlow(cb: (e: SlowEvent) => void): () => void;
}

export function createPendingWrites(): PendingWrites & {
  track(write: PromiseLike<unknown>): void;
  /**
   * Something that is not a write is in progress: a read, or an open. whenIdle() waits for the returned release, which
   * counts once however often it is called. pending() and onSlow() ignore holds (#153).
   */
  hold(): () => void;
} {
  let count = 0;
  let holds = 0;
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

  const busy = () => count > 0 || holds > 0;
  const wake = () => {
    if (busy()) return;
    const idle = waiting;
    waiting = [];
    for (const check of idle) check();
  };

  return {
    pending: () => count,
    whenIdle: () =>
      new Promise<void>((resolve) => {
        const check = () => {
          if (busy()) waiting.push(check);
          else setTimeout(() => (busy() ? check() : resolve()), 0);
        };
        check();
      }),
    hold() {
      let held = true;
      holds += 1;
      return () => {
        if (!held) return;
        held = false;
        holds -= 1;
        wake();
      };
    },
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
        wake();
      };
      write.then(
        () => settled(true),
        () => settled(false),
      );
    },
  };
}
