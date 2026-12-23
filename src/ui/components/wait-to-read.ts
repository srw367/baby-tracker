// A control that comes up, or changes, on a screen already in use takes no press until it could have been read (#137):
// the later taps of a quick burst must not reach it. It says aria-disabled until then.

/** For a control that stops a timer: on screen, unchanged, this long with no press anywhere. */
export const READ_WAIT_MS = 800;
/** For a control that only leaves the screen: long enough that a double tap (taps up to 300 ms apart) is over. */
export const BURST_WAIT_MS = 400;

export interface Wait {
  /** Still refusing presses. */
  waiting(): boolean;
  /** The control has left the screen: the timer and the page-wide listeners go. */
  dispose(): void;
}

const isPressKey = (e: KeyboardEvent): boolean => e.key === 'Enter' || e.key === ' ';

/** On screen inside its own scroll margins, which keep it clear of the fixed nav. */
const fits = (box: HTMLElement): boolean => {
  const r = box.getBoundingClientRect();
  const margin = getComputedStyle(box);
  return r.top >= parseFloat(margin.scrollMarginTop) && r.bottom <= window.innerHeight - parseFloat(margin.scrollMarginBottom);
};

/**
 * `box`, already on the page, is what must be seen to be read. When it does not fit on screen it is scrolled into view, but
 * only once the burst is over (BURST_WAIT_MS with no press), so nothing moves under a finger still tapping; `ms` counts
 * from then. Call it before the control's own click listeners are added. Every press anywhere (pointer, Enter or Space) starts the
 * wait again, as does the page coming back into view. A press that began before the wait was over, or a repeated key, does
 * not count when it ends after it. Once over, it stays over.
 */
export function waitToBeRead(el: HTMLElement, ms: number, box?: HTMLElement): Wait {
  let ready = false;
  let unseen = box !== undefined && !fits(box);
  let early = false; // the press now on `el` began too soon
  let timer: ReturnType<typeof setTimeout> | undefined;

  const dispose = () => {
    clearTimeout(timer);
    window.removeEventListener('pointerdown', restart, true);
    window.removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', restart);
  };
  const restart = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (document.visibilityState !== 'visible') return; // not on screen: coming back starts the wait again
      if (unseen) {
        unseen = false; // once: a box taller than the screen never fits
        box!.scrollIntoView({ block: 'nearest' });
        restart();
        return;
      }
      ready = true;
      el.removeAttribute('aria-disabled');
      dispose();
    }, unseen ? BURST_WAIT_MS : ms);
  };
  const onKey = (e: KeyboardEvent) => {
    if (isPressKey(e)) restart();
  };

  el.addEventListener('pointerdown', () => (early = !ready));
  el.addEventListener('keydown', (e) => {
    if (isPressKey(e)) early = !ready || e.repeat;
  });
  el.addEventListener(
    'click',
    (e) => {
      const refused = !ready || early;
      early = false;
      if (!refused) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );

  el.setAttribute('aria-disabled', 'true');
  window.addEventListener('pointerdown', restart, true);
  window.addEventListener('keydown', onKey, true);
  document.addEventListener('visibilitychange', restart);
  restart();
  return { waiting: () => !ready, dispose };
}
