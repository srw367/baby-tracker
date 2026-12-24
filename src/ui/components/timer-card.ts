// Home card for a running timer (design 6.5). The body opens the running screen; Switch and Stop are one tap each.
// The card is built once per timer and its texts are updated on every tick, so a tap is never lost to a repaint. A card
// that comes up or moves on a screen already in use, or lands under the finger as its screen opens, takes no press until it
// could have been read (#137, #141).
import type { Entry } from '../../domain/types';
import { durationMs } from '../../domain/time-rules';
import { ConflictError, ValidationError } from '../../repo/errors';
import type { AppContext } from '../context';
import { formatElapsed, h } from '../dom';
import { offerUndo } from '../undo';
import { holdPress } from './hold-press';
import { BURST_WAIT_MS, keepingPlaces, READ_WAIT_MS, underFinger, waitToBeRead, watchPlace } from './wait-to-read';
import type { Wait } from './wait-to-read';
import { formatRoute } from '../router';
import { askRatingAtStop, toRating } from '../view/sleep-vm';
import { buildTimerCard, outingWord, sideText } from '../view/timer-vm';
import type { TimerCardVm } from '../view/timer-vm';

export const OVER_LIMIT_TEXT = 'Running over 24 h. Set the end time.';

export interface TimerCard {
  el: HTMLElement;
  /** Updates the texts; returns false when the card must be rebuilt (another timer, or the buttons or side changed). */
  update(e: Entry, now: number): boolean;
  /** Its buttons still refuse presses: a rebuild of this card must wait too. */
  waiting(): boolean;
  /** A refusal of one of its buttons is on the card. */
  refused(): boolean;
  /** Call once its screen is first drawn: the card waits if the tap that opened the screen was on it. */
  opened(): void;
  /** The card has left the screen. */
  dispose(): void;
}

// The buttons hold the id they were built with, so another timer always means another card.
const signature = (e: Entry, vm: TimerCardVm): string => `${e.id}|${vm.title}|${vm.overLimit}`;
const GONE_TEXT = 'This timer is no longer running.';

/**
 * `arrived`: the card comes up, or replaces another timer's, on a screen already in use. `open`: the screen's own button to
 * this timer, which waits with the card. `hideCounts`: true once the card must not count on (a kept form, design
 * data-model-and-storage.md 7.4.8).
 */
