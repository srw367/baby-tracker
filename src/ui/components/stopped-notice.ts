// The notice after a failed reopen, or an upgrade elsewhere that found something to keep (design
// data-model-and-storage.md 7.4.3, 7.4.8): nothing more can be saved until the parent taps Reload. Unlike a toast it stays, on every screen, at the top of what is visible.
import { KEEP_LINE } from '../boot-error';
import { h } from '../dom';
import { keepingPlaces } from './wait-to-read';

export const STOPPED_TEXT =
  "Nothing more can be saved until you reload, so trying again won't work. If you just entered or changed something, write it down, then tap Reload. What you see here may be out of date.";

export function createStoppedNotice(onReload: () => void): { el: HTMLElement; shown(): boolean; show(): void; destroy(): void } {
  const btn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Reload');
  btn.addEventListener('click', onReload);
  const el = h('div', { class: 'stopped-notice', role: 'status' }, h('p', {}, `${STOPPED_TEXT} ${KEEP_LINE}`), btn);
  el.hidden = true;
  const page = document.documentElement;
  // The page makes room, so the top of a screen can be read and what is scrolled into view stops below the notice.
  const makeRoom = () => page.style.setProperty('--stopped-h', `${el.offsetHeight}px`);
  // iOS moves the visible part down when the keyboard opens: a fixed element would leave it.
  const follow = () => el.style.setProperty('--view-top', `${window.visualViewport?.offsetTop ?? 0}px`);
  let stop = () => {};
  return {
    el,
    shown: () => !el.hidden,
    show() {
      if (!el.hidden) return;
      keepingPlaces(() => {
        el.hidden = false;
        page.classList.add('stopped');
        makeRoom();
      });
      follow();
      const view = window.visualViewport;
      view?.addEventListener('resize', follow);
      view?.addEventListener('scroll', follow);
      const sizes = new ResizeObserver(makeRoom); // the text wraps differently after a turn of the phone
      sizes.observe(el);
      stop = () => {
        view?.removeEventListener('resize', follow);
        view?.removeEventListener('scroll', follow);
        sizes.disconnect();
      };
    },
    destroy: () => stop(),
  };
}
