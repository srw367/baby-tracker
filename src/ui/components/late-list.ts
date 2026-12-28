// A list that is read after the screen is painted must not move a control under a finger (#186, #189).
import type { AppContext } from '../context';

/** The longest controls stay hidden while a list is read. */
export const SHOW_LIMIT_MS = 1000;

/**
 * Watches a list that pushes what is below it down. Until the list arrives, its read fails or SHOW_LIMIT_MS passes, `field`
 * has the class `list-pending`: the style sheet then hides its chips and everything below it (still laid out, but not
 * seen, tapped, focused or read out). A first list that comes after the limit goes to `onLate`, which must not repaint;
 * every other value (a later change of the data) goes to `onList`.
 */
export function watchLateList<T>(
  live: AppContext['live'],
  field: HTMLElement,
  query: () => Promise<T>,
  onList: (v: T) => void,
  onLate: (v: T) => void = () => {},
): () => void {
  let firstRead = true;
  let limitPassed = false;
  const settle = () => field.classList.remove('list-pending');
  field.classList.add('list-pending');
  const limit = setTimeout(() => {
    limitPassed = true;
    settle();
  }, SHOW_LIMIT_MS);
  const stop = live.watch(
    async () => {
      try {
        return await query();
      } catch (e) {
        // Here, not in the error callback: liveQuery never calls that for AbortError or DatabaseClosedError.
        firstRead = false;
        settle();
        throw e;
      }
    },
    (v) => {
      const late = firstRead && limitPassed;
      firstRead = false;
      if (late) return onLate(v);
      onList(v);
      settle();
    },
    () => {},
  );
  return () => {
    clearTimeout(limit);
    stop();
  };
}
