// The running breast feed (#7, design 5.3, 6.2, 6.5, 6.6): the screen behind `#/log/feed/<id>` while the timer runs.
// Every control saves at once, so Back leaves without asking. Elapsed and per-side times are computed on every tick
// from the stored UTC times (F-04, D-10). Any other state of that entry (stopped, deleted, missing) shows the edit screen.
//
// #35: every write goes through ONE queue (components/running-writes.ts), called synchronously from the event handler;
// Stop is queued last; results that arrive after the screen was left never navigate.
import type { Entry, FeedEntry } from '../../domain/types';
import type { WriteResult } from '../../repo/entries';
import { createRunningFields } from '../components/running-fields';
import type { FlushMode } from '../components/running-fields';
import { createRunningWrites } from '../components/running-writes';
import { createRunningDelete } from '../components/running-delete';
import type { WriteOutcome } from '../components/running-writes';
import { createFormFrame } from '../components/form-frame';
import { createStartedChange } from '../components/started-change';
import { createTimeField } from '../components/time-field';
import type { Screen } from '../context';
import { formatElapsed, h } from '../dom';
import { offerUndo } from '../undo';
import { checkRunningFeedStart, endIssue } from '../view/feed-vm';
import { issueText } from '../view/issue-text';
import { checkTime, resolveTime } from '../view/time-vm';
import type { TimeChoice } from '../view/time-vm';
import { buildTimerCard, sideText } from '../view/timer-vm';
import { runningFeed } from './log-feed';
import { SAVE_FAILED } from './log-diaper';
import { logEdit } from './log-edit';

/** Dispatcher for `#/log/feed/<id>`: a running breast feed gets the running screen, anything else the edit screen. */
export const logFeedEntry: Screen = (root, ctx, route) => {
  let disposed = false;
  let inner: () => void = () => {};
  const id = route.name === 'log' ? route.id : undefined;
  const toEdit = () => {
    if (disposed) return; // a late running-screen callback must not mount the edit form over another screen (#35)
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
    const running = entry ? runningFeed([entry]) : undefined;
    inner = running ? runFeed(root, ctx, running, toEdit) : logEdit(root, ctx, route);
  })();
  return () => {
    disposed = true;
    inner();
  };
};

