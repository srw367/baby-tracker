// A new weight and height entry (design outings-and-growth.md 3, F-10). Editing one is in log-edit.ts.
import { normalizeComment } from '../../domain/text';
import type { GrowthEntry } from '../../domain/types';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createGrowthBoxes } from '../components/growth-boxes';
import type { Screen } from '../context';
import { h } from '../dom';
import { returnRoute } from '../return-route';
import { offerUndo } from '../undo';
import { checkCommon, resolveLocation } from '../view/entry-form-vm';
import { checkGrowth, growthUnits, lastGrowthText } from '../view/growth-vm';
import { issueText } from '../view/issue-text';
import { resolveTime } from '../view/time-vm';
import { applyMakeDefault, SAVE_FAILED } from './log-diaper';

const MEASURES = ['weight', 'height'] as const;

export const logGrowth: Screen = (root, ctx) => {
  let disposed = false;
  let cleanup: () => void = () => {};

  void (async () => {
    const readLast = () => Promise.all(MEASURES.map((m) => ctx.entries.latestGrowth(m, ctx.now())));
    const [place, homeZone, setting, first] = await Promise.all([
      ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone(), ctx.settings.getUnits(), readLast(),
    ]);
    if (disposed) return;

    // Fixed while the form is open: a number typed in one unit never becomes a number of another.
    const units = growthUnits(setting);
    const boxes = createGrowthBoxes(units);
    const empty = JSON.stringify(boxes.values());
    const fields = createEntryFields(ctx, { defaultLocation: place, zone: ctx.zone(), homeZone });
    const frame = createFormFrame(ctx, { title: 'Weight and height', isDirty: () => fields.isDirty() || JSON.stringify(boxes.values()) !== empty });

    let last: (GrowthEntry | undefined)[] = first;
    const lines = MEASURES.map(() => h('p', { class: 'muted' }));
    const paint = () => {
      MEASURES.forEach((m, i) => {
        const entry = last[i];
        // Once nothing can be read again, no age goes on counting from data that may be out of date (design 7.4.8).
        const text = entry && !ctx.stopped() ? lastGrowthText(m, entry, setting, homeZone, ctx.now(), ctx.zone()) : '';
        const line = lines[i]!;
        if (line.textContent !== text) {
          // A line that is taken away or gets shorter keeps its room, so nothing below it comes up (#189).
          const { height } = line.getBoundingClientRect();
          if (height > 0) line.style.minHeight = `${height}px`;
          line.textContent = text;
        }
        line.hidden = !text && !line.style.minHeight;
      });
    };
    // Time passes and other tabs write while the form is open: the lines are read again, never the boxes.
    let reading = false;
    const refresh = async () => {
      paint();
      if (reading || ctx.stopped()) return;
      reading = true;
      try {
        last = await readLast();
        if (!disposed) paint();
      } catch {
        // the next tick tries again
      } finally {
        reading = false;
      }
    };

    const save = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Save');
    let busy = false;
    async function write() {
      if (busy) return;
      frame.showError('');
      if (fields.blockOnInvalid()) {
        frame.repeatFieldError();
        return;
      }
      const state = fields.state();
      const issues = checkCommon(state, ctx.now());
      const rest = fields.showIssues(issues);
      if (issues.length > 0) {
        // The field's own message may be off screen: it is said by Save too.
        frame.showError(issueText(rest[0] ?? issues[0]!));
        return;
      }
      const checked = checkGrowth(boxes.values(), units);
      if ('error' in checked) {
        frame.showError(checked.error);
        return;
      }
      busy = true;
      save.disabled = true;
      const slowBefore = ctx.slowFailures();
      try {
        const start = resolveTime(state.time);
        const location = await resolveLocation(state.location.choice, ctx.settings);
        const result = await ctx.entries.create({
          kind: 'growth', details: checked.details, location, comment: normalizeComment(state.comment),
          ...(start !== undefined && { start }),
        });
        try {
          await applyMakeDefault(ctx, state, location);
        } catch {
          // the entry is saved; the default stays as it was
        }
        frame.release();
        ctx.nav.finish(returnRoute(ctx));
        offerUndo(ctx, result, { parts: ['Weight and height logged'] });
      } catch {
        // The form is gone: say it on whatever screen is open. A write that was slow has said it already (#75).
        if (!disposed) frame.showError(SAVE_FAILED);
        else if (ctx.slowFailures() === slowBefore) ctx.toast.show({ parts: ['Weight and height entry was not saved.'] });
      } finally {
        busy = false;
        save.disabled = false;
      }
    }
    save.addEventListener('click', () => void write());

    // A reading there at the start is said above Save. The first one to arrive later is said at the end of the form, where
    // it moves no control (#189).
    frame.body.append(
      ...(fields.timeEl ? [fields.timeEl] : []), ...boxes.els, ...lines.filter((_, i) => first[i]), save, fields.optionalEl,
      ...lines.filter((_, i) => !first[i]),
    );
    root.append(frame.el);
    frame.errorAbove(save);
    paint();
    const stopTick = ctx.ticker.onTick(() => void refresh());
    cleanup = () => {
      stopTick();
      fields.dispose();
      frame.release();
    };
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })().catch(() => {
    if (!disposed) root.append(h('p', { role: 'alert' }, 'Could not open this form.'));
  });
  return () => {
    disposed = true;
    cleanup();
  };
};
