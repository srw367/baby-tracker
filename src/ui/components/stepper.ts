// A number typed as text with a minus and a plus button (design 6.2, 6.3). The text is an input value only.
import { h } from '../dom';

export interface Stepper {
  el: HTMLElement;
  value(): string;
  /** True while the text box has the keyboard focus (a repaint must not overwrite what is being typed). */
  hasFocus(): boolean;
  setValue(v: string): void;
  showError(message: string): void;
  /** Focuses the text box without scrolling to it. */
  focus(): void;
}

export function createStepper(o: {
  label: string; // accessible name of the text box, e.g. "Amount (oz)"
  inputmode: 'decimal' | 'numeric';
  unit: string; // shown after the box, e.g. "oz"
  initial: string;
  step(text: string, dir: 1 | -1): string;
  onChange(text: string): void;
  onBlur?(text: string): void;
}): Stepper {
  const input = h('input', { type: 'text', class: 'input', 'aria-label': o.label, inputmode: o.inputmode, autocomplete: 'off', enterkeyhint: 'done' });
  input.value = o.initial;
  const less = h('button', { type: 'button', class: 'btn', 'aria-label': `Less: ${o.label}` }, '−');
  const more = h('button', { type: 'button', class: 'btn', 'aria-label': `More: ${o.label}` }, '+');
  const error = h('p', { class: 'field-error', role: 'alert' });
  error.hidden = true;

  const change = () => o.onChange(input.value);
  input.addEventListener('input', change);
  input.addEventListener('blur', () => o.onBlur?.(input.value));
  less.addEventListener('click', () => {
    input.value = o.step(input.value, -1);
    change();
  });
  more.addEventListener('click', () => {
    input.value = o.step(input.value, 1);
    change();
  });

  return {
    el: h('div', { class: 'field' }, h('div', { class: 'stepper' }, less, input, more, h('span', { class: 'stepper-unit' }, o.unit)), error),
    value: () => input.value,
    hasFocus: () => document.activeElement === input,
    focus: () => input.focus({ preventScroll: true }),
    setValue(v) {
      input.value = v;
    },
    showError(message) {
      error.textContent = message;
      error.hidden = message === '';
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    },
  };
}
