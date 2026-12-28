// The later taps of a quick burst must not reach what the parent has not seen (#137, #141, #143). Two rules:
// every control ignores them when it came up, moved or changed its words since the burst began; and a control that stops
// a timer, when it comes up or moves, also takes no press until it could have been read. Only the second shows it
// (aria-disabled).

/** For a control that stops a timer: this long since it came up or moved. */
export const READ_WAIT_MS = 800;
/** A burst is over after this long with no press: longer than a double tap (taps up to 300 ms apart). */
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

// ---- where the finger is, and what it has seen there (#143)
let press: { x: number; y: number; at: number } | undefined;

// Controls that save, change, delete or stop. A link, or a button marked data-nav, only opens a screen.
const CONTROLS = 'button, label, input[type="checkbox"], input[type="radio"]';
/** A control rebuilt with the same meaning says so (data-same); any other is only itself. */
const identity = (el: HTMLElement): unknown => el.dataset.same ?? el;
const words = (el: Element): string => `${el.getAttribute('aria-label') ?? ''}\n${el.textContent}`;
let seen = new Map<unknown, { words: string; at: DOMRect }>(); // the controls as they were when the burst began
let toast: DOMRect | undefined; // what the toast covered then
let repeat = false; // the press now down is another tap of the same burst, and its click is still to come

function look(): void {
  seen = new Map();
  for (const el of document.querySelectorAll<HTMLElement>(CONTROLS)) {
    const at = el.getBoundingClientRect();
    // Laid out but hidden (a late list, #189) was not seen. Asked after the box, so the styles are already worked out.
    if (getComputedStyle(el).visibility !== 'hidden') seen.set(identity(el), { words: words(el), at });
  }
  toast = document.querySelector('.toast:not([hidden])')?.getBoundingClientRect();
}

/** Was not at this spot, saying this, when the burst began. */
function isNew(el: HTMLElement, x: number, y: number): boolean {
  const was = seen.get(identity(el));
  if (!was || was.words !== words(el)) return true;
  const r = el.getBoundingClientRect();
  if ([r.x - was.at.x, r.y - was.at.y, r.width - was.at.width, r.height - was.at.height].some((d) => Math.abs(d) > 1)) return true;
  // The toast lay over this spot and has gone or shrunk.
  return toast !== undefined && x >= toast.left && x <= toast.right && y >= toast.top && y <= toast.bottom && !el.closest('.toast');
}

if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    (e) => {
      const at = performance.now();
      // Another tap of the same burst: soon after the last, and on the same spot. A tap elsewhere is aimed.
      repeat = press !== undefined && at - press.at < BURST_WAIT_MS && Math.abs(e.clientX - press.x) <= FINGER_PX && Math.abs(e.clientY - press.y) <= FINGER_PX;
      press = { x: e.clientX, y: e.clientY, at };
      if (!repeat) look();
    },
    true,
  );
  // Registered before any screen's own listeners. Judged by the click's target, not the press's: WebKit can give a touch
  // tap's click to a button next to what the finger landed on. A click with no press of its own (keyboard, assistive
  // technology: detail 0) is never ignored.
  window.addEventListener(
    'click',
    (e) => {
      const burst = repeat;
      repeat = false;
      if (!burst || e.detail === 0 || !press) return;
      const el = e.target instanceof Element ? e.target.closest<HTMLElement>(CONTROLS) : null;
      if (!el || el.closest('[data-nav]') || !isNew(el, press.x, press.y)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    true,
  );
  // The press turned into a scroll (what moves next is the parent's own doing), or the parent typed: not a double tap.
  const over = () => {
    repeat = false;
    press = undefined;
  };
  window.addEventListener('pointercancel', over, true);
  window.addEventListener(
    'input',
    (e) => {
      const type = (e.target as HTMLInputElement).type;
      if (type !== 'checkbox' && type !== 'radio') over(); // those are taps, not typing
    },
    true,
  );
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
 * again(). It is over `ms` after the control came up (again(), or the page coming back into view) and BURST_WAIT_MS after
 * the last press anywhere (pointer, Enter or Space): steady taps get through, a quick burst does not. A press that began
 * before the wait was over, or a repeated key, does not count when it ends after it. Once over, it stays over until
 * again().
 *
 * `box`, already on the page, is what must be seen to be read. When it does not fit on screen it is scrolled into view, but
 * only once the burst is over, so nothing moves under a finger still tapping; `ms` counts from then.
 */
export function waitToBeRead(el: HTMLElement, ms: number, { box, idle = false }: { box?: HTMLElement; idle?: boolean } = {}): Wait {
  let ready = true;
  let early = false; // the press now on `el` began too soon
  let unseen = false;
  let since = 0; // when it came up, moved or came back into view
  let pressed = 0; // the last press or key anywhere
  let timer: ReturnType<typeof setTimeout> | undefined;

  const dispose = () => {
    clearTimeout(timer);
    window.removeEventListener('pointerdown', onPress, true);
    window.removeEventListener('keydown', onKey, true);
    document.removeEventListener('visibilitychange', onShown);
  };
  const arm = () => {
    clearTimeout(timer);
    const due = Math.max(pressed + BURST_WAIT_MS, since + (unseen ? BURST_WAIT_MS : ms));
    timer = setTimeout(() => {
      if (document.visibilityState !== 'visible') return; // not on screen: coming back starts the wait again
      if (unseen) {
        unseen = false; // once: a box taller than the screen never fits
        keepingPlaces(() => box!.scrollIntoView({ block: 'nearest' }));
        onShown();
        return;
      }
      ready = true;
      el.removeAttribute('aria-disabled');
      dispose();
    }, Math.round(due - performance.now()));
  };
  const onPress = () => {
    pressed = performance.now();
    arm();
  };
  const onKey = (e: KeyboardEvent) => {
    if (isPressKey(e)) onPress();
  };
  const onShown = () => {
    since = performance.now();
    arm();
  };
  const again = () => {
    ready = false;
    unseen = box !== undefined && !fits(box);
    el.setAttribute('aria-disabled', 'true');
    window.addEventListener('pointerdown', onPress, true); // added once, however often this is called
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('visibilitychange', onShown);
    pressed = press?.at ?? -Infinity;
    onShown();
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
