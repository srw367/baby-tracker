// Pull down to sync (D-13, sync-and-server.md section 3.1). Only src/ui/server/parts.ts mounts it, so the Pages build has
// none of it. createPullGesture is pure; nothing here touches the DOM at import.
import { h, isTextEntry } from '../dom';
import { PULL_TEXT } from '../view/sync-vm';

/** The finger travel downwards that counts: letting go from here on syncs. */
export const PULL_MARK_PX = 72;
const RESULT_MS = 2_000;

export type PullPhase = 'idle' | 'pull' | 'ready' | 'go';
export interface PullTouch {
  identifier: number;
  clientX: number;
  clientY: number;
}

/** One finger that starts with the page at its top and is more down than sideways of where it started. */
export function createPullGesture() {
  let from: PullTouch | null = null;
  let phase: PullPhase = 'idle';
  const over = (): PullPhase => {
    from = null;
    return (phase = 'idle');
  };
  return {
    /** `touches`: every finger now down. */
    start(touches: readonly PullTouch[], atTop: boolean): PullPhase {
      over();
      const t = touches[0];
      // Copied: a browser's Touch is not promised to stay as it was.
      if (touches.length === 1 && t && atTop) from = { identifier: t.identifier, clientX: t.clientX, clientY: t.clientY };
      return phase;
    },
    move(touches: readonly PullTouch[]): PullPhase {
      if (!from) return phase;
      const t = touches[0];
      if (touches.length !== 1 || !t || t.identifier !== from.identifier) return over();
      const down = t.clientY - from.clientY;
      if (down <= 0 || down <= Math.abs(t.clientX - from.clientX)) return (phase = 'idle');
      return (phase = down >= PULL_MARK_PX ? 'ready' : 'pull');
    },
    end(): PullPhase {
      const go = phase === 'ready';
      over();
      return go ? 'go' : 'idle';
    },
    cancel: over,
  };
}

export interface PullOptions {
  /** Whether the screen shown has the line at all. */
  onScreen(): boolean;
  /** Whether a pull counts now. */
  allowed(): boolean;
  /** Syncs, and gives the words of the result; null when there is nothing to say. */
  sync(): Promise<string | null>;
}

/** A page that is zoomed in and moved down is not at its top either. */
const atTop = () => window.scrollY <= 0 && (window.visualViewport?.offsetTop ?? 0) < 1;
const free = () => !document.querySelector('dialog[open]') && !isTextEntry(document.activeElement);

export function mountPullToSync(o: PullOptions): () => void {
  const gesture = createPullGesture();
  // Seen but not announced; only the result goes into the live region, which is there before it gets any text.
  const line = h('div', { class: 'pull-line', 'aria-hidden': 'true' });
  // Fixed (home.css): neither element may add to the page's height, or a page that just fits could be scrolled off its top.
  const said = h('div', { class: 'sr-only pull-said', role: 'status' });
  line.hidden = true;
  document.body.append(line, said);

  let words: string | null = null;
  let pulling = false; // the words are the gesture's
  let busy = false;
  // The last sync's words, while they are due; `unsaid` until they reach the live region.
  let result: { words: string; unsaid: boolean } | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const paint = () => {
    line.hidden = words === null || !o.onScreen();
    if (words !== null) line.textContent = words;
    // A form may be open when the sync ends: said when the line is first seen.
    if (result?.unsaid && words === result.words && !line.hidden) {
      said.textContent = words;
      result.unsaid = false;
    }
  };
  const show = (next: string | null) => {
    words = next;
    said.textContent = '';
    paint();
  };
  const apply = (phase: PullPhase) => {
    if (phase === 'pull' || phase === 'ready') {
      pulling = true;
      if (words !== PULL_TEXT[phase]) show(PULL_TEXT[phase]);
    } else if (pulling) {
      pulling = false;
      show(result?.words ?? null); // a touch that synced nothing leaves the last result
    }
  };
  // While a finger is down, its moves and its end are also heard on the element it is on: a screen may redraw under the
  // finger, and the events of a removed element never reach the document.
  let under: EventTarget | null = null;
  const release = () => {
    for (const [type, fn] of onFinger) under?.removeEventListener(type, fn);
    under = null;
  };
  const cancel = () => {
    release();
    apply(gesture.cancel());
  };

  async function run(): Promise<void> {
    busy = true;
    pulling = false;
    clearTimeout(timer);
    result = null;
    show(PULL_TEXT.syncing);
    const got = await o.sync().catch(() => null);
    busy = false;
    result = got === null ? null : { words: got, unsaid: true };
    show(got);
    if (got === null) return;
    timer = setTimeout(() => {
      result = null;
      if (!pulling) show(null);
    }, RESULT_MS);
  }

  const start = (e: TouchEvent) => {
    release();
    if (busy || !o.allowed() || !free()) return cancel();
    apply(gesture.start([...e.touches], atTop()));
    if (e.touches.length !== 1) return;
    under = e.target;
    for (const [type, fn] of onFinger) under?.addEventListener(type, fn, { passive: true });
  };
  const move = (e: TouchEvent) => apply(gesture.move([...e.touches]));
  const end = () => {
    release();
    if (gesture.end() === 'go' && o.allowed() && free()) void run();
    else apply('idle');
  };
  // One event reaches the element and then the document: it counts once.
  let counted: Event | null = null;
  const once = (fn: (e: TouchEvent) => void) => (e: Event) => {
    if (e === counted) return;
    counted = e;
    fn(e as TouchEvent);
  };
  const onFinger: [string, EventListener][] = [
    ['touchmove', once(move)],
    ['touchend', once(end)],
    ['touchcancel', once(cancel)],
  ];
  const moved = () => {
    cancel();
    paint();
  };
  const left = () => {
    if (document.visibilityState === 'hidden') cancel();
  };

  const listeners: [EventTarget, string, EventListener][] = [
    [document, 'touchstart', start as EventListener],
    ...onFinger.map(([type, fn]): [EventTarget, string, EventListener] => [document, type, fn]),
    [document, 'visibilitychange', left],
    [window, 'hashchange', moved],
    [window, 'bt:screen-replaced', moved], // a form was left (app.ts): no hashchange
  ];
  for (const [target, type, fn] of listeners) target.addEventListener(type, fn, { passive: true });

  return () => {
    release();
    for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
    clearTimeout(timer);
    line.remove();
    said.remove();
  };
}
