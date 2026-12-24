// Log a feed (#7, design 6.2, 6.3): the chooser. Left and Right start a timer, "Repeat last bottle" saves at once,
// "Bottle..." and "Past feed..." open their forms. A running breast feed is shown on top instead of Left and Right.
import type { Entry, FeedEntry, Side } from '../../domain/types';
import { ConflictError, ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createConflictBar } from '../components/conflict-bar';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createTimerCard } from '../components/timer-card';
import type { TimerCard } from '../components/timer-card';
import type { Screen } from '../context';
import { offerUndo } from '../undo';
import { h } from '../dom';
import { buildRepeatBottleInput, repeatBottleLabel } from '../view/bottle-vm';
import { buildTimerInput, checkCommon, resolveLocation } from '../view/entry-form-vm';
import type { FormState } from '../view/entry-form-vm';
import { checkTimerStart } from '../view/feed-vm';
import { issueText } from '../view/issue-text';
import { resolveTime } from '../view/time-vm';
import { isUsableTimer, sideText } from '../view/timer-vm';
import { applyMakeDefault, LOAD_FAILED, SAVE_FAILED } from './log-diaper';

export const runningFeed = (list: Entry[]): FeedEntry | undefined =>
  list.find((e): e is FeedEntry => isUsableTimer(e) && e.kind === 'feed' && e.details.method === 'breast');

