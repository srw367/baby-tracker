// Log a sleep (#8, design 6.4): the chooser. Nap and Night start a timer and open the running screen; "Past sleep..."
// opens the past form. A running sleep is shown on top (Stop, Open) instead of Nap and Night.
import type { Entry, SleepEntry } from '../../domain/types';
import { ConflictError, ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createConflictBar } from '../components/conflict-bar';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createTimerCard } from '../components/timer-card';
import type { TimerCard } from '../components/timer-card';
import { BURST_WAIT_MS, waitToBeRead } from '../components/wait-to-read';
import type { Wait } from '../components/wait-to-read';
import type { Screen } from '../context';
import { h } from '../dom';
import { buildTimerInput, checkCommon, resolveLocation } from '../view/entry-form-vm';
import type { FormState } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';
import { checkSleepStart } from '../view/sleep-vm';
import type { SleepType } from '../view/sleep-vm';
import { resolveTime } from '../view/time-vm';
import { isUsableTimer } from '../view/timer-vm';
import { applyMakeDefault, SAVE_FAILED } from './log-diaper';

export const runningSleep = (list: Entry[]): SleepEntry | undefined =>
  list.find((e): e is SleepEntry => isUsableTimer(e) && e.kind === 'sleep');

const TYPE_TEXT: Record<SleepType, string> = { nap: 'Nap', night: 'Night' };
export const sleepTypeText = (t: SleepType): string => TYPE_TEXT[t];
export const newSleepDetails = (type: SleepType) => ({ type, rating: null, settleMinutes: null });

