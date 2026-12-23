// Log a bottle (#7, design 6.3): a point in time with a required amount and a milk type. No timer.
import { ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createStepper } from '../components/stepper';
import type { Screen } from '../context';
import { offerUndo } from '../undo';
import { h } from '../dom';
import { buildBottleInput, checkBottle, parseAmount, prefillBottle, stepAmount, volumeInput } from '../view/bottle-vm';
import type { Milk } from '../view/bottle-vm';
import { checkCommon, resolveLocation } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';
import { applyMakeDefault, LOAD_FAILED, SAVE_FAILED } from './log-diaper';

const MILKS: readonly Milk[] = ['breast_milk', 'formula'];
export const MILK_LABEL: Record<Milk, string> = { breast_milk: 'Breast milk', formula: 'Formula' };

export const logBottle: Screen = (root, ctx) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  void (async () => {
    const [defaultLocation, homeZone, units, last] = await Promise.all([
      ctx.settings.getDefaultLocation(),
      ctx.settings.getHomeZone(),
      ctx.settings.getUnits(),
      ctx.entries.latestBottle(),
    ]);
    if (disposed) return;
    const vol = volumeInput(units);
    const initial = prefillBottle(last, vol.unit);
    let milk: Milk | null = initial.milk;

    const fields = createEntryFields(ctx, { defaultLocation, zone: ctx.zone(), homeZone });
    const amount = createStepper({
      label: `Amount (${vol.unit})`,
      inputmode: 'decimal',
      unit: vol.unit,
      initial: initial.amountText,
      step: (text, dir) => stepAmount(text, dir, vol.unit),
      onChange: () => {},
    });
    const frame = createFormFrame(ctx, {
      title: 'Bottle',
      isDirty: () => fields.isDirty() || amount.value() !== initial.amountText || milk !== initial.milk,
    });

    const milkError = h('p', { class: 'field-error', role: 'alert' });
    milkError.hidden = true;
    const toggles = MILKS.map((m) => ({ m, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(m === milk) }, MILK_LABEL[m]) }));
    for (const { m, b } of toggles) {
      b.addEventListener('click', () => {
        milk = m;
        milkError.hidden = true;
        for (const t of toggles) t.b.setAttribute('aria-pressed', String(t.m === milk));
      });
    }
    const save = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Save');
    const actions = h('div', { class: 'actions' }, save);
    frame.body.append(
      ...(fields.timeEl ? [fields.timeEl] : []),
      h('div', { class: 'field', role: 'group', 'aria-label': 'Amount' }, h('div', { class: 'field-label' }, 'Amount'), amount.el),
      h('div', { class: 'field', role: 'group', 'aria-label': 'Milk' }, h('div', { class: 'field-label' }, 'Milk'), h('div', { class: 'chips' }, ...toggles.map((t) => t.b)), milkError),
      actions,
      fields.optionalEl,
    );
    root.append(frame.el);
    frame.errorAbove(actions);

    const showBottleIssues = (issues: { field: string; code: string }[]) => {
      const a = issues.find((i) => i.field.startsWith('details.amount'));
      const m = issues.find((i) => i.field === 'details.milk');
      amount.showError(a ? issueText(a, { unit: vol.unit }) : '');
      milkError.textContent = m ? issueText(m) : '';
      milkError.hidden = !m;
    };

    let busy = false;
    save.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      save.disabled = true;
      frame.showError('');
      let saved = false;
      void (async () => {
        try {
          if (fields.blockOnInvalid()) return;
          const state = fields.state();
          const issues = [...checkBottle({ milk, amountText: amount.value() }, vol.unit), ...checkCommon(state, ctx.now())];
          showBottleIssues(issues);
          const rest = fields.showIssues(issues);
          if (issues.length > 0) {
            const other = rest.find((i) => !i.field.startsWith('details.'));
            if (other) frame.showError(issueText(other));
            return;
          }
          const parsed = parseAmount(amount.value(), vol.unit);
          if (!('value' in parsed) || milk === null) return;
          const loc = await resolveLocation(state.location.choice, ctx.settings);
          const { entry, undo } = await ctx.entries.create(buildBottleInput({ milk, amount: { value: parsed.value, unit: vol.unit } }, state, loc));
          saved = true;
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
            showBottleIssues(e.issues);
            const other = fields.showIssues(e.issues).find((i) => !i.field.startsWith('details.'));
            if (other) frame.showError(issueText(other));
          } else frame.showError(SAVE_FAILED);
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
