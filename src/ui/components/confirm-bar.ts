// The "Discard …?" question (design 4.7): Discard or Keep editing. Hidden until it is asked.
import { h } from '../dom';

export function createConfirmBar(text: string): { el: HTMLElement; ask(discard: () => void, keep?: () => void): void } {
  const el = h('div', { class: 'confirm-bar' });
  el.hidden = true;
  const close = () => {
    el.replaceChildren();
    el.hidden = true;
  };
  return {
    el,
    ask(discard, keep) {
      const yes = h('button', { type: 'button', class: 'btn' }, 'Discard');
      const no = h('button', { type: 'button', class: 'btn' }, 'Keep editing');
      yes.addEventListener('click', () => {
        close();
        discard();
      });
      no.addEventListener('click', () => {
        close();
        keep?.();
      });
      el.replaceChildren(h('p', {}, text), h('div', { class: 'row-actions' }, yes, no));
      el.hidden = false;
      el.scrollIntoView({ block: 'nearest' }); // a nav tap from far down the screen: show the question
    },
  };
}
