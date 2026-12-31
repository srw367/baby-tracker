// Shell layout, router wiring and screen mounting (design 10).
import type { PendingWrites } from '../db/pending-writes';
import type { LocationRef } from '../domain/types';
import type { AppContext, Route, Screen } from './context';
import { createNavBar } from './components/nav-bar';
import { createRatingAsk } from './components/rating-ask';
import { createSaveWait } from './components/save-wait';
import { createStoppedNotice } from './components/stopped-notice';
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
import { stats } from './screens/stats';
import { timeline } from './screens/timeline';
import { twice } from './screens/twice';
import { clearTempDefault } from './temp-default';

const SCREENS: Record<Route['name'], Screen> = { home, timeline, stats, log, settings, import: importScreen, 'catch-up': catchUp, twice };

/** `reload` is for the parent's own tap; `showStopped` says that nothing can be saved until then (design 7.4.3). */
export function createApp(
  root: HTMLElement,
  ctx: Omit<AppContext, 'nav' | 'toast' | 'askRating' | 'slowFailures'>,
  writes: PendingWrites,
  reload: () => void,
): { ready: Promise<void>; showStopped(): void; destroy(): void } {
  const apply = () => void ctx.update.apply();
  const banner = createUpdateBanner(() => {
    if (ctx.forms.guardLeave(apply)) apply(); // typed input is asked about first (#153)
  });
  const toast = createToast();
  const saveWait = createSaveWait(writes, toast);
  const stopped = createStoppedNotice(() => {
    if (ctx.forms.guardLeave(reload)) reload(); // typed input is asked about first
  });
  const rateAsk = createRatingAsk({ entries: ctx.entries, toast });
  const nav = createNavBar();
  const main = h('main', { class: 'screen' });

  let current: Route = parseRoute(location.hash);
  let previous: Route | null = null; // the route shown before `current` (#11: edit screens return to the timeline)
  let temp: LocationRef | null = null;
  let unmount: (() => void) | undefined;
  let shownHash = location.hash;
  let restoring = false;
  let ownGo = false; // the next hashchange is the app's own nav.go (#75)

  const full: AppContext = {
    ...ctx,
    toast,
    slowFailures: saveWait.failures,
    askRating: (id, join) => rateAsk.ask(id, join),
    nav: {
      go: (r) => {
        const hash = formatRoute(r);
        if (hash !== location.hash) ownGo = true; // only then does a hashchange come to clear it
        location.hash = hash;
      },
      finish: (r) => replaceWith(formatRoute(r)),
      back: () => history.back(),
      current: () => current,
      previous: () => previous,
    },
  };

  const tempBanner = createTempLocationBanner((prev) => void clearTempDefault(full, prev));
  clear(root);
  root.append(banner.el, tempBanner.el, rateAsk.el, main, nav.el, toast.el, stopped.el, saveWait.el);

  const syncBanner = () => banner.show(!stopped.shown() && ctx.update.state() === 'ready' && current.name !== 'log' && current.name !== 'catch-up');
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
    // Nothing can be read any more, so a screen would stay blank or say it couldn't be loaded (design 7.4.8).
    if (ctx.stopped()) {
      main.append(h('p', {}, 'Reload to see your entries.'));
      unmount = () => {};
      return;
    }
    // A save that lands after its screen was left must not move the parent (#75).
    let left = false;
    const finish = (r: Route) => {
      if (!left) full.nav.finish(r);
    };
    const off = SCREENS[current.name](main, { ...full, nav: { ...full.nav, finish } }, current);
    unmount = () => {
      left = true;
      off();
    };
  };

  let resolveReady!: () => void;
  const ready = new Promise<void>((r) => (resolveReady = r));
  main.addEventListener('bt:screen-ready', () => resolveReady(), { once: true });
  // Leaving a dirty form by the browser's back gesture: put the old hash back and ask first (design 4.7).
  const onHashChange = () => {
    const own = ownGo;
    ownGo = false;
    if (restoring) {
      restoring = false;
      return;
    }
    const target = location.hash;
    // While a save is waiting, system Back and hash changes are undone, with no Discard question (#75).
    if (!own && saveWait.isOpen() && target !== shownHash) {
      restoring = true;
      location.hash = shownHash;
      return;
    }
    if ((current.name === 'log' || current.name === 'catch-up' || current.name === 'settings') && target !== shownHash) {
      // Discard replaces the form's entry too, so Back never reopens it (#99).
      const proceed = () => replaceWith(target || '#/');
      if (!ctx.forms.guardLeave(proceed)) {
        restoring = true;
        location.hash = shownHash;
        return;
      }
    }
    shownHash = target;
    mount();
  };
  // A finished form leaves by replacing its history entry (#99, ADR 0046): synchronous, no guard, no history.go.
  // replaceState fires no hashchange, so run the screen change by hand.
  function replaceWith(hash: string): void {
    history.replaceState(history.state, '', hash);
    shownHash = location.hash;
    mount();
  }
  window.addEventListener('hashchange', onHashChange);
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';

  // iOS keyboard: hide the fixed nav while a text field has focus; it returns 150 ms after focus leaves (design 2.2),
  // but not during a press: a nav that appears under the finger takes the release and the click is lost (#113).
  const isTextEntry = (t: EventTarget | null): boolean => {
    if (!(t instanceof HTMLElement)) return false;
    if (t instanceof HTMLTextAreaElement) return true; // a select opens no keyboard and keeps the focus (#133)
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
  const pointers = new Set<number>(); // pointers now down
  let clickWait: ReturnType<typeof setTimeout> | undefined; // set from a release until its click
  let navHeld = false; // the delay ran out during a press
  const showNav = () => {
    navHeld = pointers.size > 0 || clickWait !== undefined;
    if (!navHeld) nav.el.hidden = isTextEntry(document.activeElement);
  };
  const navSoon = () => {
    clearTimeout(navTimer);
    navHeld = false;
    navTimer = setTimeout(showNav, 150);
  };
  // The press is over. A held nav returns in a new task, after the click's own handlers.
  const settle = () => {
    clearTimeout(clickWait);
    clickWait = undefined;
    if (!navHeld || pointers.size > 0) return;
    clearTimeout(navTimer);
    navTimer = setTimeout(showNav, 0);
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.isPrimary) pointers.clear(); // anything still listed had its release lost
    pointers.add(e.pointerId);
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    clearTimeout(clickWait);
    clickWait = setTimeout(settle, 400); // a drag, long press or second finger sends no click
  };
  const onPointerCancel = (e: PointerEvent) => {
    if (pointers.delete(e.pointerId) && clickWait === undefined) settle();
  };
  // A mouse moving with no button down was released where the page could not see it.
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.buttons === 0) onPointerCancel(e);
  };
  const onVisibility = () => {
    if (document.visibilityState !== 'hidden') return;
    pointers.clear();
    settle();
  };
  const press = [
    ['pointerdown', onPointerDown],
    ['pointerup', onPointerUp],
    ['pointercancel', onPointerCancel],
    ['pointermove', onPointerMove],
    ['click', settle],
  ] as [string, EventListener][];
  for (const [type, fn] of press) window.addEventListener(type, fn, { capture: true, passive: true });
  document.addEventListener('visibilitychange', onVisibility);
  const observer = new MutationObserver(() => {
    if (!nav.el.hidden || isTextEntry(document.activeElement)) return;
    // Delayed like focusout, so a field that re-renders on blur does not slide the nav under a tap in progress.
    navSoon();
  });
  observer.observe(main, { childList: true, subtree: true });
  const onFocusOut = (e: FocusEvent) => {
    if (!isTextEntry(e.target)) return;
    navSoon();
  };
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('focusout', onFocusOut);
  mount();

  return {
    ready,
    showStopped() {
      stopped.show();
      syncBanner();
    },
    destroy() {
      window.removeEventListener('hashchange', onHashChange);
      root.removeEventListener('focusin', onFocusIn);
      root.removeEventListener('focusout', onFocusOut);
      for (const [type, fn] of press) window.removeEventListener(type, fn, { capture: true });
      document.removeEventListener('visibilitychange', onVisibility);
      clearTimeout(navTimer);
      clearTimeout(clickWait);
      observer.disconnect();
      offUpdate();
      offTemp();
      saveWait.destroy();
      stopped.destroy();
      unmount?.();
    },
  };
}
