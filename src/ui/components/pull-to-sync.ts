// Pull down to sync (D-13, sync-and-server.md section 3.1). Only src/ui/server/parts.ts mounts it, so the Pages build has
// none of it. createPullGesture is pure; nothing here touches the DOM at import.
import { h } from '../dom';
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

const TEXT_FIELD =
  'textarea, [contenteditable]:not([contenteditable="false"]), input:is(:not([type]), [type="text"], [type="number"], [type="search"], [type="tel"], [type="url"], [type="email"], [type="password"])';

/** A page that is zoomed in and moved down is not at its top either. */
const atTop = () => window.scrollY <= 0 && (window.visualViewport?.offsetTop ?? 0) < 1;
const free = () => !document.querySelector('dialog[open]') && !document.activeElement?.matches(TEXT_FIELD);

export function mountPullToSync(o: PullOptions): () => void {
  const gesture = createPullGesture();
  // Seen but not announced; only the result goes into the live region, which is there before it gets any text.
  const line = h('div', { class: 'pull-line', 'aria-hidden': 'true' });
  const said = h('div', { class: 'sr-only', role: 'status' });
  line.hidden = true;
  document.body.append(line, said);

  let words: string | null = null;
  let pulling = false; // the words are the gesture's
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const paint = () => {
    line.hidden = words === null || !o.onScreen();
    if (words !== null) line.textContent = words;
  };
  const show = (next: string | null, result = false) => {
    clearTimeout(timer);
    words = next;
    paint();
    said.textContent = result && !line.hidden ? next : '';
  };
  const apply = (phase: PullPhase) => {
    if (phase === 'pull' || phase === 'ready') {
      pulling = true;
      if (words !== PULL_TEXT[phase]) show(PULL_TEXT[phase]);
    } else if (pulling) {
      pulling = false;
      show(null);
    }
  };
  const cancel = () => apply(gesture.cancel());

  async function run(): Promise<void> {
    busy = true;
    pulling = false;
    show(PULL_TEXT.syncing);
    const result = await o.sync().catch(() => null);
    busy = false;
    show(result, true);
    if (result !== null) timer = setTimeout(() => show(null), RESULT_MS);
  }

  // A screen may redraw under the finger. The events then stay on the removed element and never reach the document.
  const lost = (e: Event) => {
    if (!(e.target as Node).isConnected) cancel();
  };
  const start = (e: TouchEvent) => {
    if (busy || !o.allowed() || !free()) return cancel();
    apply(gesture.start([...e.touches], atTop()));
    for (const type of ['touchend', 'touchcancel']) e.target?.addEventListener(type, lost, { passive: true, once: true });
  };
  const move = (e: TouchEvent) => apply(gesture.move([...e.touches]));
  const end = () => {
    if (gesture.end() === 'go' && o.allowed() && free()) void run();
    else apply('idle');
  };
  const moved = () => {
    cancel();
    paint();
  };

  const listeners = [
    [document, 'touchstart', start],
    [document, 'touchmove', move],
    [document, 'touchend', end],
    [document, 'touchcancel', cancel],
    [window, 'hashchange', moved],
  ] as [EventTarget, string, EventListener][];
  for (const [target, type, fn] of listeners) target.addEventListener(type, fn, { passive: true });

  return () => {
    for (const [target, type, fn] of listeners) target.removeEventListener(type, fn);
    clearTimeout(timer);
    line.remove();
    said.remove();
  };
}
