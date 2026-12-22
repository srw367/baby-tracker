// The "Not saved yet" notice: a modal dialog that holds the screen while a write is slow (design pwa-shell.md 9.5,
// ADR 0047). It has no button: nothing can be done inside it. It never touches the write.
import type { PendingWrites } from '../../db/pending-writes';
import type { AppContext } from '../context';
import { h } from '../dom';

export const SAVE_WAIT_TITLE = 'Not saved yet';
export const SAVE_WAIT_TEXT =
  'Keep this app open. If it is also open in a browser tab, switch to that tab, let any saving finish, close it and come back here. If you have to close this app, check the timeline before you log this again.';
export const NOT_SAVED_TEXT = 'The change that was waiting was not saved.';

export function createSaveWait(
  writes: PendingWrites,
  toast: AppContext['toast'],
): { el: HTMLDialogElement; isOpen(): boolean; failures(): number; destroy(): void } {
  const el = h(
    'dialog',
    { class: 'save-wait', role: 'alertdialog', tabindex: '-1', 'aria-labelledby': 'save-wait-title', 'aria-describedby': 'save-wait-text' },
    h('h2', { id: 'save-wait-title' }, SAVE_WAIT_TITLE),
    h('p', { id: 'save-wait-text' }, SAVE_WAIT_TEXT),
  );
  let slow = false;
  let failed = 0;
  const open = () => {
    if (!el.open) el.showModal();
    el.focus();
  };
  // Escape or Android's Back: refused. A browser may close it anyway on the second try, so it opens again.
  el.addEventListener('cancel', (e) => e.preventDefault());
  el.addEventListener('close', () => {
    if (slow) open();
  });
  const off = writes.onSlow((e) => {
    if (e === 'failed') {
      failed += 1;
      toast.show({ parts: [NOT_SAVED_TEXT] }); // the form may be gone, so say it here too
      return;
    }
    slow = e === 'waiting';
    if (slow) open();
    else if (el.open) el.close();
  });
  return { el, isOpen: () => slow, failures: () => failed, destroy: off };
}
