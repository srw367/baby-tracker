// Delete on a running screen (#11, F-07, ADR 0026, ADR 0028). The delete goes through the screen's write queue, after
// every input write that is already queued (the flush comes first, as it does for Stop), so the parent's input is never
// lost behind it. A running timer asks first (CONFIRM_DELETE). The toast offers Undo bound to this delete.
import type { Entry, Uuid } from '../../domain/types';
import type { WriteResult } from '../../repo/entries';
import type { AppContext } from '../context';
import { returnRoute } from '../return-route';
import { offerUndo } from '../undo';
import { createDeleteControl } from './delete-button';
import type { DeleteControl } from './delete-button';
import type { RunningWrites, WriteOutcome } from './running-writes';

export function createRunningDelete(
  ctx: Pick<AppContext, 'entries' | 'toast' | 'nav'>,
  o: {
    id: Uuid;
    /** Toast text, e.g. "Sleep deleted"; a function when it depends on the entry as it was deleted. */
    deleted: string | ((entry: Entry) => string);
    writes: RunningWrites;
    /** Queues the screen's pending input writes (flush mode 'retry'), synchronously. */
    flush(): Array<Promise<WriteOutcome<unknown>>>;
    frame: { release(): void };
    /** The screen ignores live updates while it is leaving (the delete itself would otherwise show the edit form). */
    setLeaving(v: boolean): void;
  },
): DeleteControl {
  return createDeleteControl({
    running: true,
    onDelete: () =>
      new Promise<boolean>((resolve) => {
        const flushed = o.flush(); // queued here, synchronously, before the delete
        const outcome = o.writes.run(async () => {
          await Promise.all(flushed); // input that failed is not worth keeping: the entry is going away
          o.setLeaving(true);
          try {
            return await ctx.entries.softDelete(o.id);
          } catch (e) {
            o.setLeaving(false);
            throw e;
          }
        });
        void outcome.then((r) => {
          if (!r.ok) {
            resolve(false);
            return;
          }
          o.writes.queue.close(); // only after a successful delete
          o.frame.release();
          const gone = r.value as WriteResult;
          offerUndo(ctx, gone, { parts: [typeof o.deleted === 'string' ? o.deleted : o.deleted(gone.entry)] });
          ctx.nav.finish(returnRoute(ctx));
          resolve(true);
        });
      }),
  });
}
