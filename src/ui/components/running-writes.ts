// Every write of one running screen goes through here (design entry-logging-ui 6.6, ADR 0026): one queue, and one place
// that decides what a failure means. While the screen is mounted a failure shows on the screen (field, form line, the
// edit form, or the Undo message). After the screen was left it never navigates and never touches the old DOM: any
// failure, and a refused write that carries the parent's input, gives ONE toast with an Open action. App text only.
//
// #40 (decisions 135 and 141): an outcome says whether a failed write can be retried; an input write names its field, and a
// retryable failure is remembered per field until a later write of that field succeeds, the parent edits the field, or Stop
// has looked at it. All of that state is set INSIDE the queued closure, so the very next closure already sees it.
import type { Uuid } from '../../domain/types';
import { ConflictError, NotFoundError, ValidationError } from '../../repo/errors';
import type { AppContext } from '../context';
import { LATE_WRITE_TEXT } from '../view/issue-text';
import { createWriteQueue, QUEUE_CLOSED } from './write-queue';
import type { WriteQueue } from './write-queue';

export type InputField = 'type' | 'rating' | 'settle' | 'location' | 'comment';

export type Settled = { ok: true } | { ok: false; retryable: boolean };

export interface RunWriteOptions {
  /** The write carries the parent's input (comment, settle, location, rating): a closed queue must not drop it silently. */
  input?: boolean;
  /** Which field an input write belongs to (a failure is remembered per field; a later success of it deletes the memory). */
  field?: InputField;
  /** A ValidationError while mounted. Default: the screen's own handler. */
  onValidation?(e: ValidationError): void;
  /** A ConflictError with reason 'start-changed' while mounted (checked before the generic conflict branch). */
  onStartChanged?(): void;
  /**
   * Called INSIDE the queued closure, after the write settled and before the queue moves on (decision 141): the caller's
   * failure flags are set here, so the very next queued closure (a Stop's check, a retry) already sees them. Never set
   * them from a `.then` on the outcome. It must not throw; if it does, the error is ignored.
   */
  onSettled?(r: Settled): void;
}

/** `retryable` is false for a Conflict or NotFound (the entry is deleted, missing or no longer what the write needs) and for a closed queue. */
export type WriteOutcome<T> = { ok: true; value: T } | { ok: false; retryable: boolean };

export interface RunningWrites {
  readonly queue: WriteQueue;
  /** False once the screen was left (set before the final flush). */
  mounted(): boolean;
  leave(): void;
  /**
   * Stop's check (#40 item 1): true when a retryable input write failed and was not fixed since. The errors that were
   * shown where they failed are shown again (the Stop tap cleared them), and the memory is cleared, so the next Stop checks
   * only newer writes.
   */
  takeInputFailure(): boolean;
  /** Forgets the remembered failure of `field`: the parent edited it, or a retry found nothing left to write (decision 141). */
  clearFailure(field: InputField): void;
  /**
   * Queues `write` SYNCHRONOUSLY (call it straight from the event handler; do any async preparation inside `write`),
   * then routes a failure by the rules above. Never rejects.
   */
  run<T>(write: () => Promise<T>, o?: RunWriteOptions): Promise<WriteOutcome<T>>;
}

export function createRunningWrites(
  ctx: Pick<AppContext, 'toast' | 'nav'>,
  o: {
    kind: 'sleep' | 'feed' | 'outing';
    id: Uuid;
    /** Mounted, and the entry is gone, deleted or no longer a running timer: flush, then show the edit form. */
    onConflict(): void;
    onValidation(e: ValidationError): void;
    onOther(e: unknown): void;
  },
): RunningWrites {
  const queue = createWriteQueue();
  let mounted = true;
  let lateShown = false;
  // Retryable input writes that failed while mounted and that Stop has not looked at yet, one per field; each replays its
  // own error display. Written inside the queued closure (see run), so the next queued closure sees it.
  const inputFailures = new Map<string, () => void>();
  let anonymous = 0;

  const late = () => {
    if (lateShown) return;
    lateShown = true;
    ctx.toast.show({
      parts: [LATE_WRITE_TEXT],
      action: { label: 'Open', run: () => ctx.nav.go({ name: 'log', kind: o.kind, id: o.id }), opensScreen: true },
    });
  };

  const notRetryable = (e: unknown): boolean => e instanceof ConflictError || e instanceof NotFoundError;
  const show = (e: unknown, opts: RunWriteOptions) => {
    if (e instanceof ValidationError) (opts.onValidation ?? o.onValidation)(e);
    else o.onOther(e);
  };

  const failed = (e: unknown, opts: RunWriteOptions) => {
    if (!mounted) {
      late();
      return;
    }
    if (e instanceof ConflictError && e.reason === 'start-changed' && opts.onStartChanged) {
      opts.onStartChanged();
      return;
    }
    if (notRetryable(e)) {
      // The screen switches to the edit form, which cannot show a field error: the parent's input is lost, so say so once.
      if (opts.input) late();
      o.onConflict();
      return;
    }
    show(e, opts);
  };

  const settled = (opts: RunWriteOptions, r: Settled) => {
    try {
      opts.onSettled?.(r);
    } catch {
      /* a caller's hook must never change what the queue does next */
    }
  };

  return {
    queue,
    mounted: () => mounted,
    leave() {
      mounted = false;
    },
    takeInputFailure() {
      const failures = [...inputFailures.values()];
      inputFailures.clear();
      for (const again of failures) again();
      return failures.length > 0;
    },
    clearFailure(field) {
      inputFailures.delete(field);
    },
    async run(write, opts = {}) {
      // Everything another queued closure may need to see is decided HERE, inside the closure that made the write:
      // write-queue.ts starts the next closure from the settled result itself, before any `.then` on our outcome runs.
      const wrapped = async () => {
        try {
          const v = await write();
          if (opts.input && opts.field) inputFailures.delete(opts.field);
          settled(opts, { ok: true });
          return v;
        } catch (e) {
          const retryable = !notRetryable(e);
          if (mounted && opts.input && retryable) inputFailures.set(opts.field ?? `anonymous-${anonymous++}`, () => show(e, opts));
          settled(opts, { ok: false, retryable });
          throw e;
        }
      };
      try {
        const r = await queue.run(wrapped); // queue.run is reached synchronously: nothing is awaited before it
        if (r === QUEUE_CLOSED) {
          if (opts.input) late();
          return { ok: false, retryable: false };
        }
        return { ok: true, value: r };
      } catch (e) {
        failed(e, opts);
        return { ok: false, retryable: !notRetryable(e) };
      }
    },
  };
}
