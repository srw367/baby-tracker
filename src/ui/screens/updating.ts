// The "Updating your data" screen (design data-model-and-storage.md 7.4.2 to 7.4.4, ADR 0049). It has no button, because a
// tap could only restart the work, and shows a count but no data (P-09). Imports dom.ts and the texts only.
import { KEEP_LINE, UPDATING_TEXT } from '../boot-error';
import { clear, h } from '../dom';

/** Without progress for this long, the screen says how to start over. */
const STALL_MS = 120_000;

export function createUpdatingScreen(root: HTMLElement) {
  const count = h('p', {});
  const keep = h('p', {}, KEEP_LINE);
  const advice = h('p', {}, UPDATING_TEXT.advice);
  // A screen reader reads a status region whole on each change, so the count is in none, and the advice has its own.
  const adviceRegion = h('div', { role: 'status' });
  const number = new Intl.NumberFormat('en-US');
  let on = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let locks: WakeLockSentinel[] = [];

  const restart = () => {
    clearTimeout(timer);
    advice.remove();
    timer = setTimeout(() => adviceRegion.append(advice), STALL_MS);
  };
  const release = (lock: WakeLockSentinel) => void lock.release().catch(() => {});
  // Keeps the screen from locking, where the phone can. Missing, throwing or refused (also late): nothing changes.
  const keepAwake = () => {
    try {
      void navigator.wakeLock?.request('screen').then(
        (lock) => (on ? void locks.push(lock) : release(lock)),
        () => {},
      );
    } catch {
      // The text asks the parent for the same thing.
    }
  };
  // The browser drops the lock when the app is left, and the 2 minutes count only from the return.
  const onVisibility = () => {
    if (document.visibilityState !== 'visible') return;
    restart();
    keepAwake();
  };

  return {
    show() {
      if (on) return;
      on = true;
      const news = h('div', { role: 'status' }, h('h1', {}, UPDATING_TEXT.title), h('p', {}, UPDATING_TEXT.body));
      const screen = h('main', { class: 'error-screen' }, news, count, adviceRegion, keep);
      clear(root);
      root.dataset.state = 'upgrading';
      root.append(screen);
      restart();
      document.addEventListener('visibilitychange', onVisibility);
      keepAwake();
    },
    progress(done: number) {
      if (!on) return;
      restart(); // first: it counts even if the text can't be written
      count.textContent = `${number.format(done)} done`;
    },
    /** The upgrade is over, or another screen takes its place. Safe to call at any time. */
    end() {
      if (!on) return;
      on = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      locks.forEach(release);
      locks = [];
    },
  };
}
