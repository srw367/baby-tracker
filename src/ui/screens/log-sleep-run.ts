// The running sleep (#8, design 5.3, 6.4, 6.5, 6.6, decision 100): the screen behind `#/log/sleep/<id>` while the timer runs.
// Every control saves at once, so Back leaves without asking. Elapsed time is computed on every tick from the stored
// UTC start (F-04, D-10, TZ-02, TZ-04). Any other state of that entry (stopped, deleted, missing, damaged) shows the
// edit screen.
//
// #35: every write goes through ONE queue (components/running-writes.ts), called synchronously from the event handler;
// sleep details are patched one field at a time (updateSleepDetails merges inside the repository transaction); the screen
// repaints from the stored entry; Stop is queued last and only stops when its own flush succeeded.
import type { Entry, SleepEntry } from '../../domain/types';
import { createFormFrame } from '../components/form-frame';
import { holdPress } from '../components/hold-press';
import { createNapWarning } from '../components/nap-warning';
import { createRatingField } from '../components/rating';
import { createRunningFields } from '../components/running-fields';
import type { FlushMode } from '../components/running-fields';
import { createRunningWrites } from '../components/running-writes';
import { createRunningDelete } from '../components/running-delete';
import type { Settled, WriteOutcome } from '../components/running-writes';
import { createStepper } from '../components/stepper';
import { createStartedChange } from '../components/started-change';
import { createRunningStop } from '../components/running-stop';
import { createRunningType } from '../components/running-type';
import { ValidationError } from '../../repo/errors';
import type { Screen } from '../context';
import { formatElapsed, h } from '../dom';
import { issueText } from '../view/issue-text';
import { askRatingAtStop, parseSettle, stepSettle, toRating } from '../view/sleep-vm';
import type { Rating, SleepType } from '../view/sleep-vm';
import { buildTimerCard } from '../view/timer-vm';
import { SAVE_FAILED } from './log-diaper';
import { runningSleep, sleepTypeText } from './log-sleep';
import { runningOrEdit, watchRunning } from './running-entry';

export const SETTLE_SAVE_MS = 600;
const runningTitle = (type: SleepType): string => `${type === 'night' ? 'Night sleep' : 'Nap'} · running`;

/** Dispatcher for `#/log/sleep/<id>`: a running sleep gets the running screen, anything else the edit screen. */
export const logSleepEntry: Screen = runningOrEdit(runningSleep, runSleep);

