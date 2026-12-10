// Every write of one running screen goes through here (design entry-logging-ui 6.6, ADR 0026): one queue, and one place
// that decides what a failure means. While the screen is mounted a failure shows on the screen (field, form line, the
// edit form, or the Undo message). After the screen was left it never navigates and never touches the old DOM: any
// failure, and a refused write that carries the parent's input, gives ONE toast with an Open action. App text only.
import type { Uuid } from '../../domain/types';
import { ConflictError, NotFoundError, ValidationError } from '../../repo/errors';
import type { AppContext } from '../context';
import { LATE_WRITE_TEXT } from '../view/issue-text';
import { createWriteQueue, QUEUE_CLOSED } from './write-queue';
import type { WriteQueue } from './write-queue';

export interface RunWriteOptions {
  /** The write carries the parent's input (comment, settle, location, rating): a closed queue must not drop it silently. */
  input?: boolean;
  /** A ValidationError while mounted. Default: the screen's own handler. */
  onValidation?(e: ValidationError): void;
  /** A ConflictError with reason 'start-changed' while mounted (checked before the generic conflict branch). */
  onStartChanged?(): void;
}

export type WriteOutcome<T> = { ok: true; value: T } | { ok: false };

export interface RunningWrites {
  readonly queue: WriteQueue;
  /** False once the screen was left (set before the final flush). */
  mounted(): boolean;
  leave(): void;
  /**
   * Queues `write` SYNCHRONOUSLY (call it straight from the event handler; do any async preparation inside `write`),
   * then routes a failure by the rules above. Never rejects.
   */
  run<T>(write: () => Promise<T>, o?: RunWriteOptions): Promise<WriteOutcome<T>>;
}

export function createRunningWrites(
  ctx: Pick<AppContext, 'toast' | 'nav'>,
  o: {
    kind: 'sleep' | 'feed';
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

  const late = () => {
    if (lateShown) return;
    lateShown = true;
    ctx.toast.show({
      parts: [LATE_WRITE_TEXT],
      action: { label: 'Open', run: () => ctx.nav.go({ name: 'log', kind: o.kind, id: o.id }) },
    });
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
    if (e instanceof ConflictError || e instanceof NotFoundError) {
      o.onConflict();
      return;
    }
    if (e instanceof ValidationError) {
      (opts.onValidation ?? o.onValidation)(e);
      return;
    }
    o.onOther(e);
  };

  return {
    queue,
    mounted: () => mounted,
    leave() {
      mounted = false;
    },
    async run(write, opts = {}) {
      try {
        const r = await queue.run(write); // queue.run is reached synchronously: nothing is awaited before it
        if (r === QUEUE_CLOSED) {
          if (opts.input) late();
          return { ok: false };
        }
        return { ok: true, value: r };
      } catch (e) {
        failed(e, opts);
        return { ok: false };
      }
    },
  };
}