export const logFeed: Screen = (root, ctx) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  void (async () => {
    const [defaultLocation, homeZone, running0, bottle0] = await Promise.all([
      ctx.settings.getDefaultLocation(),
      ctx.settings.getHomeZone(),
      ctx.entries.listRunning(),
      ctx.entries.latestBottle(),
    ]);
    if (disposed) return;
    let running = runningFeed(running0);
    let lastBottle = bottle0;

    const fields = createEntryFields(ctx, { defaultLocation, zone: ctx.zone(), homeZone });
    const frame = createFormFrame(ctx, { title: 'Feed', isDirty: () => fields.isDirty(), refusalShown: () => card?.refused() ?? false });
    const runningBox = h('div', { class: 'running-box' });
    const actions = h('div', { class: 'actions' });
    const sidePair = h('div', { class: 'btn-pair' });
    const formPair = h('div', { class: 'btn-pair' });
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

    // ---- the running feed on top
    let card: TimerCard | undefined;
    let painted = false; // a card drawn after the first paint comes up on a screen in use (#137)
    let shownId: string | undefined;
    const dropCard = () => {
      card?.dispose();
      card = undefined;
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
      const open = h('button', { type: 'button', class: 'btn', 'data-nav': '' }, 'Open');
      card = createTimerCard(ctx, running, now, arrived, open, ctx.stopped);
      const id = running.id;
      open.addEventListener('click', () => ctx.nav.go({ name: 'log', kind: 'feed', id }));
      runningBox.replaceChildren(card.el, open);
    };

    // ---- the action buttons
    /** The form as it is at the tap, or nothing (the reason shown) when it cannot start a timer. */
    const readForm = (): FormState | undefined => {
      if (fields.blockOnInvalid()) return undefined;
      const state = fields.state();
      const issues = [...checkCommon(state, ctx.now()), ...checkTimerStart(resolveTime(state.time), ctx.now())];
      fields.showIssues(issues);
      return issues.length > 0 ? undefined : state;
    };

    /** `changed`: the timer the parent was shown is no longer the one running, so the one that runs now is shown (#137). */
    const showConflict = async (side: Side, changed = false) => {
      const old = runningFeed(await ctx.entries.listRunning());
      const since = old ? ` since ${formatClock(old.start, ctx.zone())}` : '';
      if (disposed) return;
      const open = () => {
        if (old) ctx.nav.go({ name: 'log', kind: 'feed', id: old.id });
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
            const now = runningFeed(await ctx.entries.listRunning());
            return now !== undefined && now.id !== old?.id;
          };
          try {
            if (await unseen()) {
              await showConflict(side, true);
              return;
            }
            const loc = await resolveLocation(state.location.choice, ctx.settings);
            const input = buildTimerInput(state, loc);
            // Only while it still runs: a second tap after a failed start finds it stopped already (#132).
            if (old && (await ctx.entries.listRunning()).some((e) => e.id === old.id)) await ctx.entries.stopTimer(old.id);
            const { entry } = await ctx.entries.startBreastFeed(side, input);
            frame.release();
            try {
              await applyMakeDefault(ctx, state, loc);
            } catch {
              // the feed is running; the default stays as it was
            }
            if (!disposed) ctx.nav.go({ name: 'log', kind: 'feed', id: entry.id });
          } catch (e) {
            // Another tab changed the timers between the check and the write.
            if (e instanceof ConflictError && (await unseen().catch(() => false))) {
              await showConflict(side, true).catch(() => frame.showError(SAVE_FAILED));
              return;
            }
            replace.disabled = false;
            frame.showError(SAVE_FAILED);
          }
        })();
      };
      bar.show(`${changed ? 'A different' : 'A'} feed is already running${since}.`, open, startOver);
    };

    const start = async (side: Side) => {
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
          id = (await ctx.entries.startBreastFeed(side, input)).entry.id;
        } catch (e) {
          if (e instanceof ConflictError) {
            await showConflict(side);
            return;
          }
          throw e;
        }
        done = true;
        frame.release();
        try {
          await applyMakeDefault(ctx, state, loc);
        } catch {
          // the feed is running; the default stays as it was
        }
        if (!disposed) ctx.nav.go({ name: 'log', kind: 'feed', id });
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

    const repeat = async (last: FeedEntry) => {
      if (busy) return;
      setBusy(true);
      frame.showError('');
      let done = false;
      try {
        if (fields.blockOnInvalid()) return;
        const state = fields.state();
        const issues = checkCommon(state, ctx.now());
        if (issues.length > 0) {
          fields.showIssues(issues);
          return;
        }
        fields.showIssues([]);
        const loc = await resolveLocation(state.location.choice, ctx.settings);
        const { entry, undo } = await ctx.entries.create(buildRepeatBottleInput(last, state, loc));
        done = true;
        frame.release();
        let note = '';
        try {
          await applyMakeDefault(ctx, state, loc);
        } catch {
          note = ". Couldn't set the default place.";
        }
        offerUndo(ctx, { entry, undo }, {
          parts: [`Bottle logged · ${formatClock(entry.start, ctx.zone())}${note}`],
          action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: 'feed', id: entry.id }), opensScreen: true },
        });
        ctx.nav.finish({ name: 'home' });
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

    let sig = '';
    const paintActions = () => {
      const next = `${running?.id ?? ''}|${lastBottle?.id ?? ''}|${lastBottle?.updatedAt ?? ''}`;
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
      // Left | Right share one row (#34), Left always in the left column; Bottle... | Past feed... share another.
      const sides: HTMLButtonElement[] = [];
      if (!running) {
        for (const side of ['left', 'right'] as const) sides.push(add(sideText(side), 'btn btn-primary btn-action', () => void start(side)));
      }
      sidePair.replaceChildren(...sides);
      sidePair.hidden = sides.length === 0;
      const last = lastBottle;
      const repeatBtn = last ? add(repeatBottleLabel(last), 'btn btn-primary btn-action', () => void repeat(last)) : undefined;
      const forms = [
        add('Bottle…', 'btn', () => (fields.isDirty() ? ctx.nav.go : ctx.nav.finish)({ name: 'log', kind: 'feed', variant: 'bottle' })),
        add('Past feed…', 'btn', () => (fields.isDirty() ? ctx.nav.go : ctx.nav.finish)({ name: 'log', kind: 'feed', variant: 'past' })),
      ];
      for (const b of forms) b.dataset.nav = '';
      formPair.replaceChildren(...forms);
      actions.replaceChildren(sidePair, ...(repeatBtn ? [repeatBtn] : []), formPair);
    };

    paintRunning(ctx.now());
    painted = true;
    paintActions();
    (card as TimerCard | undefined)?.opened(); // drawn, so where it lies is known (#141)
    const stopRunWatch = ctx.live.watch(
      () => ctx.entries.listRunning(),
      (v) => {
        running = runningFeed(v);
        paintRunning(ctx.now());
        paintActions();
      },
      () => {},
    );
    const stopBottleWatch = ctx.live.watch(
      () => ctx.entries.latestBottle(),
      (v) => {
        lastBottle = v;
        paintActions();
      },
      () => {},
    );
    const stopTick = ctx.ticker.onTick((n) => paintRunning(n));

    cleanup = () => {
      stopRunWatch();
      stopBottleWatch();
      stopTick();
      bar.hide();
      dropCard();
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
