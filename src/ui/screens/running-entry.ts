// What every running screen of a timer with an edit form shares (sleep, outing): which of the two screens
// `#/log/<kind>/<id>` shows, and following the stored entry while the timer runs.
import type { Entry, Uuid } from '../../domain/types';
import type { AppContext, Screen } from '../context';
import { logEdit } from './log-edit';

type RunScreen<E extends Entry> = (root: HTMLElement, ctx: AppContext, first: E, toEdit: () => void) => () => void;

/** A running entry of this kind gets the running screen, anything else the edit screen. */
export function runningOrEdit<E extends Entry>(pick: (list: Entry[]) => E | undefined, run: RunScreen<E>): Screen {
  return (root, ctx, route) => {
    let disposed = false;
    let inner: () => void = () => {};
    const id = route.name === 'log' ? route.id : undefined;
    const toEdit = () => {
      if (disposed) return; // a late running-screen callback must not mount the edit form over another screen (#35)
      inner();
      root.replaceChildren();
      inner = logEdit(root, ctx, route);
    };
    void (async () => {
      let entry;
      try {
        entry = id ? await ctx.entries.get(id) : undefined;
      } catch {
        entry = undefined; // the edit screen reads it again and shows its own load-error message
      }
      if (disposed) return;
      const running = entry ? pick([entry]) : undefined;
      inner = running ? run(root, ctx, running, toEdit) : logEdit(root, ctx, route);
    })();
    return () => {
      disposed = true;
      inner();
    };
  };
}

/** Live updates, the tick, and saving what is typed when the app goes away. Returns what undoes all three. */
export function watchRunning<E extends Entry>(
  ctx: Pick<AppContext, 'entries' | 'live' | 'ticker'>,
  o: {
    id: Uuid;
    pick(list: Entry[]): E | undefined;
    /** True once the screen is leaving: later updates are not for it. */
    ignore(): boolean;
    /** The entry is gone, deleted or stopped elsewhere. */
    gone(): void;
    changed(entry: E): void;
    tick(now: number): void;
    /** Queues what is typed: iOS can close the app without a blur. */
    flush(): void;
  },
): Array<() => void> {
  const onPageHide = () => void o.flush();
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') o.flush();
  };
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibility);
  return [
    ctx.live.watch(
      () => ctx.entries.get(o.id, { includeDeleted: true }),
      (e) => {
        if (o.ignore()) return;
        const now = e ? o.pick([e]) : undefined;
        if (now) o.changed(now);
        else o.gone();
      },
      () => {},
    ),
    ctx.ticker.onTick((n) => o.tick(n)),
    () => window.removeEventListener('pagehide', onPageHide),
    () => document.removeEventListener('visibilitychange', onVisibility),
  ];
}
