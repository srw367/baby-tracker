// Edit a stopped entry (design 4.8): the same fields with the entry's values; Save sends only what changed.
// Diaper, bottle, breast feed and sleep (#6, #7, #8); #11 adds Delete, Undo and segment editing.
// Times are read and written in the entry's own zone (Q6). A stopped breast feed shows its segments read only.
import type { DiaperEntry, Entry, FeedEntry, SleepEntry } from '../../domain/types';
import { sideMs } from '../../domain/time-rules';
import type { IanaZone, UtcMs } from '../../domain/types';
import { createTimeField } from '../components/time-field';
import type { TimeChoice } from '../view/time-vm';
import type { AppContext } from '../context';
import { checkSleepEnd } from '../view/sleep-vm';
import { normalizeComment } from '../../domain/text';
import type { Issue } from '../../domain/validate';
import type { EntryPatch, WriteResult } from '../../repo/entries';
import { ValidationError } from '../../repo/errors';
import { createDeleteControl } from '../components/delete-button';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createRatingField } from '../components/rating';
import { createStepper } from '../components/stepper';
import type { Screen } from '../context';
import { formatElapsed, h } from '../dom';
import { returnRoute } from '../return-route';
import { offerUndo } from '../undo';
import { checkBottle, parseAmount, stepAmount, volumeInput } from '../view/bottle-vm';
import type { Milk, VolumeUnit } from '../view/bottle-vm';
import { checkCommon, choiceFromRef, editBlock, resolveLocation } from '../view/entry-form-vm';
import type { DiaperType, FormState } from '../view/entry-form-vm';
import { ENTRY_GONE_TEXT, issueText } from '../view/issue-text';
import { parseSettle, stepSettle, toRating } from '../view/sleep-vm';
import type { Rating, SleepType } from '../view/sleep-vm';
import { resolveTime } from '../view/time-vm';
import { sideText } from '../view/timer-vm';
import { applyMakeDefault, DIAPER_LABEL, SAVE_FAILED } from './log-diaper';

const DELETE_FAILED = "Couldn't delete this entry. Try again.";
import { MILK_LABEL } from './log-bottle';
import { sleepTypeText } from './log-sleep';

/** The kind-specific part of the edit screen. */
interface Part {
  title: string;
  updated: string; // toast text after a save
  deleted: string; // toast text after a delete
  showTime: boolean;
  timeLabel?: string; // label of the time field (default "Time")
  els: HTMLElement[]; // the main choices, above Save
  optional?: HTMLElement[]; // first in the Optional group (Time to put down), above Location
  isDirty(): boolean;
  /** Client checks; shows its own messages and returns the issues (empty = fine). */
  check(): Issue[];
  /** The details patch, when the kind-specific values changed. */
  details(): EntryPatch['details'] | undefined;
  /** A sleep sends only the detail fields that changed, through updateSleepDetails (design 4.8, #35). */
  sleepPatch?(): Partial<{ type: SleepType; rating: Rating | null; settleMinutes: number | null }> | undefined;
  /** Shows a repository issue under the kind's own fields; true when it did. */
  show(issues: Issue[]): void;
  /** A stopped sleep has an End control (F-07.19): its element, the changed end (undefined = unchanged), a check and cleanup. */
  endEl?: HTMLElement;
  endChanged?(): UtcMs | undefined;
  checkEnd?(start: UtcMs): Issue[];
  /** True (error shown, box focused) while the End box holds unreadable text. */
  blocked?(): boolean;
  dispose?(): void;
}

