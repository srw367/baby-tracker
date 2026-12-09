// The running breast feed (#7, design 5.3, 6.2, 6.5): the screen behind `#/log/feed/<id>` while the timer runs.
// Every control saves at once, so Back leaves without asking. Elapsed and per-side times are computed on every tick
// from the stored UTC times (F-04, D-10). Any other state of that entry (stopped, deleted, missing) shows the edit screen.
import type { FeedEntry, LocationRef } from '../../domain/types';
import { normalizeComment } from '../../domain/text';
import { ConflictError, ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createTimeField } from '../components/time-field';
import type { Screen } from '../context';
import { formatElapsed, h } from '../dom';
import { choiceFromRef, resolveLocation } from '../view/entry-form-vm';
import type { FormState } from '../view/entry-form-vm';
import { endIssue } from '../view/feed-vm';
import { issueText } from '../view/issue-text';
import { checkTime, resolveTime } from '../view/time-vm';
import type { TimeChoice } from '../view/time-vm';
import { buildTimerCard, sideText } from '../view/timer-vm';
import { runningFeed } from './log-feed';
import { applyMakeDefault, SAVE_FAILED } from './log-diaper';
import { logEdit } from './log-edit';

/** Dispatcher for `#/log/feed/<id>`: a running breast feed gets the running screen, anything else the edit screen. */
export const logFeedEntry: Screen = (root, ctx, route) => {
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
  let flush: () => void = () => {};

  void (async () => {
    const [defaultLocation, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
    if (disposed) return;

    const initial: FormState = {
      time: { mode: 'now' },
      location: { choice: choiceFromRef(entry.location), makeDefault: false },
      comment: entry.comment,
    };
    let savedLocation: LocationRef = entry.location;
    let savedComment = entry.comment;
    let lastLocationKey = JSON.stringify(initial.location);
    let defaultApplied = false;

    const frame = createFormFrame(ctx, { title: 'Breast feed · running', isDirty: () => false });
    const sideEl = h('p', { class: 'timer-side' });
    const elapsedEl = h('p', { class: 'timer-big' });
    const sidesEl = h('p', { class: 'muted' });
    const startedEl = h('p', { class: 'muted' }, `Started ${formatClock(entry.start, entry.startZone)}`);
    const overEl = h('p', { class: 'field-error' }, 'Running over 24 h. Set the end time.');
    overEl.hidden = true;
    const switchBtn = h('button', { type: 'button', class: 'btn btn-action' });
    const stopBtn = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Stop');

    let endChoice: TimeChoice = { mode: 'now' };
    const ended = createTimeField(ctx, { label: 'Ended', zone: ctx.zone(), homeZone, initial: endChoice, onChange: (c) => (endChoice = c) });

    // ---- location and comment save as you go (design 5.3)
    const fail = (e: unknown) => {
      if (e instanceof ValidationError) {
        const rest = fields.showIssues(e.issues);
        if (rest[0]) frame.showError(issueText(rest[0]));
      } else frame.showError(SAVE_FAILED);
    };
    const saveComment = async () => {
      const c = normalizeComment(fields.state().comment);
      if (c === savedComment) return;
      try {
        await ctx.entries.update(id, { comment: c });
        savedComment = c;
        fields.showIssues([]);
      } catch (e) {
        fail(e);
      }
    };
    const syncLocation = async () => {
      const st = fields.state();
      const key = JSON.stringify(st.location);
      if (key === lastLocationKey) return;
      lastLocationKey = key;
      try {
        const loc = await resolveLocation(st.location.choice, ctx.settings);
        if (loc.placeId !== savedLocation.placeId || loc.name !== savedLocation.name) {
          await ctx.entries.update(id, { location: loc });
          savedLocation = loc;
        }
        if (st.location.makeDefault && !defaultApplied) {
          defaultApplied = true;
          await applyMakeDefault(ctx, st, loc);
        } else if (!st.location.makeDefault) defaultApplied = false;
      } catch (e) {
        fail(e);
      }
    };
    const fields = createEntryFields(ctx, { defaultLocation, zone: ctx.zone(), homeZone, initial, showTime: false, onChange: () => void syncLocation() });
    fields.el.addEventListener('focusout', () => void saveComment());
    flush = () => void saveComment();

    frame.body.append(sideEl, elapsedEl, sidesEl, startedEl, switchBtn, ended.el, overEl, stopBtn, fields.el);
    root.append(frame.el);

    // ---- display, from the stored UTC times only
    const paint = (now: number) => {
      const vm = buildTimerCard(entry, now);
      sideEl.textContent = vm.sides ? sideText(vm.sides.current) : '';
      elapsedEl.textContent = formatElapsed(vm.elapsedMs);
      sidesEl.textContent = vm.sides ? `Left ${formatElapsed(vm.sides.left)} · Right ${formatElapsed(vm.sides.right)}` : '';
      if (switchBtn.textContent !== (vm.switchLabel ?? '')) switchBtn.textContent = vm.switchLabel ?? '';
      overEl.hidden = !vm.overLimit;
    };
    paint(ctx.now());
    if (buildTimerCard(entry, ctx.now()).overLimit) ended.el.querySelector('input')?.focus();

    // ---- actions
    let busy = false;
    const setBusy = (v: boolean) => {
      busy = v;
      switchBtn.disabled = v;
      stopBtn.disabled = v;
    };
    switchBtn.addEventListener('click', () => {
      if (busy) return;
      setBusy(true);
      frame.showError('');
      void (async () => {
        try {
          await ctx.entries.switchSide(id);
        } catch (e) {
          if (e instanceof ConflictError) toEdit();
          else fail(e);
        } finally {
          setBusy(false);
        }
      })();
    });
    stopBtn.addEventListener('click', () => {
      if (busy) return;
      setBusy(true);
      frame.showError('');
      ended.showError('');
      void (async () => {
        let stopped = false;
        try {
          const at = resolveTime(endChoice);
          const now = ctx.now();
          const issues = checkTime('end', at, now);
          if (at !== undefined && at < entry.start) issues.push({ field: 'end', code: 'before-start' });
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
            parts: [`Breast feed stopped · ${formatElapsed(length)}`],
            action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: 'feed', id }) },
          });
          ctx.nav.go({ name: 'home' });
        } catch (e) {
          if (e instanceof ConflictError) toEdit();
          else if (e instanceof ValidationError && endIssue(e.issues)) ended.showError(issueText(endIssue(e.issues)!));
          else fail(e);
        } finally {
          if (!stopped) setBusy(false);
        }
      })();
    });

    stops.push(
      ctx.live.watch(
        () => ctx.entries.get(id, { includeDeleted: true }),
        (e) => {
          if (disposed || leaving) return;
          const running = e ? runningFeed([e]) : undefined;
          if (!running) {
            toEdit();
            return;
          }
          entry = running;
          paint(ctx.now());
        },
        () => {},
      ),
      ctx.ticker.onTick((n) => paint(n)),
      () => ended.dispose(),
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
