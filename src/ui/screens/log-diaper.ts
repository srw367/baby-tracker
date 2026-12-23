// Log a diaper (#6, design 6.1): the shared fields, then Wet / Dirty / Both. A choice button saves.
import type { LocationRef } from '../../domain/types';
import { ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import type { AppContext, Screen } from '../context';
import { offerUndo } from '../undo';
import { h } from '../dom';
import { buildDiaperInput, checkCommon, resolveLocation } from '../view/entry-form-vm';
import type { DiaperType, FormState } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';

export const DIAPER_LABEL: Record<DiaperType, string> = { wet: 'Wet', dirty: 'Dirty', both: 'Both' };
export const DIAPER_TOAST: Record<DiaperType, string> = { wet: 'Wet', dirty: 'Dirty', both: 'Wet and dirty' };
export const SAVE_FAILED = "Couldn't save. Your entry is still here; try again.";
/** A form whose first read failed: there is nothing on it to keep or to try again. */
export const LOAD_FAILED = "This form couldn't be loaded. Nothing was entered or saved.";

/** Step 4 of design 3.7: the temporary default is set after the entry is written. Home is stored as null. */
export async function applyMakeDefault(ctx: Pick<AppContext, 'settings'>, state: FormState, loc: LocationRef): Promise<void> {
  if (!state.location.makeDefault) return;
  await ctx.settings.setTempLocation(loc.placeId === 'home' ? null : loc);
}

export const logDiaper: Screen = (root, ctx) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  void (async () => {
    const [defaultLocation, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
    if (disposed) return;
    const fields = createEntryFields(ctx, { defaultLocation, zone: ctx.zone(), homeZone });
    const frame = createFormFrame(ctx, { title: 'Diaper', isDirty: () => fields.isDirty() });
    const buttons = (['wet', 'dirty', 'both'] as const).map((t) => ({ t, b: h('button', { type: 'button', class: 'btn btn-primary btn-action' }, DIAPER_LABEL[t]) }));
    const actions = h('div', { class: 'actions' }, ...buttons.map((x) => x.b));
    frame.body.append(...(fields.timeEl ? [fields.timeEl] : []), actions, fields.optionalEl);
    frame.errorAbove(actions);
    root.append(frame.el);

    let busy = false;
    const setBusy = (v: boolean) => {
      busy = v;
      for (const { b } of buttons) b.disabled = v;
    };
    const save = async (type: DiaperType) => {
      if (busy) return;
      setBusy(true);
      frame.showError('');
      let saved = false;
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
        const { entry, undo } = await ctx.entries.create(buildDiaperInput(type, state, loc));
        saved = true;
        frame.release();
        let note = '';
        try {
          await applyMakeDefault(ctx, state, loc);
        } catch {
          note = ". Couldn't set the default place.";
        }
        offerUndo(ctx, { entry, undo }, {
          parts: [`${DIAPER_TOAST[type]} diaper logged · ${formatClock(entry.start, ctx.zone())}${note}`],
          action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: 'diaper', id: entry.id }), opensScreen: true },
        });
        ctx.nav.finish({ name: 'home' });
      } catch (e) {
        if (e instanceof ValidationError) {
          const rest = fields.showIssues(e.issues);
          if (rest[0]) frame.showError(issueText(rest[0]));
        } else frame.showError(SAVE_FAILED);
      } finally {
        if (!saved) {
          frame.repeatFieldError();
          setBusy(false);
        }
      }
    };
    for (const { t, b } of buttons) b.addEventListener('click', () => void save(t));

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