function diaperPart(e: DiaperEntry): Part {
  let type: DiaperType = e.details.type;
  const toggles = (['wet', 'dirty', 'both'] as const).map((t) => ({ t, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(t === type) }, DIAPER_LABEL[t]) }));
  for (const { t, b } of toggles) {
    b.addEventListener('click', () => {
      type = t;
      for (const x of toggles) x.b.setAttribute('aria-pressed', String(x.t === type));
    });
  }
  return {
    title: 'Edit diaper',
    updated: 'Diaper updated',
    deleted: 'Diaper deleted',
    showTime: true,
    els: [h('div', { class: 'field', role: 'group', 'aria-label': 'Type' }, h('div', { class: 'field-label' }, 'Type'), h('div', { class: 'chips chips-stack' }, ...toggles.map((x) => x.b)))],
    isDirty: () => type !== e.details.type,
    check: () => [],
    details: () => (type !== e.details.type ? { type } : undefined),
    show: () => {},
  };
}

function bottlePart(e: FeedEntry & { details: { method: 'bottle' } }): Part {
  const unit: VolumeUnit = e.details.amount.unit;
  const vol = volumeInput(unit === 'ml' ? 'metric' : 'us');
  const initialText = String(e.details.amount.value);
  let milk: Milk | null = e.details.milk;
  const amount = createStepper({
    label: `Amount (${vol.unit})`,
    inputmode: 'decimal',
    unit: vol.unit,
    initial: initialText,
    step: (text, dir) => stepAmount(text, dir, vol.unit),
    onChange: () => {},
  });
  const milkError = h('p', { class: 'field-error', role: 'alert' });
  milkError.hidden = true;
  const toggles = (['breast_milk', 'formula'] as const).map((m) => ({ m, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(m === milk) }, MILK_LABEL[m]) }));
  for (const { m, b } of toggles) {
    b.addEventListener('click', () => {
      milk = m;
      milkError.hidden = true;
      for (const t of toggles) t.b.setAttribute('aria-pressed', String(t.m === milk));
    });
  }
  const show = (issues: Issue[]) => {
    const a = issues.find((i) => i.field.startsWith('details.amount'));
    const m = issues.find((i) => i.field === 'details.milk');
    amount.showError(a ? issueText(a, { unit: vol.unit }) : '');
    milkError.textContent = m ? issueText(m) : '';
    milkError.hidden = !m;
  };
  const changed = () => amount.value().trim() !== initialText || milk !== e.details.milk;
  return {
    title: 'Edit bottle',
    updated: 'Bottle updated',
    deleted: 'Bottle deleted',
    showTime: true,
    els: [
      h('div', { class: 'field', role: 'group', 'aria-label': 'Amount' }, h('div', { class: 'field-label' }, 'Amount'), amount.el),
      h('div', { class: 'field', role: 'group', 'aria-label': 'Milk' }, h('div', { class: 'field-label' }, 'Milk'), h('div', { class: 'chips' }, ...toggles.map((t) => t.b)), milkError),
    ],
    isDirty: changed,
    check() {
      const issues = checkBottle({ milk, amountText: amount.value() }, vol.unit);
      show(issues);
      return issues;
    },
    details() {
      const parsed = parseAmount(amount.value(), vol.unit);
      if (!changed() || !('value' in parsed) || milk === null) return undefined;
      return { method: 'bottle', milk, amount: { value: parsed.value, unit: vol.unit } };
    },
    show,
  };
}

function breastPart(e: FeedEntry & { details: { method: 'breast' } }, ctx: AppContext, homeZone: IanaZone): Part {
  // A stopped feed's Start and End trim its outer segments (ADR 0042); the sides stay read only.
  const segs = e.details.segments;
  const { endChanged, parts: endParts } = endControl(e, ctx, homeZone, { firstEnd: segs[0]?.end ?? null, lastStart: segs[segs.length - 1]?.start ?? e.start });
  const used = (['left', 'right'] as const).filter((s) => e.details.segments.some((x) => x.side === s));
  const text = used.map((s) => `${sideText(s)} ${formatElapsed(sideMs(e, s, e.end ?? e.start))}`).join(' · ');
  return {
    ...endParts,
    title: 'Edit feed',
    updated: 'Feed updated',
    deleted: 'Breast feed deleted',
    showTime: e.end !== null,
    timeLabel: 'Start',
    els: [h('section', { class: 'card segments' }, h('div', {}, h('p', {}, text)))],
    isDirty: () => endChanged() !== undefined,
    check: () => [],
    details: () => undefined,
    show: () => {},
  };
}

