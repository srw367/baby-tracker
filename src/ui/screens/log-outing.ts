// Log an outing or a walk (design outings-and-growth.md 4.1, F-14): the chooser. A tap on either type starts a timer and
// opens the running screen; "Past outing…" opens the past form. A running outing is shown on top (Stop, Open) instead of
// the two types; there is no "Stop it and start new".
import type { OutingEntry, OutingType } from '../../domain/types';
import { ConflictError, ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createRunningBox } from '../components/running-box';
import type { Screen } from '../context';
import { h } from '../dom';
import { buildTimerInput, checkCommon, resolveLocation } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';
import { OUTING_TYPES, runningOuting } from '../view/outing-vm';
import { checkSleepStart } from '../view/sleep-vm';
import { resolveTime } from '../view/time-vm';
import { applyMakeDefault, LOAD_FAILED, SAVE_FAILED } from './log-diaper';

export const logOuting: Screen = (root, ctx) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  void (async () => {
    const [defaultLocation, homeZone, running0] = await Promise.all([
      ctx.settings.getDefaultLocation(),
      ctx.settings.getHomeZone(),
      ctx.entries.listRunning(),
    ]);
    if (disposed) return;
    let running: OutingEntry | undefined = runningOuting(running0);

    const fields = createEntryFields(ctx, { defaultLocation, zone: ctx.zone(), homeZone });
    const box = createRunningBox(ctx, 'outing');
    const frame = createFormFrame(ctx, { title: 'Outing', isDirty: () => fields.isDirty(), refusalShown: () => box.refused() });
    const actions = h('div', { class: 'actions' });
    frame.body.append(box.el, ...(fields.timeEl ? [fields.timeEl] : []), actions, fields.optionalEl);
    frame.errorAbove(actions);
    root.append(frame.el);

    let busy = false;
    let buttons: HTMLButtonElement[] = [];
    const setBusy = (v: boolean) => {
      busy = v;
      for (const b of buttons) b.disabled = v;
    };

    /** A start was refused: another one runs already (another tab). Its card takes the place of the two types. */
    let conflictShown = false;
    const showRunning = async () => {
      running = runningOuting(await ctx.entries.listRunning());
      if (disposed) return;
      box.paint(running, ctx.now());
      paintActions();
      if (!running) return frame.showError(SAVE_FAILED);
      conflictShown = true;
      frame.showError(`An outing is already running since ${formatClock(running.start, ctx.zone())}.`);
    };

    const start = async (type: OutingType) => {
      if (busy) return;
      setBusy(true);
      frame.showError('');
      let done = false;
      try {
        if (fields.blockOnInvalid()) return;
        const state = fields.state();
        const issues = [...checkCommon(state, ctx.now()), ...checkSleepStart(resolveTime(state.time), ctx.now(), 'too-old-outing')];
        fields.showIssues(issues);
        if (issues.length > 0) return;
        const location = await resolveLocation(state.location.choice, ctx.settings);
        const { entry } = await ctx.entries.startOuting(type, buildTimerInput(state, location));
        done = true;
        frame.release();
        try {
          await applyMakeDefault(ctx, state, location);
        } catch {
          // the outing is running; the default stays as it was
        }
        if (!disposed) ctx.nav.go({ name: 'log', kind: 'outing', id: entry.id });
      } catch (e) {
        if (e instanceof ConflictError) await showRunning().catch(() => frame.showError(SAVE_FAILED));
        else if (e instanceof ValidationError) {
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
    function paintActions(): void {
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
        for (const [type, label] of OUTING_TYPES) add(label, 'btn btn-primary btn-action', () => void start(type));
      }
      add('Past outing…', 'btn', () => (fields.isDirty() ? ctx.nav.go : ctx.nav.finish)({ name: 'log', kind: 'outing', variant: 'past' })).dataset.nav = '';
      actions.replaceChildren(...buttons);
    }

    box.paint(running, ctx.now());
    paintActions();
    box.opened();
    const stopRunWatch = ctx.live.watch(
      () => ctx.entries.listRunning(),
      (v) => {
        running = runningOuting(v);
        box.paint(running, ctx.now());
        paintActions();
        // The message about the running one goes with it.
        if (!running && conflictShown) {
          conflictShown = false;
          frame.showError('');
        }
      },
      () => {},
    );
    const stopTick = ctx.ticker.onTick((n) => box.paint(running, n));

    cleanup = () => {
      stopRunWatch();
      stopTick();
      box.dispose();
      fields.dispose();
      frame.release();
    };
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })().catch(() => {
    if (!disposed) root.append(h('p', { class: 'field-error', role: 'alert' }, LOAD_FAILED));
  });
  return () => {
    disposed = true;
    cleanup();
  };
};
