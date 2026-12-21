// Shell layout, router wiring and screen mounting (design 10).
import type { LocationRef } from '../domain/types';
import type { AppContext, Route, Screen } from './context';
import { createNavBar } from './components/nav-bar';
import { createRatingAsk } from './components/rating-ask';
import { createTempLocationBanner } from './components/temp-location-banner';
import { createToast } from './components/toast';
import { createUpdateBanner } from './components/update-banner';
import { clear, h } from './dom';
import { catchUp } from './screens/catch-up';
import { formatRoute, parseRoute } from './router';
import { home } from './screens/home';
import { importScreen } from './screens/import';
import { log } from './screens/log';
import { settings } from './screens/settings';
import { timeline } from './screens/timeline';
import { clearTempDefault } from './temp-default';

const SCREENS: Record<Route['name'], Screen> = { home, timeline, log, settings, import: importScreen, 'catch-up': catchUp };

export function createApp(root: HTMLElement, ctx: Omit<AppContext, 'nav' | 'toast' | 'askRating'>): { ready: Promise<void>; destroy(): void } {
  const banner = createUpdateBanner(() => void ctx.update.apply());
  const toast = createToast();
  const rateAsk = createRatingAsk({ entries: ctx.entries, toast });
  const nav = createNavBar();
  const main = h('main', { class: 'screen' });

  let current: Route = parseRoute(location.hash);
  let previous: Route | null = null; // the route shown before `current` (#11: edit screens return to the timeline)
  let temp: LocationRef | null = null;
  let unmount: (() => void) | undefined;
  let shownHash = location.hash;
  let restoring = false;
  let finishing = false;
  // Our own model of the history stack (#99): history.state carries the entry's index; stack maps index -> hash.
  const stack = new Map<number, string>();
  let index = typeof (history.state as { bt?: unknown } | null)?.bt === 'number' ? (history.state as { bt: number }).bt : 0;
  history.replaceState({ bt: index }, '');
  stack.set(index, location.hash || '#/');

  const full: AppContext = {
    ...ctx,
    toast,
    askRating: (id, join) => rateAsk.ask(id, join),
    nav: {
      go: (r) => {
        location.hash = formatRoute(r);
      },
      finish: (r) => {
        const target = formatRoute(r);
        finishing = true; // the dirty-form guard must not fire on a finished form
        // Walk back over unfinished forms (feed form > Bottle...) to the return route: as if the forms were never pushed.
        for (let k = 1; stack.has(index - k); k++) {
          const h = stack.get(index - k)!;
          if (h === target) {
            history.go(-k);
            return;
          }
          if (!h.startsWith('#/log') && h !== '#/catch-up') break;
        }
        history.replaceState({ bt: index }, '', target); // no hashchange from replaceState: run it by hand
        stack.set(index, target);
        onHashChange(true);
      },
      back: () => history.back(),
      current: () => current,
      previous: () => previous,
    },
  };

  const tempBanner = createTempLocationBanner((prev) => void clearTempDefault(full, prev));
  clear(root);
  root.append(h('header', { class: 'app-header' }, h('h1', {}, 'Baby Tracker')), banner.el, tempBanner.el, rateAsk.el, main, nav.el, toast.el);

  const syncBanner = () => banner.show(ctx.update.state() === 'ready' && current.name !== 'log' && current.name !== 'catch-up');
  const offUpdate = ctx.update.onChange(syncBanner);

  // The temporary default shows on Home only: Settings has its own status line, log routes stay clear (F-19).
  const syncTemp = () => tempBanner.update(temp, current.name === 'home');
  const offTemp = ctx.live.watch(
    () => ctx.settings.getTempLocation(),
    (v) => {
      temp = v;
      syncTemp();
    },
    () => {},
  );

  const mount = () => {
    unmount?.();
    clear(main);
    const shown = current;
    current = parseRoute(location.hash);
    if (unmount !== undefined) previous = shown; // the first mount has no earlier screen
    if (current.name !== 'home') rateAsk.dismiss();
    nav.update(current);
    syncNavHidden();
    window.scrollTo(0, 0);
    syncBanner();
    syncTemp();
    unmount = SCREENS[current.name](main, full, current);
  };

  let resolveReady!: () => void;
  const ready = new Promise<void>((r) => (resolveReady = r));
  main.addEventListener('bt:screen-ready', () => resolveReady(), { once: true });
  // Leaving a dirty form by the browser's back gesture: put the old hash back and ask first (design 4.7).
  const onHashChange = (replaced = false) => {
    if (!replaced) {
      const bt = (history.state as { bt?: unknown } | null)?.bt;
      if (typeof bt === 'number') index = bt; // Back or Forward
      else {
        index += 1; // a push
        for (const k of [...stack.keys()]) if (k >= index) stack.delete(k);
        history.replaceState({ bt: index }, '');
      }
      stack.set(index, location.hash || '#/');
    }
    const done = finishing;
    finishing = false;
    if (restoring) {
      restoring = false;
      return;
    }
    const target = location.hash;
    if (!done && (current.name === 'log' || current.name === 'catch-up') && target !== shownHash) {
      const proceed = () => {
        location.hash = target || '#/';
      };
      if (!ctx.forms.guardLeave(proceed)) {
        restoring = true;
        location.hash = shownHash;
        return;
      }
    }
    shownHash = target;
    mount();
  };
  const hashListener = () => onHashChange();
  window.addEventListener('hashchange', hashListener);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  // iOS keyboard: hide the fixed nav while a text field has focus; it returns 150 ms after focus leaves (design 2.2).
  const isTextEntry = (t: EventTarget | null): boolean => {
    if (!(t instanceof HTMLElement)) return false;
    if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return true;
    return t instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit', 'range'].includes(t.type);
  };
  let navTimer: ReturnType<typeof setTimeout> | undefined;
  const onFocusIn = (e: FocusEvent) => {
    if (!isTextEntry(e.target)) return;
    clearTimeout(navTimer);
    nav.el.hidden = true;
  };
  // WebKit fires no focusout when the focused element is removed (a screen change, Enter in "+ New"): re-check
  // whenever the page content changes, and on every route change.
  const syncNavHidden = () => {
    clearTimeout(navTimer);
    nav.el.hidden = isTextEntry(document.activeElement);
  };
  const observer = new MutationObserver(() => {
    if (!nav.el.hidden || isTextEntry(document.activeElement)) return;
    // Delayed like focusout, so a field that re-renders on blur does not slide the nav under a tap in progress.
    clearTimeout(navTimer);
    navTimer = setTimeout(syncNavHidden, 150);
  });
  observer.observe(main, { childList: true, subtree: true });
  const onFocusOut = (e: FocusEvent) => {
    if (!isTextEntry(e.target)) return;
    clearTimeout(navTimer);
    navTimer = setTimeout(() => (nav.el.hidden = false), 150);
  };
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('focusout', onFocusOut);
  mount();

  return {
    ready,
    destroy() {
      window.removeEventListener('hashchange', hashListener);
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
      clearTimeout(navTimer);
      observer.disconnect();
      offUpdate();
      offTemp();
      unmount?.();
    },
  };
}