export function createTimerCard(ctx: Pick<AppContext, 'entries' | 'nav' | 'toast' | 'zone' | 'askRating'>, e: Entry, now: number, arrived = false, open?: HTMLButtonElement, hideCounts: () => boolean = () => false): TimerCard {
  const vm0 = buildTimerCard(e, now);
  const route = { name: 'log', kind: vm0.kind, id: e.id } as const;
  const title = h('span', {}, vm0.title);
  const elapsed = h('span', { class: 'elapsed' }, formatElapsed(vm0.elapsedMs));
  const sides = h('p', { class: 'muted timer-sides' });
  sides.hidden = vm0.sides === undefined;
  const over = h('p', { class: 'field-error' }, OVER_LIMIT_TEXT);
  over.hidden = !vm0.overLimit;
  const buttons: HTMLButtonElement[] = [];
  const waits: Wait[] = [];
  const guarded: HTMLElement[] = [];
  const guard = (el: HTMLElement, ms: number) => {
    guarded.push(el);
    waits.push(waitToBeRead(el, ms, { idle: true }));
  };
  const again = () => {
    for (const w of waits) w.again();
  };
  if (open) guard(open, BURST_WAIT_MS);
  const actions = h('div', { class: 'row-actions' });

  // A refusal is said here, by the buttons that were tapped (#128).
  const failed = h('p', { class: 'field-error timer-error', role: 'alert' });
  failed.hidden = true;
  const fail = (message: string) => {
    if (!failed.isConnected) {
      ctx.toast.show({ parts: [message] });
      return;
    }
    keepingPlaces(() => {
      failed.textContent = message;
      failed.hidden = false;
      actions.scrollIntoView({ block: 'nearest' });
      failed.scrollIntoView({ block: 'nearest' });
    });
  };

  let busy = false;
  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    busy = true;
    keepingPlaces(() => (failed.hidden = true));
    for (const b of buttons) b.disabled = true;
    try {
      await fn();
    } finally {
      busy = false;
      for (const b of buttons) b.disabled = false;
    }
  };

  if (vm0.sides && vm0.switchLabel && !vm0.overLimit) {
    // The side on the button: a feed already switched elsewhere is not switched back (#137).
    const target = vm0.sides.current === 'left' ? 'right' : 'left';
    const sw = h('button', { type: 'button', class: 'btn btn-wait' }, vm0.switchLabel);
    guard(sw, READ_WAIT_MS);
    sw.addEventListener('click', () =>
      run(async () => {
        try {
          const r = await ctx.entries.switchSideTo(e.id, target);
          if (r) offerUndo(ctx, r, { parts: [`Switched to ${sideText(target)}`] });
          else ctx.toast.show({ parts: [`Already on ${sideText(target)}`] });
        } catch (err) {
          fail(err instanceof ConflictError ? GONE_TEXT : "Couldn't switch sides. Try again.");
        }
      }),
    );
    buttons.push(sw);
  }
  const stop = h('button', { type: 'button', class: 'btn btn-primary btn-wait' }, vm0.overLimit ? 'Set the end time' : 'Stop');
  stop.dataset.same = `stop:${e.id}`; // the card is rebuilt after a Switch: the same timer's Stop does not wait (#143)
  guard(stop, READ_WAIT_MS);
  stop.addEventListener('click', () =>
    run(async () => {
      if (vm0.overLimit) {
        ctx.nav.go(route); // a stop at now would be over 24 h: the running screen takes the end time
        return;
      }
      try {
        const stopped = await ctx.entries.stopTimer(e.id);
        const { entry } = stopped;
        const noun = entry.kind === 'sleep' ? 'Sleep' : entry.kind === 'outing' ? outingWord(entry.details.type) : 'Breast feed';
        offerUndo(ctx, stopped, {
          parts: [`${noun} stopped · ${formatElapsed(durationMs(entry, entry.end ?? 0))}`],
          action: { label: 'Edit', run: () => ctx.nav.go(route), opensScreen: true },
        });
        if (entry.kind === 'sleep' && askRatingAtStop({ type: entry.details.type, rating: toRating(entry.details.rating) })) ctx.askRating(entry.id, stopped.undo);
      } catch (err) {
        if (err instanceof ValidationError) ctx.nav.go(route);
        else fail(err instanceof ConflictError ? GONE_TEXT : "Couldn't stop. Try again.");
      }
    }),
  );
  buttons.push(stop);
  actions.append(...buttons);

  const sig = signature(e, vm0);
  const link = h('a', { class: 'card timer', href: formatRoute(route) }, title, elapsed);
  guard(link, BURST_WAIT_MS);
  const el = h(
    'div',
    { class: 'timer-card' },
    link,
    sides,
    over,
    failed,
    actions,
  );
  holdPress(el);

  const paint = (vm: TimerCardVm) => {
    title.textContent = vm.title;
    if (hideCounts()) {
      elapsed.textContent = '';
      sides.hidden = true;
      return;
    }
    elapsed.textContent = formatElapsed(vm.elapsedMs);
    if (vm.sides) sides.textContent = `${sideText('left')} ${formatElapsed(vm.sides.left)} · ${sideText('right')} ${formatElapsed(vm.sides.right)}`;
  };
  paint(vm0);
  if (arrived) again();
  const unwatch = watchPlace({ key: e.id, el, moved: again });

  return {
    el,
    update(next, at) {
      const vm = buildTimerCard(next, at);
      if (signature(next, vm) !== sig) return false;
      paint(vm);
      return true;
    },
    waiting: () => waits.some((w) => w.waiting()),
    refused: () => !failed.hidden,
    opened() {
      if (underFinger(guarded)) again();
    },
    dispose() {
      unwatch();
      for (const w of waits) w.dispose();
    },
  };
}
