// Undo texts and the delete-confirm switch (docs/design/timeline.md 4.2, ADR 0028). Pure: no DOM. App text only:
// no field value and no error message ever goes into these strings (P-09).
import { ConflictError } from '../../repo/errors';

/** Which deletes ask first: only a running timer ('running'), every delete ('all') or none ('none'). ADR 0028. */
export const CONFIRM_DELETE: 'running' | 'all' | 'none' = 'running';

export const UNDO_DONE_TEXT = 'Undone.';
export const UNDO_NOTHING_TEXT = "There's nothing to undo.";
export const UNDO_STALE_TEXT = 'Something else was saved since, so Undo was not applied.';
export const UNDO_CHANGED_TEXT = 'This entry was changed since, so Undo was not applied.';
export const UNDO_BATCH_CHANGED_TEXT = 'One of these entries was changed since, so Undo was not applied.';
export const UNDO_FAILED_TEXT = "Undo didn't work. Try again.";
export const CONFIRM_RUNNING_DELETE_TEXT = 'Delete this running timer?';

/** The toast text for a refused or failed Undo. */
export function undoFailureText(err: unknown, o: { batch?: boolean } = {}): string {
  if (err instanceof ConflictError) {
    if (err.reason === 'undo-stale') return UNDO_STALE_TEXT;
    if (err.reason === 'undo-changed') return o.batch ? UNDO_BATCH_CHANGED_TEXT : UNDO_CHANGED_TEXT;
    if (err.reason === 'timer-running') {
      // Only the kind word is taken from the message; nothing else of it is shown.
      const kind = /^A (sleep|feed|outing) timer/.exec(err.message)?.[1] ?? 'sleep';
      return `Another ${kind} timer is running, so Undo was not applied.`;
    }
  }
  return UNDO_FAILED_TEXT;
}

/** Should a delete of this entry ask first? */
export function needsDeleteConfirm(running: boolean): boolean {
  return CONFIRM_DELETE === 'all' || (CONFIRM_DELETE === 'running' && running);
}
