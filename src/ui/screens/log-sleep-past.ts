// Log a past sleep (#8, design 6.4): type, start, end (default Now), put-down rating, time to put down, place and
// comment, then Save. The start is required: the field stays on "Now" and the form asks for it until a time is set.
import { ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createRatingField } from '../components/rating';
import { createStepper } from '../components/stepper';
import { createTimeField } from '../components/time-field';
import type { Screen } from '../context';
import { offerUndo } from '../undo';
import { h } from '../dom';
import { checkCommon, resolveLocation } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';
import { buildPastSleepInput, checkPastSleep, parseSettle, stepSettle } from '../view/sleep-vm';
import type { Rating, SleepType } from '../view/sleep-vm';
import { resolveTime } from '../view/time-vm';
import type { TimeChoice } from '../view/time-vm';
import { applyMakeDefault, LOAD_FAILED, SAVE_FAILED } from './log-diaper';
import { sleepTypeText } from './log-sleep';

export const logSleepPast: Screen = (root, ctx) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  void (async () => {
    const [defaultLocation, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
    if (disposed) return;

    let type: SleepType | null = null;
    let startChoice: TimeChoice = { mode: 'now' };
    let endChoice: TimeChoice = { mode: 'now' };
    let rating: Rating | null = null;
    let touched = false;

    let settleMinutes: number | null = null;
    let settleText = '';
    const settleBox = createStepper({
      label: 'Time to put down',
      inputmode: 'numeric',
      unit: 'min',
      initial: '',
      step: stepSettle,
      onChange: (t) => {
        settleText = t;
        touched = true;
        const r = parseSettle(t);
        settleBox.showError('issue' in r ? issueText(r.issue) : '');
        if ('minutes' in r) settleMinutes = r.minutes;
      },
    });

    // Time to put down is optional (F-17), so it sits in the Optional group, above Location (#34).
    const fields = createEntryFields(ctx, {
      defaultLocation,
      zone: ctx.zone(),
      homeZone,
      showTime: false,
      optionalBefore: [
        h('div', { class: 'field', role: 'group', 'aria-label': 'Time to put down (optional)' }, h('div', { class: 'field-label' }, 'Time to put down (optional)'), settleBox.el),
      ],
    });
    const frame = createFormFrame(ctx, { title: 'Past sleep', isDirty: () => touched || fields.isDirty() || start.holdsText() || end.holdsText() });

    const typeError = h('p', { class: 'field-error', role: 'alert' });
    typeError.hidden = true;
    const typeButtons = (['nap', 'night'] as const).map((t) => ({ t, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, sleepTypeText(t)) }));
    const ratingField = createRatingField({
      type: null,
      rating: null,
      skipped: false,
      onRate: (r) => {
        rating = r;
        touched = true;
      },
    });
    for (const { t, b } of typeButtons) {
      b.addEventListener('click', () => {
        type = t;
        touched = true;
        typeError.hidden = true;
        for (const x of typeButtons) x.b.setAttribute('aria-pressed', String(x.t === type));
        ratingField.setType(type);
      });
    }

    const start = createTimeField(ctx, {
      label: 'Start',
      zone: ctx.zone(),
      homeZone,
      initial: startChoice,
      onChange: (c) => {
        startChoice = c;
        touched = true;
      },
    });
    const end = createTimeField(ctx, {
      label: 'End',
      zone: ctx.zone(),
      homeZone,
      initial: endChoice,
      onChange: (c) => {
        endChoice = c;
        touched = true;
      },
    });

    const save = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Save');
    const actions = h('div', { class: 'actions' }, save);
    frame.body.append(
      start.el,
      end.el,
      h('div', { class: 'field', role: 'group', 'aria-label': 'Sleep type' }, h('div', { class: 'chips' }, ...typeButtons.map((x) => x.b)), typeError),
      ratingField.el,
      actions,
      fields.optionalEl,
    );
    root.append(frame.el);
    frame.errorAbove(actions);

    const show = (issues: Array<{ field: string; code: string }>) => {
      const by = (f: string) => issues.find((i) => i.field === f);
      const msg = (f: string) => {
        const i = by(f);
        return i ? issueText(i) : '';
      };
      typeError.textContent = msg('details.type');
      typeError.hidden = !by('details.type');
      start.showError(msg('start'));
      end.showError(msg('end'));
      const s = issues.find((i) => i.field === 'details.settleMinutes');
      settleBox.showError(s ? issueText(s) : '');
      const rest = fields.showIssues(issues).filter((i) => !['details.type', 'details.settleMinutes', 'end'].includes(i.field));
      if (rest[0]) frame.showError(issueText(rest[0]));
    };

    let busy = false;
    save.addEventListener('click', () => {
      if (busy) return;
      frame.showError('');
      if (start.focusInvalid(true) || end.focusInvalid(true) || fields.blockOnInvalid()) {
        frame.repeatFieldError();
        return;
      }
      busy = true;
      save.disabled = true;
      let saved = false;
      void (async () => {
        try {
          const state = { ...fields.state(), time: startChoice };
          const now = ctx.now();
          const issues = [
            ...checkCommon({ ...state, time: { mode: 'now' } }, now),
            ...checkPastSleep({ type, start: resolveTime(startChoice), end: resolveTime(endChoice) }, now),
          ];
          const settle = parseSettle(settleText);
          if ('issue' in settle) issues.push(settle.issue);
          if (issues.length > 0) {
            show(issues);
            return;
          }
          show([]);
          const loc = await resolveLocation(state.location.choice, ctx.settings);
          const { entry, undo } = await ctx.entries.create(
            buildPastSleepInput({ type: type as SleepType, rating, settleMinutes: settleMinutes }, state, endChoice, now, loc),
          );
          saved = true;
          frame.release();
          let note = '';
          try {
            await applyMakeDefault(ctx, state, loc);
          } catch {
            note = ". Couldn't set the default place.";
          }
          offerUndo(ctx, { entry, undo }, {
            parts: [`Sleep logged · ${formatClock(entry.start, ctx.zone())}${note}`],
            action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: 'sleep', id: entry.id }), opensScreen: true },
          });
          ctx.nav.finish({ name: 'home' });
        } catch (e) {
          if (e instanceof ValidationError) show(e.issues);
          else frame.showError(SAVE_FAILED);
        } finally {
          if (!saved) {
            frame.repeatFieldError();
            busy = false;
            save.disabled = false;
          }
        }
      })();
    });

    cleanup = () => {
      start.dispose();
      end.dispose();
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