function runFeed(root: HTMLElement, ctx: Parameters<Screen>[1], first: FeedEntry, toEdit: () => void): () => void {
  let disposed = false;
  let leaving = false;
  let entry = first;
  const id = first.id;
  const stops: Array<() => void> = [];
  let flushAll: (mode?: FlushMode) => Array<Promise<WriteOutcome<unknown>>> = () => [];
  let leaveWrites: () => void = () => {};

  void (async () => {
    const [defaultLocation, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
    if (disposed) return;

    // What the screen holds and has not stored; set once its controls exist. This screen saves as you go, so Back asks only
    // once nothing can be saved (design data-model-and-storage.md 7.4.8).
    let unsaved = (): boolean => false;
    const frame = createFormFrame(ctx, {
      title: 'Breast feed · running',
      isDirty: () => ctx.stopped() && unsaved(),
      unsaved: () => unsaved(),
      discardText: 'Discard what you typed?',
    });
    const sink: { fail(e: unknown): void } = { fail: () => {} };

    // The entry is gone, deleted or stopped elsewhere: save the comment (queued first), then show the edit form.
    let switching = false;
    const switchToEdit = () => {
      if (switching || !writes.mounted()) return;
      switching = true;
      flushAll();
      void writes.queue.idle().then(() => toEdit());
    };
    const writes = createRunningWrites(ctx, {
      kind: 'feed',
      id,
      onConflict: switchToEdit,
      onValidation: (e) => sink.fail(e),
      onOther: (e) => sink.fail(e),
    });
    leaveWrites = () => writes.leave();

    const sideEl = h('p', { class: 'timer-side' });
    const elapsedEl = h('p', { class: 'timer-big' });
    const sidesEl = h('p', { class: 'muted' });
    const started = createStartedChange(ctx, {
      id,
      start: entry.start,
      zone: entry.startZone,
      homeZone,
      writes,
      // The start cannot move to or past the first side switch (F-04.26); the entry is read at the moment of the check.
      check: (at) => checkRunningFeedStart(at, entry.details.method === 'breast' && Array.isArray(entry.details.segments) ? entry.details.segments : []),
    });
    const overEl = h('p', { class: 'field-error', 'data-warning': '' }, 'Running over 24 h. Set the end time.');
    overEl.hidden = true;
    const switchBtn = h('button', { type: 'button', class: 'btn btn-action' });
    const stopBtn = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Stop');

    let endChoice: TimeChoice = { mode: 'now' };
    const ended = createTimeField(ctx, { label: 'Ended', zone: ctx.zone(), homeZone, initial: endChoice, onChange: (c) => (endChoice = c) });

    // ---- location and comment save as you go (design 5.3)
    const running = createRunningFields(ctx, { id, location: entry.location, comment: entry.comment, defaultLocation, zone: ctx.zone(), homeZone, frame, writes });
    const { fields } = running;
    sink.fail = running.fail;
    flushAll = (mode = 'leave') => [running.flush(mode)].filter((p): p is Promise<WriteOutcome<unknown>> => p !== undefined);
    unsaved = () => running.unsaved() || endChoice.mode !== 'now' || ended.holdsText() || started.unsaved();

    frame.body.append(sideEl, elapsedEl, sidesEl, started.el, switchBtn, ended.el, overEl, stopBtn, createRunningDelete(ctx, { id, deleted: 'Breast feed deleted', writes, flush: () => flushAll('retry'), frame, setLeaving: (v) => (leaving = v) }).el, fields.optionalEl); // Delete above the Optional group (N-01.5)
    root.append(frame.el);
    frame.errorByTap();

    // ---- display, from the stored UTC times only
    const paint = (now: number) => {
      const vm = buildTimerCard(entry, now);
      sideEl.textContent = vm.sides ? sideText(vm.sides.current) : '';
      elapsedEl.textContent = formatElapsed(vm.elapsedMs);
      sidesEl.textContent = vm.sides ? `Left ${formatElapsed(vm.sides.left)} · Right ${formatElapsed(vm.sides.right)}` : '';
      if (switchBtn.textContent !== (vm.switchLabel ?? '')) switchBtn.textContent = vm.switchLabel ?? '';
      started.paint(entry.start, entry.startZone);
      overEl.hidden = !vm.overLimit;
    };
    paint(ctx.now());
    if (buildTimerCard(entry, ctx.now()).overLimit) ended.el.querySelector('input')?.focus();

    // ---- actions. Each handler queues its write synchronously.
    let switchBusy = false;
    let busy = false; // a Stop is in flight
    switchBtn.addEventListener('click', () => {
      if (switchBusy || busy) return;
      switchBusy = true;
      switchBtn.disabled = true;
      frame.showError('');
      // The Switch offers its own Undo, as the Home card does (timeline.md 4.1, N-09).
      // Stamped at this tap, as Stop is, so a Stop tapped while the switch still waits is not before it (#137).
      const at = ctx.now();
      // The parent chose the side on the button: a feed already on it (switched in another tab) is left as it is.
      const target = buildTimerCard(entry, at).sides?.current === 'left' ? 'right' : 'left';
      void writes.run(async () => {
        const r = await ctx.entries.switchSideTo(id, target, at);
        if (r) return r;
        const stored = await ctx.entries.get(id);
        const now = stored ? runningFeed([stored]) : undefined;
        if (now && !leaving && writes.mounted()) {
          entry = now;
          paint(ctx.now());
        }
        return null;
      }).then((o) => {
        switchBusy = false;
        switchBtn.disabled = busy; // not while a Stop is in flight
        if (o.ok && o.value) offerUndo(ctx, o.value as WriteResult, { parts: [`Switched to ${sideText(target)}`] });
      });
    });

    const REFUSED = Symbol('refused');
    stopBtn.addEventListener('click', () => {
      if (busy) return;
      frame.showError('');
      ended.showError('');
      // Top to bottom. Nothing is stopped over a time or number the parent typed that would not be stored (#128).
      if (started.blockStop() || ended.focusInvalid(true)) {
        frame.repeatFieldError();
        return;
      }
      // A place typed without Use never blocks Stop and is never created: the stop's message says so (#129).
      const unused = fields.pendingPlace() ? '. New place not added (Use was not tapped).' : '';
      busy = true;
      stopBtn.disabled = true;
      switchBtn.disabled = true; // a Switch queued behind the Stop would hit a stopped entry (#40 item 4)
      // The end is the one on screen at this tap, and the box is locked until the stop is done or refused (#132).
      const tapped = endChoice.mode === 'now';
      const at = resolveTime(endChoice) ?? ctx.now();
      ended.setDisabled(true);
      const flushed = flushAll('retry'); // queued here, synchronously, before the stop
      const outcome = writes.run(
        async () => {
          const results = await Promise.all(flushed);
          // Never stop over lost input: this flush, and any input write since the last check (a blur's settle, a chip tap).
          const lost = writes.takeInputFailure();
          if (lost || results.some((r) => !r.ok)) return REFUSED;
          if (started.blockStop()) return REFUSED; // a start written ahead of this Stop may have failed
          // Read again: a start changed just before this tap may not have reached the screen yet (#132).
          const stored = (await ctx.entries.get(id)) ?? entry;
          // The current side may start ahead of this clock (the other phone's): the Stop tap then ends it at its start
          // (stopTimer does that); an end the parent chose is still refused before it.
          const segs = stored.kind === 'feed' && stored.details.method === 'breast' ? stored.details.segments : [];
          const side = segs[segs.length - 1]?.start ?? stored.start;
          const ahead = side > ctx.now();
          const issues = ahead && tapped ? [] : checkTime('end', at, ctx.now());
          if (!(ahead && tapped) && at < (ahead ? side : stored.start)) issues.push({ field: 'end', code: 'before-start' });
          if (issues.length > 0) {
            ended.showError(issueText(issues[0]!));
            return REFUSED;
          }
          return ctx.entries.stopTimer(id, at);
        },
        {
          onValidation: (e) => {
            const end = endIssue(e.issues);
            if (end) ended.showError(issueText(end));
            else sink.fail(e);
          },
        },
      );
      void outcome.then((o) => {
        if (!o.ok || o.value === REFUSED) {
          busy = false;
          stopBtn.disabled = false;
          ended.setDisabled(false);
          frame.repeatFieldError();
          switchBtn.disabled = switchBusy;
          return;
        }
        const stopped = o.value as WriteResult;
        const done: Entry = stopped.entry;
        leaving = true;
        writes.queue.close(); // only after a successful stop
        frame.release();
        const length = (done.end ?? done.start) - done.start;
        offerUndo(ctx, stopped, {
          parts: [`Breast feed stopped · ${formatElapsed(length)}${unused}`],
          action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: 'feed', id }), opensScreen: true },
        });
        ctx.nav.finish({ name: 'home' });
      });
    });

    // ---- the app goes away (iOS can close it without a blur): save the comment being typed
    const onPageHide = () => void flushAll();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushAll();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);

    stops.push(
      ctx.live.watch(
        () => ctx.entries.get(id, { includeDeleted: true }),
        (e) => {
          if (disposed || leaving) return;
          const now = e ? runningFeed([e]) : undefined;
          if (!now) {
            switchToEdit();
            return;
          }
          entry = now;
          paint(ctx.now());
          running.refresh(now);
        },
        () => {},
      ),
      ctx.ticker.onTick((n) => paint(n)),
      () => window.removeEventListener('pagehide', onPageHide),
      () => document.removeEventListener('visibilitychange', onVisibility),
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
    // `mounted` goes false BEFORE the final flush; the flush still runs, and a failure becomes the one late toast.
    leaveWrites();
    flushAll();
    for (const s of stops) s();
  };
}
