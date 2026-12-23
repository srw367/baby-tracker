// Log a past breast feed (#7, design 6.2): a start time, then one row per side with its minutes. The segments run
// one after the other from the start; the repository derives the entry's start and end from them.
import type { Side } from '../../domain/types';
import { ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import { createEntryFields } from '../components/entry-fields';
import { createFormFrame } from '../components/form-frame';
import { createStepper } from '../components/stepper';
import type { Screen } from '../context';
import { offerUndo } from '../undo';
import { h } from '../dom';
import { checkCommon, resolveLocation } from '../view/entry-form-vm';
import { addSide, buildPastFeedInput, checkPastFeed, PAST_MINUTES } from '../view/feed-vm';
import type { PastRow } from '../view/feed-vm';
import { issueText } from '../view/issue-text';
import { sideText } from '../view/timer-vm';
import { applyMakeDefault, LOAD_FAILED, SAVE_FAILED } from './log-diaper';

interface RowState {
  side: Side;
  text: string; // minutes as typed
}

/** Minutes are plain ASCII digits only: "1e1", "0x10", "10.0", "+10" and "1_0" are refused (#30). */
const PLAIN_DIGITS = /^[0-9]+$/;
const toRows = (rows: RowState[]): PastRow[] => rows.map((r) => ({ side: r.side, minutes: PLAIN_DIGITS.test(r.text.trim()) ? Number(r.text.trim()) : Number.NaN }));
const stepMinutes = (text: string, dir: 1 | -1): string => {
  const n = Number(text);
  const base = text.trim() === '' || !Number.isFinite(n) ? 0 : n;
  const next = dir > 0 ? (Math.floor(base / PAST_MINUTES.step) + 1) * PAST_MINUTES.step : Math.ceil(base / PAST_MINUTES.step) * PAST_MINUTES.step - PAST_MINUTES.step;
  return String(Math.min(PAST_MINUTES.max, Math.max(PAST_MINUTES.min, next)));
};

export const logFeedPast: Screen = (root, ctx) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  void (async () => {
    const [defaultLocation, homeZone] = await Promise.all([ctx.settings.getDefaultLocation(), ctx.settings.getHomeZone()]);
    if (disposed) return;
    const firstText = String(PAST_MINUTES.first);
    const initialRows: RowState[] = [{ side: 'left', text: firstText }];
    let rows: RowState[] = structuredClone(initialRows);

    const fields = createEntryFields(ctx, { defaultLocation, zone: ctx.zone(), homeZone });
    const frame = createFormFrame(ctx, { title: 'Past feed', isDirty: () => fields.isDirty() || JSON.stringify(rows) !== JSON.stringify(initialRows) });
    const rowsBox = h('div', { class: 'past-rows' });
    const rowsError = h('p', { class: 'field-error', role: 'alert' });
    rowsError.hidden = true;
    const add = h('button', { type: 'button', class: 'btn' }, '+ Add side');
    const save = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, 'Save');

    const render = () => {
      rowsBox.replaceChildren(
        ...rows.map((row, i) => {
          const toggles = (['left', 'right'] as const).map((s) => ({ s, b: h('button', { type: 'button', class: 'chip', 'aria-pressed': String(s === row.side) }, sideText(s)) }));
          for (const { s, b } of toggles) {
            b.addEventListener('click', () => {
              row.side = s;
              for (const t of toggles) t.b.setAttribute('aria-pressed', String(t.s === row.side));
            });
          }
          const minutes = createStepper({
            label: 'Minutes',
            inputmode: 'numeric',
            unit: 'min',
            initial: row.text,
            step: stepMinutes,
            onChange: (t) => {
              row.text = t;
            },
          });
          const kids: Array<HTMLElement> = [h('div', { class: 'chips' }, ...toggles.map((t) => t.b)), minutes.el];
          if (rows.length > 1) {
            const remove = h('button', { type: 'button', class: 'btn' }, 'Remove');
            remove.addEventListener('click', () => {
              rows = rows.filter((r) => r !== row);
              render();
            });
            kids.push(remove);
          }
          return h('div', { class: 'field past-row', role: 'group', 'aria-label': `Side ${i + 1}` }, ...kids);
        }),
      );
      add.hidden = rows.length >= 20;
    };
    add.addEventListener('click', () => {
      const next = addSide(toRows(rows));
      const added = next[next.length - 1]!;
      rows = [...rows, { side: added.side, text: String(added.minutes) }];
      render();
    });
    render();

    const actions = h('div', { class: 'actions' }, save);
    frame.body.append(...(fields.timeEl ? [fields.timeEl] : []), h('div', { class: 'field' }, rowsBox, add, rowsError), actions, fields.optionalEl);
    root.append(frame.el);
    frame.errorAbove(actions);

    const showRowIssues = (issues: { field: string; code: string }[]) => {
      const r = issues.find((i) => i.field.startsWith('details.segments'));
      rowsError.textContent = r ? issueText(r) : '';
      rowsError.hidden = !r;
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
          const issues = [...checkCommon(state, ctx.now()), ...checkPastFeed(toRows(rows), state, ctx.now())];
          showRowIssues(issues);
          const rest = fields.showIssues(issues);
          if (issues.length > 0) {
            const other = rest.find((i) => !i.field.startsWith('details.'));
            if (other) frame.showError(issueText(other));
            return;
          }
          const loc = await resolveLocation(state.location.choice, ctx.settings);
          const { entry, undo } = await ctx.entries.create(buildPastFeedInput(toRows(rows), state, loc));
          saved = true;
          frame.release();
          let note = '';
          try {
            await applyMakeDefault(ctx, state, loc);
          } catch {
            note = ". Couldn't set the default place.";
          }
          offerUndo(ctx, { entry, undo }, {
            parts: [`Feed logged · ${formatClock(entry.start, ctx.zone())}${note}`],
            action: { label: 'Edit', run: () => ctx.nav.go({ name: 'log', kind: 'feed', id: entry.id }), opensScreen: true },
          });
          ctx.nav.finish({ name: 'home' });
        } catch (e) {
          if (e instanceof ValidationError) {
            showRowIssues(e.issues);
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
