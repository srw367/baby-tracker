// "At: X — default for new entries until cleared [Clear]" (design 3.6). The place name is its own bdi.
import type { LocationRef } from '../../domain/types';
import { buildTempBannerVm } from '../view/places-vm';
import { clear, h } from '../dom';
import { keepingPlaces } from './wait-to-read';

/** The status line, used by the shell banner and by the Settings section. */
export function renderTempStatus(temp: LocationRef, onClear: () => void, extraClass = ''): HTMLElement {
  const vm = buildTempBannerVm(temp);
  const btn = h('button', { type: 'button', class: 'btn' }, 'Clear');
  btn.addEventListener('click', onClear);
  return h('div', { class: `banner ${extraClass}`.trim() }, h('span', {}, vm.before, h('bdi', {}, vm.name), vm.after), btn);
}

/** Shell banner slot. When hidden it holds no content at all. */
export function createTempLocationBanner(onClear: (temp: LocationRef) => void): {
  el: HTMLElement;
  update(temp: LocationRef | null, visible: boolean): void;
} {
  const el = h('div', { class: 'temp-banner' });
  el.hidden = true;
  return {
    el,
    update(temp, visible) {
      keepingPlaces(() => {
        clear(el);
        el.hidden = !(visible && temp);
        if (visible && temp) el.append(renderTempStatus(temp, () => onClear(temp)));
      });
    },
  };
}
