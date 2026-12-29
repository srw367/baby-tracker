// The type chips of a running screen (Nap | Night, Outing | Walk / hike). Every handler queues its write synchronously.
// The chips show what is stored, except while a write of the type from this screen is still queued, so a tap does not
// flicker back; a failed write causes no live update, so the stored type is shown again (decision 141).
import { h } from '../dom';
import type { RunningWrites } from './running-writes';

export interface RunningType<T extends string> {
  el: HTMLElement;
  /** Call with the stored type on every live update. */
  repaint(stored: T): void;
}

export function createRunningType<T extends string>(o: {
  /** Accessible name of the group. */
  label: string;
  options: ReadonlyArray<readonly [T, string]>;
  initial: T;
  writes: RunningWrites;
  write(type: T): Promise<unknown>;
  /** The chips now show another type: the title and whatever else depends on it. */
  onShow(type: T): void;
}): RunningType<T> {
  let type = o.initial;
  // What is stored, as far as this screen knows: the last live update, or its own last successful write.
  let stored = o.initial;
  // Writes queued and not yet settled, counted down inside the queued closure (onSettled).
  let inflight = 0;
  const buttons = o.options.map(([t, text]) => ({ t, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(t === type) }, text) }));
  const show = (t: T) => {
    type = t;
    for (const x of buttons) x.b.setAttribute('aria-pressed', String(x.t === type));
    o.onShow(type);
  };
  for (const { t, b } of buttons) {
    b.addEventListener('click', () => {
      if (t === type) return;
      show(t);
      o.writes.clearFailure('type'); // the parent edited it; this tap is the newer value
      inflight += 1;
      void o.writes.run(() => o.write(t), {
        input: true,
        field: 'type',
        onSettled: (res) => {
          inflight -= 1;
          if (res.ok) stored = t;
          else if (o.writes.mounted() && inflight === 0 && type !== stored) show(stored);
        },
      });
    });
  }
  return {
    el: h('div', { class: 'field', role: 'group', 'aria-label': o.label }, h('div', { class: 'chips' }, ...buttons.map((x) => x.b))),
    repaint(next) {
      stored = next;
      if (inflight === 0 && next !== type) show(next);
    },
  };
}
