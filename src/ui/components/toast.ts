// One message at a time, role="status", hides after 6 s (design 8.2). Text goes in as text nodes;
// user text is its own bdi element.
import type { ToastInput } from '../context';
import { clear, h } from '../dom';

export const TOAST_MS = 6000;

export function createToast(): { el: HTMLElement; show(t: ToastInput): void } {
  const el = h('div', { class: 'toast', role: 'status' });
  el.hidden = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const hide = () => {
    el.hidden = true;
    clear(el);
  };
  return {
    el,
    show(t) {
      if (timer !== undefined) clearTimeout(timer);
      clear(el);
      el.append(h('span', {}, ...t.parts.map((p) => (typeof p === 'string' ? p : h('bdi', {}, p.user)))));
      if (t.action) {
        const run = t.action.run;
        const b = h('button', { type: 'button', class: 'btn' }, t.action.label);
        b.addEventListener('click', () => {
          hide();
          run();
        });
        el.append(b);
      }
      el.hidden = false;
      timer = setTimeout(hide, TOAST_MS);
    },
  };
}
