// The running sleep (#8, design 5.3, 6.4, 6.5, decision 100): the screen behind `#/log/sleep/<id>` while the timer runs.
// Every control saves at once, so Back leaves without asking. Elapsed time is computed on every tick from the stored
// UTC start (F-04, D-10, TZ-02, TZ-04). Any other state of that entry (stopped, deleted, missing, damaged) shows the
// edit screen.
import type { SleepEntry } from '../../domain/types';
import { ConflictError, ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createFormFrame } from '../components/form-frame';
import { createRatingField } from '../components/rating';
import { createRunningFields } from '../components/running-fields';
import { createStepper } from '../components/stepper';
import { createTimeField } from '../components/time-field';
import type { Screen } from '../context';
import { formatElapsed, h } from '../dom';
import { issueText } from '../view/issue-text';
import { askRatingAtStop, checkSleepEnd, parseSettle, stepSettle, toRating } from '../view/sleep-vm';
import type { Rating, SleepType } from '../view/sleep-vm';
import { checkTime, resolveTime } from '../view/time-vm';
import type { TimeChoice } from '../view/time-vm';
import { buildTimerCard } from '../view/timer-vm';
import { SAVE_FAILED } from './log-diaper';
import { logEdit } from './log-edit';
import { runningSleep, sleepTypeText } from './log-sleep';

export const SETTLE_SAVE_MS = 600;
const runningTitle = (type: SleepType): string => `${type === 'night' ? 'Night sleep' : 'Nap'} · running`;

/** Dispatcher for `#/log/sleep/<id>`: a running sleep gets the running screen, anything else the edit screen. */
export const logSleepEntry: Screen = (root, ctx, route) => {
  let disposed = false;
  let inner: () => void = () => {};
  const id = route.name === 'log' ? route.id : undefined;
  const toEdit = () => {
    inner();
    root.replaceChildren();
    inner = logEdit(root, ctx, route);
  };
  void (async () => {
    let entry;
    try {
      entry = id ? await ctx.entries.get(id) : undefined;
    } catch {
      entry = undefined; // the edit screen reads it again and shows its own load-error message
    }
    if (disposed) return;
    const running = entry ? runningSleep([entry]) : undefined;
    inner = running ? runSleep(root, ctx, running, toEdit) : logEdit(root, ctx, route);
  })();
  return () => {
    disposed = true;
    inner();
  };
};