function runSleep(root: HTMLElement, ctx: Parameters<Screen>[1], first: SleepEntry, toEdit: () => void): () => void {
  let disposed = false;
  let leaving = false;
  let entry = first;
  const id = first.id;
  const stops: Array<() => void> = [];
  let flushAll: (mode?: FlushMode) => Array<Promise<WriteOutcome<unknown>>> = () => [];
  let leaveWrites: () => void = () => {};

  void (async () => {
    // Decision 100: a night's skip is remembered for this entry, so the question comes once at the start and once at Stop.
    const [defaultLocation, homeZone, skipped] = await Promise.all([
      ctx.settings.getDefaultLocation(),
      ctx.settings.getHomeZone(),
      ctx.settings.wasRatingSkipped(id).catch(() => false),
    ]);
    if (disposed) return;

    // The screen shows what is stored: type, rating and settle are repainted from every live update, except a field
    // that has a write from this screen still queued (so a tap does not flicker back).
    let type: SleepType = entry.details.type;
    let rating: Rating | null = toRating(entry.details.rating);
    // Writes of a field queued and not yet settled. Counted down inside the queued closure (onSettled), so a failure sees
    // whether a later write of the same field is still waiting.
    const inflight = { rating: 0, settle: 0 };
    // What is stored, as far as this screen knows: the last live update, or its own last successful write.
    let storedRating: Rating | null = toRating(entry.details.rating);

    // What the screen holds and has not stored; set once its controls exist. This screen saves as you go, so Back asks only
    // once nothing can be saved (design data-model-and-storage.md 7.4.8).
    let unsaved = (): boolean => false;
    const frame = createFormFrame(ctx, {
      title: runningTitle(type),
      isDirty: () => ctx.stopped() && unsaved(),
      unsaved: () => unsaved(),
      discardText: 'Discard what you typed?',
    });
    const sink: { fail(e: unknown): void } = { fail: () => {} };

    // The entry is gone, deleted or stopped elsewhere: save what the parent typed (queued first), then show the edit form.
    let switching = false;
    const switchToEdit = () => {
      if (switching || !writes.mounted()) return;
      switching = true;
      flushAll();
      void writes.queue.idle().then(() => toEdit());
    };
    // One queue for every write on this screen, in tap order. Stop is queued last.
    const writes = createRunningWrites(ctx, {
      kind: 'sleep',
      id,
      onConflict: switchToEdit,
      onValidation: (e) => sink.fail(e),
      onOther: (e) => sink.fail(e),
    });
    leaveWrites = () => writes.leave();

    // ---- time to put down: saved 600 ms after the last change, and at once on blur, on Stop, on leaving
    let settleTimer: ReturnType<typeof setTimeout> | undefined;
    let settleNext: number | null | undefined;
    let settleSent: number | null | undefined;
    // A value whose write failed retryably and that no newer value replaced: it stays in the box and Stop still means to save
    // it (decision 135). `settleFinal`: the last settle write failed for good (Conflict or NotFound), so nothing retries it.
    let settleHeld: number | null | undefined;
    let settleFinal = false;
    let settleLeaveRetried = false;
    const baseSettle = (): number | null => (inflight.settle > 0 && settleSent !== undefined ? settleSent : entry.details.settleMinutes);
    const onSettleWritten = (value: number | null) => (r: Settled) => {
      inflight.settle -= 1;
      if (r.ok) {
        settleHeld = undefined;
        settleFinal = false;
      } else if (!r.retryable) {
        settleHeld = undefined;
        settleFinal = true;
      } else if (settleSent === value) settleHeld = value; // no newer value was queued since
    };
    const settleOnValidation = (e: ValidationError) => {
      const s = e.issues.find((i) => i.field === 'details.settleMinutes');
      if (s) settleBox.showError(issueText(s));
      else sink.fail(e);
    };
    const queueSettle = (value: number | null): Promise<WriteOutcome<unknown>> => {
      settleSent = value;
      inflight.settle += 1;
      return writes.run(() => ctx.entries.updateSleepDetails(id, { settleMinutes: value }), {
        input: true,
        field: 'settle',
        onValidation: settleOnValidation,
        onSettled: onSettleWritten(value),
      });
    };
    /**
     * Queues a write of the HELD value, decided when the closure runs (every earlier settle write has settled by then):
     * nothing when none is held or when the last failure was not retryable. (updateSleepDetails itself writes nothing
     * for a value equal to the stored one.)
     */
    const queueHeldSettle = (): Promise<WriteOutcome<unknown>> => {
      inflight.settle += 1;
      let sent: number | null | undefined;
      return writes.run(
        async () => {
          const value = settleHeld;
          if (value === undefined || settleFinal) return;
          sent = value;
          settleSent = value;
          await ctx.entries.updateSleepDetails(id, { settleMinutes: value });
        },
        {
          input: true,
          field: 'settle',
          onValidation: settleOnValidation,
          onSettled: (r) => {
            if (sent === undefined) inflight.settle -= 1; // nothing was written: no state changes
            else onSettleWritten(sent)(r);
          },
        },
      );
    };
    const flushSettle = (mode: FlushMode = 'blur'): Promise<WriteOutcome<unknown>> | undefined => {
      if (settleTimer !== undefined) clearTimeout(settleTimer);
      settleTimer = undefined;
      if (settleNext !== undefined) {
        const value = settleNext;
        settleNext = undefined;
        return queueSettle(value);
      }
      if (mode === 'blur' || settleFinal) return undefined;
      // Stop and leaving: a value that failed retryably, or whose write is still in flight, is tried again.
      if (settleHeld === undefined && inflight.settle === 0) return undefined;
      if (mode === 'leave') {
        if (settleLeaveRetried) return undefined;
        settleLeaveRetried = true;
      }
      return queueHeldSettle();
    };
    /** The parent edited the box (typed, or a step button): what failed before is no longer what is in it. */
    const settleEdited = () => {
      settleHeld = undefined;
      settleFinal = false;
      settleLeaveRetried = false;
      writes.clearFailure('settle');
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
      if (r.minutes === baseSettle()) {
        settleNext = undefined;
        return;
      }
      settleNext = r.minutes;
      settleTimer = setTimeout(() => void flushSettle(), SETTLE_SAVE_MS);
    };
    const settleBox = createStepper({
      label: 'Time to put down',
      inputmode: 'numeric',
      unit: 'min',
      initial: entry.details.settleMinutes === null ? '' : String(entry.details.settleMinutes),
      step: stepSettle,
      onChange: (text) => {
        settleEdited();
        onSettleText(text);
      },
      onBlur: (text) => {
        onSettleText(text);
        void flushSettle();
      },
    });

    const running = createRunningFields(ctx, {
      id,
      location: entry.location,
      comment: entry.comment,
      defaultLocation,
      zone: ctx.zone(),
      homeZone,
      frame,
      writes,
      optionalBefore: [
        h('div', { class: 'field', role: 'group', 'aria-label': 'Time to put down (optional)' }, h('div', { class: 'field-label' }, 'Time to put down (optional)'), settleBox.el),
      ],
    });
    const { fields } = running;
    sink.fail = running.fail;
    flushAll = (mode = 'leave') => [flushSettle(mode), running.flush(mode)].filter((p): p is Promise<WriteOutcome<unknown>> => p !== undefined);

    const elapsedEl = h('p', { class: 'timer-big' });

    // ---- type: Nap | Night
    // Its button taps the Nap chip, so it saves through the same queue (F-23).
    const napWarning = createNapWarning(() => {
      const nap = typeChips.el.querySelector('button')!;
      nap.click();
      nap.focus();
    });
    const warnNap = () => napWarning.update(type, entry.start, entry.startZone);
    const typeChips = createRunningType<SleepType>({
      label: 'Sleep type',
      options: (['nap', 'night'] as const).map((t) => [t, sleepTypeText(t)] as const),
      initial: type,
      writes,
      write: (t) => ctx.entries.updateSleepDetails(id, { type: t }),
      onShow: (t) => {
        type = t;
        frame.setTitle(runningTitle(t));
        ratingField.setType(t);
        warnNap();
      },
    });
    const ratingField = createRatingField({
      type,
      rating,
      skipped,
      onSkip: () => {
        // Not remembered when it fails: it is asked again next visit, nothing is lost.
        void writes.run(async () => {
          await ctx.settings.markRatingSkipped(id).catch(() => {});
        });
      },
      onRate: (r) => {
        rating = r;
        writes.clearFailure('rating'); // the parent edited it; this tap is the newer value
        inflight.rating += 1;
        void writes.run(() => ctx.entries.updateSleepDetails(id, { rating: r }), {
          input: true,
          field: 'rating',
          onSettled: (res) => {
            inflight.rating -= 1;
            if (res.ok) storedRating = r;
            else if (writes.mounted() && inflight.rating === 0 && rating !== storedRating) {
              // A failed write causes no live update: show what is stored, not the rating that was never saved (decision 141).
              rating = storedRating;
              ratingField.setRating(storedRating);
            }
          },
        });
      },
    });
    // ---- started: read-only text; Change opens the time control (the zone is kept), Undo puts the start back
    const started = createStartedChange(ctx, { id, start: entry.start, zone: entry.startZone, homeZone, writes });

    // ---- ended and stop
    const stop = createRunningStop(ctx, {
      kind: 'sleep',
      id,
      start: () => entry.start,
      homeZone,
      frame,
      writes,
      started,
      fields,
      flush: () => flushAll('retry'),
      fail: (e) => sink.fail(e),
      /** True (reason under the box, box focused) while the time to put down is not a value that would be stored. */
      blocked: () => {
        const r = parseSettle(settleBox.value());
        if (!('issue' in r)) return false;
        settleBox.showError(issueText(r.issue));
        settleBox.focus();
        return true;
      },
      setLeaving: () => (leaving = true),
      noun: (done) => (done.kind === 'sleep' && done.details.type === 'night' ? 'Night sleep' : 'Nap'),
      // Decision 100: the stop is saved; a night with no rating is asked once more.
      after: ({ entry: done, undo }) => {
        if (done.kind === 'sleep' && askRatingAtStop({ type: done.details.type, rating: toRating(done.details.rating) })) ctx.askRating(id, undo);
      },
    });

    typeChips.el.append(napWarning.el); // right below the chips
    frame.body.append(
      typeChips.el,
      elapsedEl,
      started.el,
      ratingField.el,
      ...stop.els,
      createRunningDelete(ctx, { id, deleted: 'Sleep deleted', writes, flush: () => flushAll('retry'), frame, setLeaving: (v) => (leaving = v) }).el,
      fields.optionalEl, // Delete sits above the Optional group: Comment stays the last field on the screen (N-01.5)
    );
    root.append(frame.el);
    frame.errorByTap();
    // A box that comes when the Started time is left would move Stop from under the tap that left it (#126).
    holdPress(frame.body);

    // ---- display, from the stored UTC time only
    const paint = (now: number) => {
      const vm = buildTimerCard(entry, now);
      elapsedEl.textContent = formatElapsed(vm.elapsedMs);
      started.paint(entry.start, entry.startZone);
      stop.paint(vm.overLimit);
      warnNap();
    };
    paint(ctx.now());
    if (buildTimerCard(entry, ctx.now()).overLimit) stop.focusEnd();

    /** Repaints type, rating and settle from the stored entry (another tab, the edit form), except what this screen is writing. */
    const repaintDetails = () => {
      storedRating = toRating(entry.details.rating);
      if (settleHeld !== undefined && entry.details.settleMinutes === settleHeld) settleHeld = undefined;
      typeChips.repaint(entry.details.type);
      if (inflight.rating === 0) {
        const stored = toRating(entry.details.rating);
        if (stored !== rating) {
          rating = stored;
          ratingField.setRating(stored);
        }
      }
      if (inflight.settle === 0 && settleNext === undefined && settleHeld === undefined && !settleBox.hasFocus() && 'minutes' in parseSettle(settleBox.value())) {
        const text = entry.details.settleMinutes === null ? '' : String(entry.details.settleMinutes);
        if (settleBox.value().trim() !== text) settleBox.setValue(text);
      }
    };

    unsaved = () =>
      running.unsaved() ||
      stop.unsaved() ||
      started.unsaved() ||
      // Time to put down: waiting, being written, failed or unreadable.
      settleNext !== undefined ||
      inflight.settle > 0 ||
      settleHeld !== undefined ||
      settleFinal ||
      'issue' in parseSettle(settleBox.value());

    stops.push(
      ...watchRunning(ctx, {
        id,
        pick: runningSleep,
        ignore: () => disposed || leaving,
        gone: switchToEdit,
        changed: (next) => {
          entry = next;
          paint(ctx.now());
          repaintDetails();
          running.refresh(next);
        },
        tick: paint,
        flush: () => flushAll(),
      }),
      () => stop.dispose(),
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
    // `mounted` goes false BEFORE the final flush. Writes already queued (and this flush) still run to the end;
    // a failure of any of them becomes the one late toast, never a screen change.
    leaveWrites();
    flushAll();
    for (const s of stops) s();
  };
}
