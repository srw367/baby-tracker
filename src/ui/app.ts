// Shell layout, router wiring and screen mounting (design 10).
import type { AppContext, Route, Screen } from './context';
import { createNavBar } from './components/nav-bar';
import { createUpdateBanner } from './components/update-banner';
import { clear, h } from './dom';
import { formatRoute, parseRoute } from './router';
import { home } from './screens/home';
import { placeholder } from './screens/placeholder';

const SCREENS: Record<Route['name'], Screen> = { home, timeline: placeholder, log: placeholder, settings: placeholder };

export function createApp(root: HTMLElement, ctx: Omit<AppContext, 'nav'>): { ready: Promise<void>; destroy(): void } {
  const banner = createUpdateBanner(() => void ctx.update.apply());
  const nav = createNavBar();
  const main = h('main', { class: 'screen' });
  clear(root);
  root.append(h('header', { class: 'app-header' }, h('h1', {}, 'Baby Tracker')), banner.el, main, nav.el);

  let current: Route = parseRoute(location.hash);
  let unmount: (() => void) | undefined;

  const full: AppContext = {
    ...ctx,
    nav: {
      go: (r) => {
        location.hash = formatRoute(r);
      },
      back: () => history.back(),
      current: () => current,
    },
  };

  const syncBanner = () => banner.show(ctx.update.state() === 'ready' && current.name !== 'log');
  const offUpdate = ctx.update.onChange(syncBanner);

  const mount = () => {
    unmount?.();
    clear(main);
    current = parseRoute(location.hash);
    nav.update(current);
    syncBanner();
    unmount = SCREENS[current.name](main, full, current);
  };

  let resolveReady!: () => void;
  const ready = new Promise<void>((r) => (resolveReady = r));
  main.addEventListener('bt:screen-ready', () => resolveReady(), { once: true });
  window.addEventListener('hashchange', mount);
  mount();

  return {
    ready,
    destroy() {
      window.removeEventListener('hashchange', mount);
      offUpdate();
      unmount?.();
    },
  };
}