export const logSleep: Screen = (root, ctx) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  void (async () => {
    const [defaultLocation, homeZone, running0] = await Promise.all([
      ctx.settings.getDefaultLocation(),
      ctx.settings.getHomeZone(),
      ctx.entries.listRunning(),
    ]);
    if (disposed) return;
    let running = runningSleep(running0);

    const fields = createEntryFields(ctx, { defaultLocation, zone: ctx.zone(), homeZone });
    const frame = createFormFrame(ctx, { title: 'Sleep', isDirty: () => fields.isDirty() });
    const runningBox = h('div', { class: 'running-box' });
    const actions = h('div', { class: 'actions' });
    const bar = createConflictBar();
    frame.body.append(runningBox, ...(fields.timeEl ? [fields.timeEl] : []), bar.el, actions, fields.optionalEl);
    frame.errorAbove(actions);
    root.append(frame.el);

    let busy = false;
    let buttons: HTMLButtonElement[] = [];
    const setBusy = (v: boolean) => {
      busy = v;
      for (const b of buttons) b.disabled = v;
    };

    // ---- the running sleep on top
    let card: TimerCard | undefined;
    let openWait: Wait | undefined;
    let painted = false; // a card drawn after the first paint comes up on a screen in use (#137)
    let shownId: string | undefined;
    const dropCard = () => {
      card?.dispose();
      openWait?.dispose();
      card = openWait = undefined;
    };
    const paintRunning = (now: number) => {
      if (!running) {
        runningBox.replaceChildren();
        dropCard();
        shownId = undefined;
        return;
      }
      if (card && card.update(running, now)) return;
      // Another timer than the one on screen; or this one's card was still waiting to be read.
      const arrived = painted && (running.id !== shownId || card?.waiting() === true);
      dropCard();
      shownId = running.id;
      card = createTimerCard(ctx, running, now, arrived);
      const open = h('button', { type: 'button', class: 'btn' }, 'Open');
      if (arrived) openWait = waitToBeRead(open, BURST_WAIT_MS);
      const id = running.id;
      open.addEventListener('click', () => ctx.nav.go({ name: 'log', kind: 'sleep', id }));
      runningBox.replaceChildren(card.el, open);
    };

    // ---- a sleep is already running (a stale screen): offer Open it / Stop it and start new
    /** The form as it is at the tap, or nothing (the reason shown) when it cannot start a timer. */
    const readForm = (): FormState | undefined => {
      if (fields.blockOnInvalid()) return undefined;
      const state = fields.state();
      const issues = [...checkCommon(state, ctx.now()), ...checkSleepStart(resolveTime(state.time), ctx.now())];
      fields.showIssues(issues);
      return issues.length > 0 ? undefined : state;
    };

    /** `changed`: the timer the parent was shown is no longer the one running, so the one that runs now is shown (#137). */
    const showConflict = async (type: SleepType, changed = false) => {
      const old = runningSleep(await ctx.entries.listRunning());
      const since = old ? ` since ${formatClock(old.start, ctx.zone())}` : '';
      if (disposed) return;
      const open = () => {
        if (old) ctx.nav.go({ name: 'log', kind: 'sleep', id: old.id });
        else bar.hide();
      };
      const startOver = (replace: HTMLButtonElement) => {
        frame.showError('');
        // Read again: the place, time and comment may have changed since the tap that found the other one (#129).
        const state = readForm();
        if (!state) {
          frame.repeatFieldError();
          return;
        }
        replace.disabled = true;
        void (async () => {
          // The timer running now, when it is not the one in this bar: it is never stopped before the parent has seen it.
          const unseen = async () => {
            const now = runningSleep(await ctx.entries.listRunning());
            return now !== undefined && now.id !== old?.id;
          };
          try {
            if (await unseen()) {
              await showConflict(type, true);
              return;
            }
            const loc = await resolveLocation(state.location.choice, ctx.settings);
            const input = buildTimerInput(state, loc);
            // Only while it still runs: a second tap after a failed start finds it stopped already (#132).
            if (old && (await ctx.entries.listRunning()).some((e) => e.id === old.id)) await ctx.entries.stopTimer(old.id);
            const { entry } = await ctx.entries.startSleep(newSleepDetails(type), input);
            frame.release();
            try {
              await applyMakeDefault(ctx, state, loc);
            } catch {
              // the sleep is running; the default stays as it was
            }
            if (!disposed) ctx.nav.go({ name: 'log', kind: 'sleep', id: entry.id });
          } catch (e) {
            // Another tab changed the timers between the check and the write.
            if (e instanceof ConflictError && (await unseen().catch(() => false))) {
              await showConflict(type, true).catch(() => frame.showError(SAVE_FAILED));
              return;
            }
            replace.disabled = false;
            frame.showError(SAVE_FAILED);
          }
        })();
      };
      bar.show(`${changed ? 'A different' : 'A'} sleep is already running${since}.`, open, startOver);
    };

    const start = async (type: SleepType) => {
      if (busy) return;
      setBusy(true);
      frame.showError('');
      bar.hide();
      let done = false;
      try {
        const state = readForm();
        if (!state) return;
        const loc = await resolveLocation(state.location.choice, ctx.settings);
        const input = buildTimerInput(state, loc);
        let id: string;
        try {
          id = (await ctx.entries.startSleep(newSleepDetails(type), input)).entry.id;
        } catch (e) {
          if (e instanceof ConflictError) {
            await showConflict(type);
            return;
          }
          throw e;
        }
        done = true;
        frame.release();
        try {
          await applyMakeDefault(ctx, state, loc);
        } catch {
          // the sleep is running; the default stays as it was
        }
        if (!disposed) ctx.nav.go({ name: 'log', kind: 'sleep', id });
      } catch (e) {
        if (e instanceof ValidationError) {
          const rest = fields.showIssues(e.issues);
          if (rest[0]) frame.showError(issueText(rest[0]));
        } else frame.showError(SAVE_FAILED);
      } finally {
        if (!done) {
          frame.repeatFieldError();
          setBusy(false);
        }
      }
    };

    let sig: string | undefined;
    const paintActions = () => {
      const next = running?.id ?? '';
      if (next === sig) return;
      sig = next;
      buttons = [];
      const add = (label: string, cls: string, onClick: () => void) => {
        const b = h('button', { type: 'button', class: cls }, label);
        b.addEventListener('click', onClick);
        b.disabled = busy;
        buttons.push(b);
        return b;
      };
      if (!running) {
        for (const type of ['nap', 'night'] as const) add(TYPE_TEXT[type], 'btn btn-primary btn-action', () => void start(type));
      }
      add('Past sleep…', 'btn', () => (fields.isDirty() ? ctx.nav.go : ctx.nav.finish)({ name: 'log', kind: 'sleep', variant: 'past' }));
      actions.replaceChildren(...buttons);
    };

    paintRunning(ctx.now());
    painted = true;
    paintActions();
    const stopRunWatch = ctx.live.watch(
      () => ctx.entries.listRunning(),
      (v) => {
        running = runningSleep(v);
        paintRunning(ctx.now());
        paintActions();
      },
      () => {},
    );
    const stopTick = ctx.ticker.onTick((n) => paintRunning(n));

    cleanup = () => {
      stopRunWatch();
      stopTick();
      bar.hide();
      dropCard();
      fields.dispose();
      frame.release();
    };
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })().catch(() => {
    if (!disposed) root.append(h('p', { class: 'field-error', role: 'alert' }, SAVE_FAILED));
  });
  return () => {
    disposed = true;
    cleanup();
  };
};