/** The End control of a stopped entry (sleep F-07.19, breast feed ADR 0042): its parts for the Part, in the entry's own zone. */
function endControl(e: SleepEntry | FeedEntry, ctx: AppContext, homeZone: IanaZone, sides?: { firstEnd: UtcMs | null; lastStart: UtcMs }) {
  let endChoice: TimeChoice | undefined = e.end === null ? undefined : { mode: 'at', at: e.end, via: 'picker' };
  const endField = e.end === null ? undefined : createTimeField(ctx, { label: 'End', zone: e.endZone ?? e.startZone, homeZone, initial: endChoice as TimeChoice, onChange: (c) => (endChoice = c) });
  const endChanged = (): UtcMs | undefined => {
    const at = endChoice ? (resolveTime(endChoice) ?? ctx.now()) : undefined; // the Now chip is the save moment
    return at !== undefined && at !== e.end ? at : undefined;
  };
  const parts: Partial<Part> = endField
    ? {
        endEl: endField.el,
        endChanged,
        blocked: () => endField.focusInvalid(true),
        checkEnd(start: UtcMs): Issue[] {
          const at = endChanged();
          const issues: Issue[] = at !== undefined && at <= start ? [{ field: 'end', code: 'before-start' }] : at !== undefined ? checkSleepEnd(at, start, ctx.now()) : [];
          // A breast feed's outer times must stay inside its first and last sides (ADR 0042).
          if (sides && issues.length === 0 && at !== undefined && at <= sides.lastStart) issues.push({ field: 'end', code: 'after-last-switch' });
          endField.showError(issues[0] ? issueText(issues[0]) : '');
          if (sides && sides.firstEnd !== null && start !== e.start && start >= sides.firstEnd) issues.push({ field: 'start', code: 'after-first-switch' });
          return issues;
        },
        dispose: endField.dispose,
      }
    : {};
  return { endChanged, parts };
}

function sleepPart(e: SleepEntry, ctx: AppContext, homeZone: IanaZone): Part {
  // End control only for a stopped sleep; running sleeps are stopped with Stop.
  const { endChanged, parts: endParts } = endControl(e, ctx, homeZone);
  let type: SleepType = e.details.type;
  let rating: Rating | null = toRating(e.details.rating);
  const initialRating = rating;
  const initialText = e.details.settleMinutes === null ? '' : String(e.details.settleMinutes);
  let settleText = initialText;
  const typeError = h('p', { class: 'field-error', role: 'alert' });
  typeError.hidden = true;
  const toggles = (['nap', 'night'] as const).map((t) => ({ t, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(t === type) }, sleepTypeText(t)) }));
  // A stopped sleep is not prompted: the rating is one row until opened (the second ask at Stop is decision 100).
  const ratingField = createRatingField({ type, rating, skipped: true, onRate: (r) => (rating = r) });
  for (const { t, b } of toggles) {
    b.addEventListener('click', () => {
      type = t;
      typeError.hidden = true;
      for (const x of toggles) x.b.setAttribute('aria-pressed', String(x.t === type));
      ratingField.setType(type);
    });
  }
  const settle = createStepper({
    label: 'Time to put down',
    inputmode: 'numeric',
    unit: 'min',
    initial: initialText,
    step: stepSettle,
    onChange: (t) => {
      settleText = t;
      const r = parseSettle(t);
      settle.showError('issue' in r ? issueText(r.issue) : '');
    },
  });
  const show = (issues: Issue[]) => {
    const t = issues.find((i) => i.field === 'details.type');
    const m = issues.find((i) => i.field === 'details.settleMinutes');
    typeError.textContent = t ? issueText(t) : '';
    typeError.hidden = !t;
    settle.showError(m ? issueText(m) : '');
  };
  const changed = () => type !== e.details.type || rating !== initialRating || settleText.trim() !== initialText || endChanged() !== undefined;
  return {
    ...endParts,
    title: 'Edit sleep',
    updated: 'Sleep updated',
    deleted: 'Sleep deleted',
    showTime: true,
    timeLabel: 'Start',
    els: [
      h('div', { class: 'field', role: 'group', 'aria-label': 'Sleep type' }, h('div', { class: 'chips' }, ...toggles.map((x) => x.b)), typeError),
      ratingField.el,
    ],
    optional: [h('div', { class: 'field', role: 'group', 'aria-label': 'Time to put down (optional)' }, h('div', { class: 'field-label' }, 'Time to put down (optional)'), settle.el)],
    isDirty: changed,
    check() {
      const r = parseSettle(settleText);
      const issues: Issue[] = 'issue' in r ? [r.issue] : [];
      show(issues);
      return issues;
    },
    details: () => undefined,
    sleepPatch() {
      const r = parseSettle(settleText);
      if ('issue' in r) return undefined;
      const part: Partial<{ type: SleepType; rating: Rating | null; settleMinutes: number | null }> = {};
      if (type !== e.details.type) part.type = type;
      if (rating !== initialRating) part.rating = rating;
      if (settleText.trim() !== initialText) part.settleMinutes = r.minutes;
      return Object.keys(part).length > 0 ? part : undefined;
    },
    show,
  };
}

