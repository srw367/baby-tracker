// Compact time box of a catch-up row (F-22, design 4.2): digits on the number pad plus an AM/PM toggle.
// It commits on change, blur and Enter only (ADR 0043 amendment 1); `input` events never change the row.
// The box holds no time rules: the screen's `resolve` turns the typed digits and the toggle into the text to show.
import { h } from '../dom';
import type { Toggle } from '../view/catch-up-vm';

export interface RowTimeBox {
  el: HTMLElement;
  input: HTMLInputElement;
  toggle: HTMLButtonElement;
  toggleState(): Toggle;
  /** True while the text is present but unreadable. */
  invalid(): boolean;
  /** The text differs from what was last taken (no change, blur or Enter yet), or can't be read (#153). */
  holdsText(): boolean;
  /** Focuses the box when its text is unreadable; returns true then. */
  focusInvalid(): boolean;
  /** Sets the shown text and toggle from outside (a re-resolve, a prefill). Clears an unreadable state. */
  set(text: string, toggle: Toggle): void;
  setDisabled(disabled: boolean): void;
}

export function createRowTimeBox(o: {
  label: string; // accessible name of the box, e.g. "Start time"
  text: string;
  toggle: Toggle;
  /** Digits + toggle to the text and toggle to show; null when the digits are not a time. */
  resolve(raw: string, toggle: Toggle): { text: string; toggle: Toggle } | null;
  /** After a commit that changed the row: text '' = emptied. Not called for an unreadable text. */
  changed(text: string, toggle: Toggle): void;
  /** After an unreadable commit (the screen shows the message). */
  rejected(): void;
}): RowTimeBox {
  let toggle = o.toggle;
  let isInvalid = false;
  let committed = o.text;
  const input = h('input', {
    type: 'text',
    class: 'input catch-time-input',
    inputmode: 'numeric',
    pattern: '[0-9:]*',
    autocomplete: 'off',
    enterkeyhint: 'done',
    placeholder: '7:45',
    'aria-label': o.label,
  });
  input.value = o.text;
  const btn = h('button', { type: 'button', class: 'row-ampm' });

  const paintToggle = () => {
    if (btn.textContent !== toggle.ampm) btn.textContent = toggle.ampm;
    btn.setAttribute('aria-pressed', String(toggle.explicit));
  };
  const paintInvalid = () => {
    if (isInvalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  };
  paintToggle();

  const apply = (r: { text: string; toggle: Toggle }) => {
    toggle = r.toggle;
    input.value = r.text;
    committed = r.text;
    isInvalid = false;
    paintToggle();
    paintInvalid();
    o.changed(r.text, toggle);
  };
  const commit = (force = false) => {
    const raw = input.value.trim();
    if (!force && !isInvalid && raw === committed) return; // Enter then blur: one commit
    if (raw === '') {
      isInvalid = false;
      committed = '';
      paintInvalid();
      o.changed('', toggle);
      return;
    }
    const r = o.resolve(raw, toggle);
    if (r === null) {
      isInvalid = true;
      paintInvalid();
      o.rejected();
      return;
    }
    apply(r);
  };
  input.addEventListener('change', () => commit());
  input.addEventListener('blur', () => commit());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commit();
  });
  btn.addEventListener('click', () => {
    toggle = { ampm: toggle.ampm === 'AM' ? 'PM' : 'AM', explicit: true };
    paintToggle();
    commit(true); // a tap is a commit: the row re-resolves at once
  });

  return {
    el: h('span', { class: 'catch-time' }, input, btn),
    input,
    toggle: btn,
    toggleState: () => toggle,
    invalid: () => isInvalid,
    holdsText: () => isInvalid || input.value.trim() !== committed,
    focusInvalid() {
      if (!isInvalid) return false;
      input.focus();
      return true;
    },
    set(text, t) {
      toggle = t;
      isInvalid = false;
      committed = text;
      if (input.value !== text) input.value = text;
      paintToggle();
      paintInvalid();
    },
    setDisabled(d) {
      input.disabled = d;
      btn.disabled = d;
    },
  };
}
