// Comment field (design 4.3): a button that expands to a textarea. The text is an input value only.
import { COMMENT_MAX } from '../../domain/limits';
import { h } from '../dom';

export interface CommentField {
  el: HTMLElement;
  value(): string;
  /** Shows a comment stored elsewhere, without calling onChange. */
  setValue(v: string): void;
  showError(message: string): void;
}

export function createCommentField(o: { initial: string; onChange(v: string): void }): CommentField {
  const area = h('textarea', {
    class: 'input',
    'aria-label': 'Comment',
    maxlength: String(COMMENT_MAX),
    autocapitalize: 'sentences',
    autocomplete: 'off',
    rows: '3',
  });
  area.value = o.initial;
  const counter = h('p', { class: 'muted' });
  counter.hidden = true;
  const error = h('p', { class: 'field-error', role: 'alert' });
  error.hidden = true;
  const open = h('button', { type: 'button', class: 'btn' }, 'Add a comment');
  const body = h('div', {}, area, counter, error);
  body.hidden = o.initial === '';
  open.hidden = o.initial !== '';
  open.addEventListener('click', () => {
    open.hidden = true;
    body.hidden = false;
    area.focus();
  });
  area.addEventListener('input', () => {
    counter.hidden = area.value.length <= 900;
    counter.textContent = `${area.value.length} / ${COMMENT_MAX}`;
    o.onChange(area.value);
  });
  return {
    el: h('div', { class: 'field' }, open, body),
    value: () => area.value,
    setValue(v) {
      area.value = v;
      if (v === '') return; // an open box stays open: nothing on the screen moves
      open.hidden = true;
      body.hidden = false;
    },
    showError(message) {
      error.textContent = message;
      error.hidden = message === '';
      if (message) {
        open.hidden = true;
        body.hidden = false;
        area.setAttribute('aria-invalid', 'true');
      } else area.removeAttribute('aria-invalid');
    },
  };
}
