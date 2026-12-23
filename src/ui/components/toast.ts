// One message at a time, role="status", hides after 6 s (design 8.2). Text goes in as text nodes;
// user text is its own bdi element. A toast with an Undo lasts 8 s and waits while focus is inside it (#11, N-09).
import type { ToastInput } from '../context';
import { clear, h } from '../dom';

export const TOAST_MS = 6000;
export const UNDO_TOAST_MS = 8000;

export function createToast(): { el: HTMLElement; show(t: ToastInput): void } {
  const el = h('div', { class: 'toast', role: 'status' });
  el.hidden = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lifetime = TOAST_MS;
  const stop = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const hide = () => {
    stop();
    el.hidden = true;
    clear(el);
  };
  const start = () => {
    stop();
    timer = setTimeout(hide, lifetime);
  };
  // Focus inside the toast (VoiceOver, keyboard) pauses the countdown; leaving it starts a fresh one.
  el.addEventListener('focusin', stop);
  el.addEventListener('focusout', () => {
    if (!el.hidden) start();
  });
  return {
    el,
    show(t) {
      stop();
      clear(el);
      el.append(h('span', {}, ...t.parts.map((p) => (typeof p === 'string' ? p : h('bdi', {}, p.user)))));
      if (t.action) {
        const run = t.action.run;
        const b = h('button', { type: 'button', class: 'btn' }, t.action.label);
        if (t.action.opensScreen) b.setAttribute('data-nav', '');
        b.addEventListener('click', () => {
          hide();
          run();
        });
        el.append(b);
      }
      if (t.undo) {
        const undo = t.undo;
        const b = h('button', { type: 'button', class: 'btn' }, 'Undo');
        b.addEventListener('click', () => {
          hide(); // hidden first: no double tap
          undo();
        });
        el.append(b);
      }
      el.hidden = false;
      lifetime = t.undo ? UNDO_TOAST_MS : TOAST_MS;
      start();
    },
  };
}
