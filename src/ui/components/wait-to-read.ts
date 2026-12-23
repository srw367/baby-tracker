// A control that comes up, moves or changes under a finger takes no press until it could have been read (#137, #141):
// the later taps of a quick burst must not reach it. It says aria-disabled until then.

/** For a control that stops a timer: on screen, unchanged, this long with no press anywhere. */
export const READ_WAIT_MS = 800;
/** For a control that only leaves the screen: long enough that a double tap (taps up to 300 ms apart) is over. */
export const BURST_WAIT_MS = 400;
/** How far from a press the next tap of the burst may land: half a tap target. */
const FINGER_PX = 24;

export interface Wait {
  /** Still refusing presses. */
  waiting(): boolean;
  /** Refuses presses from now on, for the whole wait: the control has come up or moved. */
  again(): void;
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

// ---- where things are
/** Something on screen that is told when the page puts it somewhere else. `key` stays when its element is rebuilt. */
export interface Placed {
  key: string;
  el: HTMLElement;
  moved(): void;
}
const placed = new Set<Placed>();

export function watchPlace(p: Placed): () => void {
  placed.add(p);
  return () => void placed.delete(p);
}

/** Every change of the page that can move a watched thing goes through here. */
export function keepingPlaces(change: () => void): void {
  const before = new Map<string, number>();
  for (const p of placed) if (p.el.isConnected) before.set(p.key, p.el.getBoundingClientRect().top);
  change();
  for (const p of placed) {
    const was = before.get(p.key);
    if (was !== undefined && p.el.isConnected && Math.abs(p.el.getBoundingClientRect().top - was) > 1) p.moved();
  }
}

// ---- where the finger is
let press: { x: number; y: number; at: number } | undefined;
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => (press = { x: e.clientX, y: e.clientY, at: performance.now() }), true);
}

/** A burst of taps may still be going on, on one of `els`: asked when a screen has just opened. */
export function underFinger(els: readonly HTMLElement[]): boolean {
  const p = press;
  if (!p || performance.now() - p.at >= BURST_WAIT_MS) return false;
  return els.some((el) => {
    const r = el.getBoundingClientRect();
    return p.x >= r.left - FINGER_PX && p.x <= r.right + FINGER_PX && p.y >= r.top - FINGER_PX && p.y <= r.bottom + FINGER_PX;
  });
}

// ---- the wait
/**
 * Call it before the control's own click listeners are added. The wait begins at once, or with `idle` at the first
 * again(). Every press anywhere (pointer, Enter or Space) starts it again, as does the page coming back into view. A press
 * that began before the wait was over, or a repeated key, does not count when it ends after it. Once over, it stays over
 * until again().
 *
 * `box`, already on the page, is what must be seen to be read. When it does not fit on screen it is scrolled into view, but
 * only once the burst is over (BURST_WAIT_MS with no press), so nothing moves under a finger still tapping; `ms` counts
 * from then.
 */
export function waitToBeRead(el: HTMLElement, ms: number, { box, idle = false }: { box?: HTMLElement; idle?: boolean } = {}): Wait {
  let ready = true;
  let early = false; // the press now on `el` began too soon
  let unseen = false;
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
        keepingPlaces(() => box!.scrollIntoView({ block: 'nearest' }));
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
  const again = () => {
    ready = false;
    unseen = box !== undefined && !fits(box);
    el.setAttribute('aria-disabled', 'true');
    window.addEventListener('pointerdown', restart, true); // added once, however often this is called
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('visibilitychange', restart);
    restart();
  };

  el.addEventListener('pointerdown', () => (early = !ready));
  // A press that turned into a scroll sends no click: the next one, with no press of its own, is judged afresh.
  el.addEventListener('pointercancel', () => (early = false));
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

  if (!idle) again();
  return { waiting: () => !ready, again, dispose };
}
