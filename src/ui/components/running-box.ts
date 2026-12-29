// The running timer on top of a chooser (sleep, outing): its card with Stop, and Open.
import type { Entry } from '../../domain/types';
import type { AppContext } from '../context';
import { h } from '../dom';
import { createTimerCard } from './timer-card';
import type { TimerCard } from './timer-card';

export interface RunningBox {
  el: HTMLElement;
  /** Shows the card of `running`, or nothing. */
  paint(running: Entry | undefined, now: number): void;
  /** Call once the screen is first drawn; a card that comes up later waits to be read (#137, #141). */
  opened(): void;
  /** A refusal of one of the card's buttons is on the card. */
  refused(): boolean;
  dispose(): void;
}

export function createRunningBox(ctx: Pick<AppContext, 'entries' | 'nav' | 'toast' | 'zone' | 'askRating' | 'stopped'>, kind: 'sleep' | 'outing'): RunningBox {
  const el = h('div', { class: 'running-box' });
  let card: TimerCard | undefined;
  let painted = false; // a card drawn after the first paint comes up on a screen in use
  let shownId: string | undefined;
  const drop = () => {
    card?.dispose();
    card = undefined;
  };
  return {
    el,
    paint(running, now) {
      if (!running) {
        el.replaceChildren();
        drop();
        shownId = undefined;
        return;
      }
      if (card && card.update(running, now)) return;
      // Another timer than the one on screen; or this one's card was still waiting to be read.
      const arrived = painted && (running.id !== shownId || card?.waiting() === true);
      drop();
      shownId = running.id;
      const open = h('button', { type: 'button', class: 'btn', 'data-nav': '' }, 'Open');
      card = createTimerCard(ctx, running, now, arrived, open, ctx.stopped);
      const id = running.id;
      open.addEventListener('click', () => ctx.nav.go({ name: 'log', kind, id }));
      el.replaceChildren(card.el, open);
    },
    opened() {
      painted = true;
      card?.opened(); // drawn, so where it lies is known (#141)
    },
    refused: () => card?.refused() ?? false,
    dispose: drop,
  };
}
