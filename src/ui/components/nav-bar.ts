import type { Route } from '../context';
import { formatRoute } from '../router';
import { h } from '../dom';

const ITEMS: Array<{ label: string; route: Route }> = [
  { label: 'Home', route: { name: 'home' } },
  { label: 'Timeline', route: { name: 'timeline' } },
  { label: 'Stats', route: { name: 'stats' } },
  { label: 'Settings', route: { name: 'settings' } },
];

/** `again`: Stats was tapped while the address is already its own, so no hashchange comes (S-20, decision 461). */
export function createNavBar(again: (r: Route) => void): { el: HTMLElement; update(current: Route): void } {
  const links = ITEMS.map((i) => ({ i, a: h('a', { href: formatRoute(i.route) }, i.label) }));
  for (const { i, a } of links) {
    if (i.route.name === 'stats') a.addEventListener('click', () => location.hash === a.getAttribute('href') && again(i.route));
  }
  const el = h('nav', { class: 'nav', 'aria-label': 'Main' }, ...links.map((l) => l.a));
  return {
    el,
    update(current) {
      for (const { i, a } of links) {
        if (i.route.name === current.name || (i.route.name === 'settings' && current.name === 'import')) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      }
    },
  };
}
