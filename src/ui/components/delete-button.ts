// The Delete control of an edit or running screen (#11, F-07, N-09; ADR 0028). One tap deletes a finished entry (the toast
// then offers Undo); a running timer, or every entry when CONFIRM_DELETE is 'all', asks first. App text only.
import { clear, h } from '../dom';
import { CONFIRM_RUNNING_DELETE_TEXT, needsDeleteConfirm } from '../view/undo-vm';

export const CONFIRM_ENTRY_DELETE_TEXT = 'Delete this entry?';

export interface DeleteControl {
  el: HTMLElement;
  /** Enables or disables the buttons (while a save or a delete is in flight). */
  setDisabled(disabled: boolean): void;
}

/** `onDelete` does the delete and the navigation; it resolves false when the delete failed (the control is usable again). */
export function createDeleteControl(o: { running: boolean; onDelete(): Promise<boolean> }): DeleteControl {
  const del = h('button', { type: 'button', class: 'btn btn-danger btn-action' }, 'Delete');
  const bar = h('div', { class: 'confirm-bar' });
  bar.hidden = true;
  const el = h('div', { class: 'delete-control' }, del, bar);
  let disabled = false;
  let busy = false;
  const buttons = (): HTMLButtonElement[] => [del, ...Array.from(bar.querySelectorAll('button'))];
  const sync = () => {
    for (const b of buttons()) b.disabled = disabled || busy;
  };

  const run = async () => {
    if (busy) return;
    busy = true;
    sync();
    let ok = false;
    try {
      ok = await o.onDelete();
    } catch {
      ok = false;
    }
    if (!ok) {
      busy = false;
      del.hidden = false;
      bar.hidden = true;
      clear(bar);
      sync();
    }
  };

  del.addEventListener('click', () => {
    if (busy) return;
    if (!needsDeleteConfirm(o.running)) {
      void run();
      return;
    }
    const confirm = h('button', { type: 'button', class: 'btn btn-danger' }, 'Delete');
    const cancel = h('button', { type: 'button', class: 'btn' }, 'Cancel');
    confirm.addEventListener('click', () => void run());
    cancel.addEventListener('click', () => {
      bar.hidden = true;
      clear(bar);
      del.hidden = false;
    });
    clear(bar);
    bar.append(h('p', {}, o.running ? CONFIRM_RUNNING_DELETE_TEXT : CONFIRM_ENTRY_DELETE_TEXT), h('div', { class: 'row-actions' }, confirm, cancel));
    del.hidden = true;
    bar.hidden = false;
    sync();
  });

  return {
    el,
    setDisabled(v) {
      disabled = v;
      sync();
    },
  };
}
