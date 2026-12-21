// Shows a toast with an Undo button bound to the write that produced it (#11, ADR 0028, N-09).
// The toast holds the UndoToken of that write; undoLast(token) refuses when something newer was saved.
import type { UndoToken } from '../repo/entries';
import type { AppContext, ToastInput } from './context';
import { UNDO_DONE_TEXT, UNDO_NOTHING_TEXT, undoFailureText } from './view/undo-vm';

export function offerUndo(ctx: Pick<AppContext, 'entries' | 'toast'>, r: { undo: UndoToken; entry?: unknown }, toast: ToastInput): void {
  const token = r.undo;
  const undo = async (): Promise<void> => {
    try {
      const done = await ctx.entries.undoLast(token);
      ctx.toast.show({ parts: [done === null ? UNDO_NOTHING_TEXT : UNDO_DONE_TEXT] }); // no second Undo: there is no redo
    } catch (err) {
      ctx.toast.show({ parts: [undoFailureText(err, { batch: token.batch !== undefined })] });
    }
  };
  ctx.toast.show({ ...toast, undo: () => void undo() });
}
