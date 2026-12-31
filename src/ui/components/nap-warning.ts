// The box that says a night looks like a nap (F-23; design whole-nights-and-nap-warning.md 4). A note, not an error.
// The sentence is in a status region that is always there, empty, so that it is read out when it comes; it is written only
// when the box appears, so it is read once. The button stands next to the region, not in it. Nothing here takes focus or
// changes anything by itself.
import { isNapLike } from '../../domain/nap-like';
import type { IanaZone, UtcMs } from '../../domain/types';
import type { SleepType } from '../view/sleep-vm';
import { h } from '../dom';

export const NAP_WARNING_TEXT = 'This looks like a nap: the start is between noon and 4 PM.';

export interface NapWarning {
  el: HTMLElement;
  /** Shows or removes the box. `start` null: no start is set. `zone` is the entry's own. */
  update(type: SleepType | null, start: UtcMs | null, zone: IanaZone): void;
  shown(): boolean;
  setDisabled(disabled: boolean): void;
}

/** `toNap` does what the Nap chip does and places the focus. */
export function createNapWarning(toNap: () => void): NapWarning {
  const said = h('div', { role: 'status' });
  const el = h('div', { class: 'nap-warn' }, said);
  const button = h('button', { type: 'button', class: 'btn' }, 'Change to nap');
  button.addEventListener('click', toNap);
  let on = false;
  return {
    el,
    update(type, start, zone) {
      const next = type !== null && start !== null && isNapLike(type, start, zone);
      if (next === on) return;
      on = next;
      el.classList.toggle('nap-warn-on', on);
      if (on) {
        said.replaceChildren(h('div', { class: 'nap-warn-text' }, h('span', { 'aria-hidden': 'true' }, 'ⓘ'), h('p', {}, NAP_WARNING_TEXT)));
        el.append(button);
      } else {
        said.replaceChildren();
        button.remove();
      }
    },
    shown: () => on,
    setDisabled(disabled) {
      button.disabled = disabled;
    },
  };
}
