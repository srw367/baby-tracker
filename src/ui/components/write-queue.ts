// One write queue per running screen (design entry-logging-ui 6.6, ADR 0026). Writes run one at a time, in call order.
// close() refuses NEW calls only: everything already queued runs to the end, so input the parent gave is never lost.
// A failed write rejects its own caller (who handles it where it was queued) and does not stop later writes.

/** What `run` resolves to after `close()`: a symbol, so it can never be mistaken for a write result. */
export const QUEUE_CLOSED: unique symbol = Symbol('write-queue-closed');

export interface WriteQueue {
  /** Runs `write` after every earlier one has settled, in call order. Never two at once.
   *  After close(): `write` is not called and the promise resolves to QUEUE_CLOSED. */
  run<T>(write: () => Promise<T>): Promise<T | typeof QUEUE_CLOSED>;
  /** Resolves when everything queued so far has settled. */
  idle(): Promise<void>;
  /** Refuses NEW calls only. Writes already queued always run to the end; nothing is cancelled. */
  close(): void;
}

export function createWriteQueue(): WriteQueue {
  let tail: Promise<void> = Promise.resolve();
  let closed = false;
  return {
    run<T>(write: () => Promise<T>): Promise<T | typeof QUEUE_CLOSED> {
      if (closed) return Promise.resolve(QUEUE_CLOSED);
      const result = tail.then(() => write());
      tail = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
    idle: () => tail,
    close() {
      closed = true;
    },
  };
}
