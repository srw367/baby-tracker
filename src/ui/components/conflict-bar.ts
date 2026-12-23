// The "already running" bar of the Feed and Sleep screens: Open it / Stop it and start new (design 6.5, #137). It comes up
// under the finger that tapped Nap, Left or the bar's own button, so neither button takes the rest of that burst of taps,
// and the one that stops a timer takes no press until the bar has been read. A bar that does not fit on screen (small
// phone, large text) is scrolled into view after the burst, and read from then.
import { h } from '../dom';
import { BURST_WAIT_MS, READ_WAIT_MS, waitToBeRead } from './wait-to-read';
import type { Wait } from './wait-to-read';

export interface ConflictBar {
  el: HTMLElement;
  /** Draws the bar anew; both buttons wait again. */
  show(text: string, onOpen: () => void, onReplace: (replace: HTMLButtonElement) => void): void;
  /** Also on leaving the screen: ends the waits. */
  hide(): void;
}

export function createConflictBar(): ConflictBar {
  const el = h('div', { class: 'confirm-bar conflict-bar' });
  el.hidden = true;
  let waits: Wait[] = [];
  const hide = () => {
    el.hidden = true;
    for (const w of waits) w.dispose();
    waits = [];
  };
  return {
    el,
    hide,
    show(text, onOpen, onReplace) {
      hide();
      const open = h('button', { type: 'button', class: 'btn', 'data-nav': '' }, 'Open it');
      const replace = h('button', { type: 'button', class: 'btn btn-wait' }, 'Stop it and start new');
      el.replaceChildren(h('p', {}, text), h('div', { class: 'row-actions' }, open, replace));
      el.hidden = false; // drawn before the waits, which look at where it is
      waits = [waitToBeRead(open, BURST_WAIT_MS, { box: el }), waitToBeRead(replace, READ_WAIT_MS, { box: el })];
      open.addEventListener('click', onOpen);
      replace.addEventListener('click', () => onReplace(replace));
    },
  };
}