function runSleep(root: HTMLElement, ctx: Parameters<Screen>[1], first: SleepEntry, toEdit: () => void): () => void {
  let disposed = false;
  let leaving = false;
  let entry = first;
  const id = first.id;
  const stops: Array<() => void> = [];
  let flush: () => void = () => {};

  void (async () => {
    const [defaultLocation, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
    if (disposed) return;

    // What is stored for the details, kept here so each control writes the whole object (the repository replaces it).
    let type: SleepType = entry.details.type;
    let rating: Rating | null = toRating(entry.details.rating);
    let settle: number | null = entry.details.settleMinutes;

    const frame = createFormFrame(ctx, { title: runningTitle(type), isDirty: () => false });
    const running = createRunningFields(ctx, { id, location: entry.location, comment: entry.comment, defaultLocation, zone: ctx.zone(), homeZone, frame });
    const { fields, fail } = running;

    // Writes are queued so a quick rating tap after a type change cannot arrive out of order.
    let queue: Promise<void> = Promise.resolve();
    const saveDetails = (): Promise<void> => {
      queue = queue.then(async () => {
        try {
          await ctx.entries.update(id, { details: { type, rating, settleMinutes: settle } });
        } catch (e) {
          if (e instanceof ConflictError) toEdit();
          else fail(e);
        }
      });
      return queue;
    };

    const elapsedEl = h('p', { class: 'timer-big' });
    const startedEl = h('span', {}, '');
    const overEl = h('p', { class: 'field-error' }, 'Running over 24 h. Set the end time.');
    overEl.hidden = true;
    const stopBtn = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Stop and save');

    // ---- type: Nap | Night
    const typeButtons = (['nap', 'night'] as const).map((t) => ({ t, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(t === type) }, sleepTypeText(t)) }));
    const ratingField = createRatingField({
      type,
      rating,
      skipped: false,
      onRate: (r) => {
        rating = r;
        void saveDetails();
      },
    });
    for (const { t, b } of typeButtons) {
      b.addEventListener('click', () => {
        if (t === type) return;
        type = t;
        for (const x of typeButtons) x.b.setAttribute('aria-pressed', String(x.t === type));
        frame.setTitle(runningTitle(type));
        ratingField.setType(type);
        void saveDetails();
      });
    }

    // ---- started: shown as text, and editable in the time field below it (the zone is kept)
    const started = createTimeField(ctx, {
      label: 'Started',
      zone: entry.startZone,
      homeZone,
      initial: { mode: 'at', at: entry.start, via: 'picker' },
      onChange: (c) => {
        const at = resolveTime(c) ?? ctx.now();
        const issues = checkTime('start', at, ctx.now());
        if (issues.length > 0) {
          started.showError(issueText(issues[0]!));
          return;
        }
        started.showError('');
        void (async () => {
          try {
            await ctx.entries.update(id, { start: at });
          } catch (e) {
            if (e instanceof ValidationError) started.showError(issueText(e.issues[0] ?? { field: 'start', code: 'invalid' }));
            else if (e instanceof ConflictError) toEdit();
            else frame.showError(SAVE_FAILED);
          }
        })();
      },
    });

    // ---- time to put down: saved 600 ms after the last change, and at once on blur
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let settleNext: number | null | undefined;
    const settleNow = () => {
      if (settleTimer !== undefined) clearTimeout(settleTimer);
      settleTimer = undefined;
      if (settleNext === undefined) return;
      settle = settleNext;
      settleNext = undefined;
      void saveDetails();
    };
    const onSettleText = (text: string) => {
      const r = parseSettle(text);
      if (settleTimer !== undefined) clearTimeout(settleTimer);
      settleTimer = undefined;
      if ('issue' in r) {
        settleNext = undefined;
        settleBox.showError(issueText(r.issue));
        return;
      }
      settleBox.showError('');
      if (r.minutes === settle) {
        settleNext = undefined;
        return;
      }
      settleNext = r.minutes;
      settleTimer = setTimeout(settleNow, SETTLE_SAVE_MS);
    };
    const settleBox = createStepper({
      label: 'Time to put down',
      inputmode: 'numeric',
      unit: 'min',
      initial: settle === null ? '' : String(settle),
      step: stepSettle,
      onChange: onSettleText,
      onBlur: (text) => {
        onSettleText(text);
        settleNow();
      },
    });

    // ---- ended
    let endChoice: TimeChoice = { mode: 'now' };
    const ended = createTimeField(ctx, { label: 'Ended', zone: ctx.zone(), homeZone, initial: endChoice, onChange: (c) => (endChoice = c) });

    frame.body.append(
      h('div', { class: 'field', role: 'group', 'aria-label': 'Sleep type' }, h('div', { class: 'chips' }, ...typeButtons.map((x) => x.b))),
      elapsedEl,
      h('p', { class: 'muted' }, startedEl),
      started.el,
      ratingField.el,
      h('div', { class: 'field', role: 'group', 'aria-label': 'Time to put down (optional)' }, h('div', { class: 'field-label' }, 'Time to put down (optional)'), settleBox.el),
      ended.el,
      overEl,
      stopBtn,
      fields.el,
    );
    root.append(frame.el);
    flush = () => {
      settleNow();
      running.flush();
    };

    // ---- display, from the stored UTC time only
    const paint = (now: number) => {
      const vm = buildTimerCard(entry, now);
      elapsedEl.textContent = formatElapsed(vm.elapsedMs);
      startedEl.textContent = `Started ${formatClock(entry.start, entry.startZone)}`;
      overEl.hidden = !vm.overLimit;
    };
    paint(ctx.now());
    if (buildTimerCard(entry, ctx.now()).overLimit) ended.el.querySelector('input')?.focus();

    // ---- stop
    let busy = false;
    stopBtn.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      stopBtn.disabled = true;
      frame.showError('');
      ended.showError('');
      let stopped = false;
      void (async () => {
        try {
          settleNow();
          await queue;
          const at = resolveTime(endChoice);
          const issues = checkSleepEnd(at, entry.start, ctx.now());
          if (issues.length > 0) {
            ended.showError(issueText(issues[0]!));
            return;
          }
          const { entry: done } = await ctx.entries.stopTimer(id, at);
          stopped = true;
          leaving = true;
          frame.release();
          const length = (done.end ?? done.start) - done.start;
          ctx.toast.show({
            parts: [`${done.kind === 'sleep' && done.details.type === 'night' ? 'Night sleep' : 'Nap'} stopped · ${formatElapsed(length)}`],
            action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: 'sleep', id }) },
          });
          // Decision 100: the stop is saved; a night with no rating is asked once more.
          if (done.kind === 'sleep' && askRatingAtStop({ type: done.details.type, rating: toRating(done.details.rating) })) ctx.askRating(id);
          ctx.nav.go({ name: 'home' });
        } catch (e) {
          if (e instanceof ConflictError) toEdit();
          else if (e instanceof ValidationError && e.issues.some((i) => i.field === 'end')) ended.showError(issueText(e.issues.find((i) => i.field === 'end')!));
          else fail(e);
        } finally {
          if (!stopped) {
            busy = false;
            stopBtn.disabled = false;
          }
        }
      })();
    });

    stops.push(
      ctx.live.watch(
        () => ctx.entries.get(id, { includeDeleted: true }),
        (e) => {
          if (disposed || leaving) return;
          const now = e ? runningSleep([e]) : undefined;
          if (!now) {
            toEdit();
            return;
          }
          entry = now;
          paint(ctx.now());
        },
        () => {},
      ),
      ctx.ticker.onTick((n) => paint(n)),
      () => ended.dispose(),
      () => started.dispose(),
      () => fields.dispose(),
      () => frame.release(),
    );
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })().catch(() => {
    if (!disposed) root.append(h('p', { class: 'field-error', role: 'alert' }, SAVE_FAILED));
  });

  return () => {
    disposed = true;
    flush();
    for (const s of stops) s();
  };
}
