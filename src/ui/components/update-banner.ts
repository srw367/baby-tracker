import { h } from '../dom';
import { keepingPlaces } from './wait-to-read';

export function createUpdateBanner(onReload: () => void): { el: HTMLElement; show(visible: boolean): void } {
  const btn = h('button', { type: 'button', class: 'btn' }, 'Reload');
  btn.addEventListener('click', onReload);
  const el = h('div', { class: 'banner', role: 'status' }, h('span', {}, 'New version ready'), btn);
  el.hidden = true;
  return {
    el,
    show(visible) {
      keepingPlaces(() => (el.hidden = !visible));
    },
  };
}
