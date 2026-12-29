// "Ended", the over-24-h warning and "Stop and save" of a running screen (sleep and outing). Stop is queued last on the
// screen's write queue and only stops when its own flush succeeded; nothing typed is stopped over (#128, #132, #35).
import type { Entry, IanaZone, UtcMs, Uuid } from '../../domain/types';
import { ValidationError } from '../../repo/errors';
import type { WriteResult } from '../../repo/entries';
import type { AppContext } from '../context';
import { formatElapsed, h } from '../dom';
import { offerUndo } from '../undo';
import { issueText } from '../view/issue-text';
import { checkSleepEnd } from '../view/sleep-vm';
import { resolveTime } from '../view/time-vm';
import type { TimeChoice } from '../view/time-vm';
import type { FormFrame } from './form-frame';
import type { RunningFields } from './running-fields';
import type { RunningWrites, WriteOutcome } from './running-writes';
import type { StartedChange } from './started-change';
import { createTimeField } from './time-field';
import { OVER_LIMIT_TEXT } from './timer-card';

export interface RunningStop {
  /** In screen order: Ended, the warning, the button. */
  els: HTMLElement[];
  /** Shows the warning while the timer is over 24 h. */
  paint(overLimit: boolean): void;
  focusEnd(): void;
  /** An end chosen or typed that only Stop would store. */
  unsaved(): boolean;
  dispose(): void;
}

export function createRunningStop(
  ctx: Pick<AppContext, 'entries' | 'ticker' | 'now' | 'zone' | 'toast' | 'nav'>,
  o: {
    kind: 'sleep' | 'outing';
    id: Uuid;
    /** The start on screen, for when the entry can't be read. */
    start(): UtcMs;
    homeZone: IanaZone;
    frame: Pick<FormFrame, 'showError' | 'repeatFieldError' | 'release'>;
    writes: RunningWrites;
    started: Pick<StartedChange, 'blockStop'>;
    fields: RunningFields['fields'];
    /** Queues the screen's pending input writes (flush mode 'retry'), synchronously. */
    flush(): Array<Promise<WriteOutcome<unknown>>>;
    fail(e: unknown): void;
    /** The screen's own reason not to stop, shown and focused (Time to put down). */
    blocked?(): boolean;
    /** The screen ignores live updates from here on. */
    setLeaving(): void;
    /** What stopped, for the toast: "Nap", "Walk". */
    noun(done: Entry): string;
    after?(stopped: WriteResult): void;
  },
): RunningStop {
  let endChoice: TimeChoice = { mode: 'now' };
  const ended = createTimeField(ctx, { label: 'Ended', zone: ctx.zone(), homeZone: o.homeZone, initial: endChoice, onChange: (c) => (endChoice = c) });
  const overEl = h('p', { class: 'field-error', 'data-warning': '' }, OVER_LIMIT_TEXT);
  overEl.hidden = true;
  const stopBtn = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Stop and save');

  let busy = false;
  const REFUSED = Symbol('refused');
  stopBtn.addEventListener('click', () => {
    if (busy) return;
    o.frame.showError('');
    ended.showError('');
    // Top to bottom. Nothing is stopped over a time or number the parent typed that would not be stored (#128).
    if (o.started.blockStop() || ended.focusInvalid(true) || (o.blocked?.() ?? false)) {
      o.frame.repeatFieldError();
      return;
    }
    // A place typed without Use never blocks Stop and is never created: the stop's message says so (#129).
    const unused = o.fields.pendingPlace() ? '. New place not added (Use was not tapped).' : '';
    busy = true;
    stopBtn.disabled = true;
    // The end is the one on screen at this tap, and the box is locked until the stop is done or refused (#132).
    const tapped = endChoice.mode === 'now';
    const at = resolveTime(endChoice) ?? ctx.now();
    ended.setDisabled(true);
    const flushed = o.flush(); // queued here, synchronously, before the stop
    const outcome = o.writes.run(
      async () => {
        const results = await Promise.all(flushed);
        // Never stop over lost input: this flush, and any input write since the last check (a blur's settle, a type tap).
        // A refusal is shown again where it failed.
        const lost = o.writes.takeInputFailure();
        if (lost || results.some((r) => !r.ok)) return REFUSED;
        if (o.started.blockStop()) return REFUSED; // a start written ahead of this Stop may have failed
        // Read again: a start changed just before this tap may not have reached the screen yet (#132).
        const start = (await ctx.entries.get(o.id))?.start ?? o.start();
        // A start ahead of this clock (the other phone's): the Stop tap ends it there (stopTimer does that).
        const issues = tapped && start > ctx.now() ? [] : checkSleepEnd(at, start, ctx.now());
        if (issues.length > 0) {
          ended.showError(issueText(issues[0]!));
          return REFUSED;
        }
        return ctx.entries.stopTimer(o.id, at);
      },
      {
        onValidation: (e: ValidationError) => {
          const end = e.issues.find((i) => i.field === 'end');
          if (end) ended.showError(issueText(end));
          else o.fail(e);
        },
      },
    );
    void outcome.then((r) => {
      if (!r.ok || r.value === REFUSED) {
        busy = false;
        stopBtn.disabled = false;
        ended.setDisabled(false);
        o.frame.repeatFieldError();
        return;
      }
      const stopped = r.value as WriteResult;
      const done: Entry = stopped.entry;
      o.setLeaving();
      o.writes.queue.close(); // only after a successful stop
      o.frame.release();
      const length = (done.end ?? done.start) - done.start;
      offerUndo(ctx, stopped, {
        parts: [`${o.noun(done)} stopped · ${formatElapsed(length)}${unused}`],
        action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: o.kind, id: o.id }), opensScreen: true },
      });
      o.after?.(stopped);
      ctx.nav.finish({ name: 'home' });
    });
  });

  return {
    els: [ended.el, overEl, stopBtn],
    paint: (overLimit) => void (overEl.hidden = !overLimit),
    focusEnd: () => ended.el.querySelector('input')?.focus(),
    unsaved: () => endChoice.mode !== 'now' || ended.holdsText(),
    dispose: () => ended.dispose(),
  };
}