function partFor(e: Entry, ctx: AppContext, homeZone: IanaZone): Part {
  if (e.kind === 'diaper') return diaperPart(e);
  if (e.kind === 'feed' && e.details.method === 'bottle') return bottlePart(e as FeedEntry & { details: { method: 'bottle' } });
  if (e.kind === 'feed') return breastPart(e as FeedEntry & { details: { method: 'breast' } }, ctx, homeZone);
  if (e.kind === 'sleep') return sleepPart(e, ctx, homeZone);
  throw new Error('This kind has its own edit screen'); // solids: screens/log-solids.ts
}

export const logEdit: Screen = (root, ctx, route) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  const id = route.name === 'log' ? route.id : undefined;

  const missing = (why: keyof typeof ENTRY_GONE_TEXT) => {
    const go = h('button', { type: 'button', class: 'btn' }, 'Home');
    go.addEventListener('click', () => ctx.nav.go({ name: 'home' }));
    root.append(h('section', { class: 'card' }, h('p', {}, ENTRY_GONE_TEXT[why]), go));
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  };

  void (async () => {
    const e: Entry | undefined = id ? await ctx.entries.get(id) : undefined;
    if (disposed) return;
    if (!e) return missing('deleted');
    // One guard before any field is built (design 6.5, #35): another kind, or a record the form cannot render.
    const block = route.name === 'log' ? editBlock(e, route.kind) : 'wrong-kind';
    if (block === 'wrong-kind') return missing('wrong-kind');
    if (block === 'unreadable') return missing('load-error');
    const [fallback, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
    if (disposed) return;
    const part = partFor(e, ctx, homeZone);

    const initial: FormState = {
      time: { mode: 'at', at: e.start, via: 'picker' },
      location: { choice: choiceFromRef(e.location), makeDefault: false },
      comment: e.comment,
    };
    const fields = createEntryFields(ctx, { defaultLocation: fallback, zone: e.startZone, homeZone, initial, showTime: part.showTime, ...(part.timeLabel ? { timeLabel: part.timeLabel } : {}), ...(part.optional ? { optionalBefore: part.optional } : {}) });
    const frame = createFormFrame(ctx, { title: part.title, isDirty: () => fields.isDirty() || part.isDirty() });

    const saveBtn = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Save');
    const remove = createDeleteControl({
      running: false,
      onDelete: async () => {
        try {
          const r = await ctx.entries.softDelete(e.id);
          frame.release(); // gone: nothing left to discard
          offerUndo(ctx, r, { parts: [part.deleted] });
          ctx.nav.finish(returnRoute(ctx));
          return true;
        } catch {
          frame.showError(DELETE_FAILED);
          return false;
        }
      },
    });
    const actions = h('div', { class: 'actions' }, saveBtn);
    frame.body.append(...(fields.timeEl ? [fields.timeEl] : []), ...(part.endEl ? [part.endEl] : []), ...part.els, actions, remove.el, fields.optionalEl);
    root.append(frame.el);
    frame.errorAbove(actions);

    const showRest = (issues: Issue[]) => {
      part.show(issues);
      const rest = fields.showIssues(issues).find((i) => !i.field.startsWith('details.amount') && i.field !== 'details.milk' && i.field !== 'details.settleMinutes' && i.field !== 'details.type');
      if (rest) frame.showError(issueText(rest));
    };

    let busy = false;
    saveBtn.addEventListener('click', () => {
      if (busy) return;
      if (fields.blockOnInvalid() || part.blocked?.()) {
        frame.repeatFieldError();
        return;
      }
      busy = true;
      saveBtn.disabled = true;
      frame.showError('');
      let saved = false;
      void (async () => {
        try {
          const state = fields.state();
          const issues = [...part.check(), ...checkCommon(state, ctx.now()), ...(part.checkEnd?.(resolveTime(state.time) ?? e.start) ?? [])];
          if (issues.length > 0) {
            showRest(issues);
            return;
          }
          fields.showIssues([]);
          const patch: EntryPatch = {};
          const details = part.details();
          if (details) patch.details = details;
          if (part.showTime && JSON.stringify(state.time) !== JSON.stringify(initial.time)) patch.start = resolveTime(state.time) ?? ctx.now();
          const newEnd = part.endChanged?.();
          if (newEnd !== undefined) {
            patch.end = newEnd;
          }
          const loc = await resolveLocation(state.location.choice, ctx.settings);
          if (loc.placeId !== e.location.placeId || loc.name !== e.location.name) patch.location = loc;
          const comment = normalizeComment(state.comment);
          if (comment !== e.comment) patch.comment = comment;
          // Sleep details go field by field (merged in the repository transaction), then the common fields; if the
          // first call fails the second is not made.
          // One Undo reverts the whole save: the second write joins the token of the first (ADR 0028).
          const sleepPatch = part.sleepPatch?.();
          let result: WriteResult | undefined;
          if (sleepPatch) result = await ctx.entries.updateSleepDetails(e.id, sleepPatch);
          if (Object.keys(patch).length > 0) result = await ctx.entries.update(e.id, patch, result ? { joinUndo: result.undo } : undefined);
          saved = true;
          frame.release();
          try {
            await applyMakeDefault(ctx, state, loc);
          } catch {
            // the entry is saved; the default stays as it was
          }
          // A save that changed nothing has nothing to undo: say so, with no Undo (N-09).
          const sameAsBefore = result !== undefined && JSON.stringify({ ...result.entry, updatedAt: 0 }) === JSON.stringify({ ...e, updatedAt: 0 });
          if (result && !sameAsBefore) offerUndo(ctx, result, { parts: [part.updated] });
          else ctx.toast.show({ parts: ['No changes'] });
          ctx.nav.finish(returnRoute(ctx));
        } catch (err) {
          if (err instanceof ValidationError) showRest(err.issues);
          else frame.showError(SAVE_FAILED);
        } finally {
          if (!saved) {
            frame.repeatFieldError();
            busy = false;
            saveBtn.disabled = false;
          }
        }
      })();
    });

    cleanup = () => {
      part.dispose?.();
      fields.dispose();
      frame.release();
    };
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })().catch(() => {
    if (!disposed) missing('load-error');
  });
  return () => {
    disposed = true;
    cleanup();
  };
};
