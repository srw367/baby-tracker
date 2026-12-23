// Frame of every entry form: Back, title, discard confirm bar, a form-level error line, and the form guard
// registration (design 4.4, 4.7). The nav bar is shown on log routes; Back and Cancel are also exits.
import type { AppContext } from '../context';
import { h } from '../dom';

export interface FormFrame {
  el: HTMLElement;
  /** Append the fields and the kind-specific part here. */
  body: HTMLElement;
  showError(message: string): void;
  /**
   * After a refused Save (#126): repeats the first field message on screen in the error line, so the reason is by the
   * button, and follows it until it goes. The repeat is not an alert: the field's own message is the announcement.
   * Does nothing when no field shows a message, or while the line shows a message of the whole form.
   */
  repeatFieldError(): void;
  /**
   * Moves the error line directly above `el`, the save button or buttons; a message shown there is brought into view
   * with it (#123). A press on them leaves the focused box alone, and the box is left inside the click: a message that
   * comes or goes on blur would otherwise move the button between press and release and lose the tap (#126).
   */
  errorAbove(el: HTMLElement): void;
  setTitle(title: string): void;
  /** Unregister from the form guard (after a successful save, and on unmount). */
  release(): void;
}

export function createFormFrame(ctx: Pick<AppContext, 'forms' | 'nav'>, o: { title: string; isDirty(): boolean; backLabel?: string; discardText?: string }): FormFrame {
  const bar = h('div', { class: 'confirm-bar' });
  bar.hidden = true;
  const error = h('p', { class: 'field-error', role: 'alert' });
  error.hidden = true;
  const body = h('div', { class: 'form-body' });

  let anchor: HTMLElement | undefined;
  let follow: MutationObserver | undefined;
  // The messages of the form's own fields, top to bottom. A running timer's card has warnings of its own.
  const fieldErrors = () =>
    Array.from(body.querySelectorAll<HTMLElement>('.field-error'))
      .filter((p) => p !== error && !p.closest('[hidden], .timer-card') && p.textContent)
      .map((p) => p.textContent as string);
  // Always writes the text: the same refusal a second time is a change, so it is announced again.
  const put = (message: string) => {
    error.textContent = message;
    error.hidden = message === '';
  };
  const unfollow = () => {
    follow?.disconnect();
    follow = undefined;
    error.setAttribute('role', 'alert');
  };
  const reveal = () => {
    if (!anchor) return;
    // The message comes last, so it wins when both do not fit.
    anchor.scrollIntoView({ block: 'nearest' });
    error.scrollIntoView({ block: 'nearest' });
  };
  let release: () => void = () => {};
  const confirmLeave = (proceed: () => void) => {
    bar.replaceChildren();
    const discard = h('button', { type: 'button', class: 'btn' }, 'Discard');
    const keep = h('button', { type: 'button', class: 'btn' }, 'Keep editing');
    discard.addEventListener('click', () => {
      release();
      bar.replaceChildren();
      bar.hidden = true;
      proceed();
    });
    keep.addEventListener('click', () => {
      bar.replaceChildren();
      bar.hidden = true;
    });
    bar.append(h('p', {}, o.discardText ?? 'Discard this entry?'), h('div', { class: 'row-actions' }, discard, keep));
    bar.hidden = false;
    bar.scrollIntoView({ block: 'nearest' }); // a nav tap from far down the form: show the question
  };
  release = ctx.forms.register(o.isDirty, confirmLeave);

  const heading = h('h2', {}, o.title);
  const back = h('button', { type: 'button', class: 'btn btn-back' }, o.backLabel ?? '‹ Back');
  back.addEventListener('click', () => {
    const go = () => ctx.nav.finish({ name: 'home' });
    if (ctx.forms.guardLeave(go)) go();
  });

  return {
    el: h('div', { class: 'form-frame' }, h('div', { class: 'form-head' }, back, heading), bar, body, error),
    body,
    showError(message) {
      unfollow();
      put(message);
      if (message) reveal();
    },
    repeatFieldError() {
      const messages = fieldErrors();
      const message = messages[0];
      // "Couldn't save", or an issue that has no field, is never replaced.
      if (!message || (!error.hidden && !messages.includes(error.textContent ?? ''))) return;
      unfollow();
      error.removeAttribute('role');
      put(message);
      reveal();
      follow = new MutationObserver(() => {
        const next = fieldErrors()[0] ?? '';
        if (next !== error.textContent) put(next); // the observer sees this line too
      });
      follow.observe(body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    },
    errorAbove(el) {
      anchor = el;
      el.addEventListener('mousedown', (e) => {
        if ((e.target as Element).closest('button')) e.preventDefault();
      });
      el.addEventListener(
        'click',
        () => {
          const box = document.activeElement;
          if (box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement) box.blur();
        },
        { capture: true },
      );
      el.before(error);
      el.classList.add('error-anchor');
      error.classList.add('error-anchor');
    },
    setTitle(title) {
      heading.textContent = title;
    },
    release: () => release(),
  };
}
