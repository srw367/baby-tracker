// Stand-in for routes whose screen lands in a later issue (#6-#12).
import { h } from '../dom';
import type { Screen } from '../context';

export const placeholder: Screen = (root, _ctx, route) => {
  const name = route.name === 'log' ? `${route.kind} log` : route.name;
  root.append(h('section', { class: 'card' }, h('h2', {}, 'Coming soon'), h('p', { class: 'muted' }, `The ${name} screen is not built yet.`)));
  root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  return () => {};
};
