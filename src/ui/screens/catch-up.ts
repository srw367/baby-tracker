// Catch-up screen (F-22, #87 part B; docs/design/catch-up.md 3; ADR 0044): type what was missed, save it as one batch.
// The screen is DOM only. Every time rule, check and text lives in view/catch-up-vm.ts; the save flow in view/catch-up-flow.ts.
// Row text is set with textContent only (h() never parses HTML).
import { BATCH_MAX } from '../../domain/limits';
import { needsLocalTime, zoneAbbrev } from '../../time/format';
import { createFormFrame } from '../components/form-frame';
import { holdPress } from '../components/hold-press';
import { createNapWarning } from '../components/nap-warning';
import { createRatingField } from '../components/rating';
import { createRowTimeBox } from '../components/row-time-box';
import type { RowTimeBox } from '../components/row-time-box';
import { createStepper } from '../components/stepper';
import type { Screen } from '../context';
import { h } from '../dom';
import { offerUndo } from '../undo';
import { prefillBottle, stepAmount, volumeInput } from '../view/bottle-vm';
import { clearConfirmation, saveCatchUp } from '../view/catch-up-flow';
import type { CatchUpDraft, Outcome } from '../view/catch-up-flow';
import {
  boxText,
  checkCatchUp,
  commitEnd,
  commitStart,
  defaultEndToggle,
  defaultStartToggle,
  entryCount,
  parseRowTime,
  resolveRow,
  rowIssueText,
  rowSummary,
  sameFeedKeys,
  saveLabel,
  sortRows,
  typedWall,
  warningText,
} from '../view/catch-up-vm';
import type { CatchUpCtx, CatchUpRow, Half, ResolvedRow, RowIssue, RowKind, RowWarning, Toggle } from '../view/catch-up-vm';
import { MILK_LABEL } from './log-bottle';
import { LOAD_FAILED } from './log-diaper';
import { localDay, previousDay } from '../view/time-vm';

const EMPTY_HINT = 'Add what you missed with the buttons below.';
const BOX_ERROR = 'Type a time like 7:45';
const ZONE_CHANGED = "Your phone's time zone changed. Check the times, then save again.";
const FAILED = "Couldn't save. Your entries are still here; try again.";
const UNKNOWN = "Couldn't confirm the save. Check the timeline before trying again.";

/** Written only when changed: replacing a button's text node between mousedown and mouseup can lose a tap on WebKit. */
const put = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text;
};

const KINDS: ReadonlyArray<{ kind: RowKind; label: string }> = [
  { kind: 'diaper', label: '+ Diaper' },
  { kind: 'bottle', label: '+ Bottle' },
  { kind: 'breast', label: '+ Breast' },
  { kind: 'sleep', label: '+ Sleep' },
];

interface RowView {
  row: CatchUpRow;
  el: HTMLLIElement;
  start: RowTimeBox;
  end: RowTimeBox | null;
  summary: HTMLButtonElement;
  remove: HTMLButtonElement;
  details: HTMLElement;
  msg: HTMLElement;
  /** Paints the choices; `open` is the one row whose choices are shown. */
  refresh(open: boolean, resolved: ResolvedRow): void;
  firstControl(field: RowIssue['field']): HTMLElement | null;
  disable(d: boolean): void;
}

export const catchUp: Screen = (root, ctx) => {
  let disposed = false;
  let cleanup: () => void = () => {};
  void (async () => {
    const [homeZone, units, last] = await Promise.all([ctx.settings.getHomeZone(), ctx.settings.getUnits(), ctx.entries.latestBottle()]);
    if (disposed) return;
    const zone0 = ctx.zone();
    const today0 = localDay(ctx.now(), zone0);
    const yesterday0 = previousDay(today0);
    const vol = volumeInput(units);
    const bottleDefaults = prefillBottle(last, vol.unit);
    const draft: CatchUpDraft = { rows: [], day: today0, zone: zone0, ids: null, confirmedSig: null };
    const views = new Map<string, RowView>();
    const addedKeys: string[] = [];
    /** Rows the parent has typed into or chosen on. A row that was only added is not worth a discard question. */
    const touched = new Set<string>();
    let seq = 0;
    let expanded: string | null = null;
    let warned = false;
    let busy = false;
    let shownIssues: RowIssue[] = [];
    let shownWarnings: RowWarning[] = [];

    // Digits still in a focused time box count too (#153).
    const isDirty = () => draft.rows.some((r) => touched.has(r.key)) || [...views.values()].some((v) => v.start.holdsText() || (v.end?.holdsText() ?? false));
    const refusalShown = () => list.querySelector('.catch-msg.field-error') !== null; // a refused Save says why in the row
    const frame = createFormFrame(ctx, { title: 'Catch up', isDirty, refusalShown, backLabel: 'Cancel', discardText: 'Discard these entries?' });
    const cctx = (): CatchUpCtx => ({ day: draft.day, zone: draft.zone, now: ctx.now(), unit: units, existing: [] });
    const dayIsToday = () => draft.day.year === today0.year && draft.day.month === today0.month && draft.day.day === today0.day;

    // ---- Day, zone note ----
    const dayBtn = (label: string) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, label);
    const todayBtn = dayBtn('Today');
    const yesterdayBtn = dayBtn('Yesterday');
    const dayGroup = h('div', { class: 'field', role: 'group', 'aria-label': 'Day' }, h('div', { class: 'chips' }, todayBtn, yesterdayBtn));
    const zoneNote = h('p', { class: 'muted catch-up-note' });
    const paintZoneNote = () => {
      const now = ctx.now();
      const show = needsLocalTime(now, draft.zone, homeZone);
      zoneNote.hidden = !show;
      if (show) zoneNote.textContent = `Times are this phone's time (${zoneAbbrev(now, draft.zone)}). The timeline uses ${zoneAbbrev(now, homeZone)}.`;
    };
    const paintDay = () => {
      todayBtn.setAttribute('aria-pressed', String(dayIsToday()));
      yesterdayBtn.setAttribute('aria-pressed', String(!dayIsToday()));
    };

    const empty = h('p', { class: 'muted catch-empty' }, EMPTY_HINT);
    const list = h('ul', { class: 'catch-rows' });
    const addButtons = KINDS.map((k) => ({ ...k, b: h('button', { type: 'button', class: 'btn btn-add', 'data-add-kind': k.kind }, k.label) }));
    const addBar = h('div', { class: 'catch-add' }, ...addButtons.map((a) => a.b));
    const saveBtn = h('button', { type: 'button', class: 'btn btn-primary btn-action' }, saveLabel(0, false));
    saveBtn.disabled = true;
    const unknownBox = h('div', { class: 'confirm-bar' });
    unknownBox.hidden = true;
    frame.body.append(dayGroup, zoneNote, empty, list, addBar, unknownBox, h('div', { class: 'actions' }, saveBtn));
    root.append(frame.el);
    // A nap warning that comes when a time box is left would move what was tapped to leave it (#126).
    holdPress(frame.body);

    // ---- Row changes ----
    const refreshAll = () => {
      const c = cctx();
      const same = sameFeedKeys(draft.rows, c);
      for (const v of views.values()) {
        const r = resolveRow(v.row, c);
        put(v.summary, rowSummary(v.row, r, { unit: units, sameFeed: same.has(v.row.key) }));
        v.el.dataset.sameFeed = String(same.has(v.row.key));
        v.summary.setAttribute('aria-expanded', String(expanded === v.row.key));
        v.refresh(expanded === v.row.key, r);
        paintMessages(v, r.endNextDay);
      }
      empty.hidden = draft.rows.length > 0;
      const n = entryCount(draft.rows, c);
      put(saveBtn, saveLabel(n, warned));
      saveBtn.disabled = busy || draft.rows.length === 0;
      for (const a of addButtons) a.b.disabled = busy || draft.rows.length >= BATCH_MAX;
      paintDay();
      paintZoneNote();
    };
    const paintMessages = (v: RowView, endNextDay: boolean) => {
      const lines: string[] = [];
      const warnLines: string[] = [];
      if (v.start.invalid() || v.end?.invalid()) lines.push(BOX_ERROR);
      for (const i of shownIssues) {
        if (i.key !== v.row.key) continue;
        if ((i.field === 'start' && v.start.invalid()) || (i.field === 'end' && v.end?.invalid())) continue;
        const t = rowIssueText(i, { dayIsToday: dayIsToday(), endNextDay, unit: vol.unit });
        if (!lines.includes(t)) lines.push(t);
      }
      for (const w of shownWarnings) if (w.key === v.row.key) warnLines.push(warningText(w, draft.zone));
      v.msg.replaceChildren(...lines.map((t) => h('p', { class: 'field-error catch-msg', role: 'alert' }, t)), ...warnLines.map((t) => h('p', { class: 'catch-warn catch-msg' }, t)));
    };
    const reorder = () => {
      draft.rows = sortRows(draft.rows, cctx());
      draft.rows.forEach((row, i) => {
        const el = views.get(row.key)!.el;
        if (list.children[i] !== el) list.insertBefore(el, list.children[i] ?? null);
      });
    };
    /** Any row edit: the confirmation, the attempt's ids and the shown messages are void (design 5.2). */
    const edited = (sort: boolean, row?: CatchUpRow) => {
      if (row) touched.add(row.key);
      clearConfirmation(draft);
      warned = false;
      shownIssues = [];
      shownWarnings = [];
      unknownBox.hidden = true;
      frame.showError('');
      if (sort) reorder();
      refreshAll();
    };

    /** The end box text and toggle after the start moved: re-resolved from the typed end. */
    const reResolveEnd = (row: CatchUpRow) => {
      const v = views.get(row.key);
      if (!v?.end) return;
      if (row.endText === '') {
        if (!row.endToggle.explicit) {
          row.endToggle = defaultEndToggle(row.startToggle);
          v.end.set('', row.endToggle);
        }
        return;
      }
      const start = resolveRow(row, cctx()).start;
      const c = start === null ? typedWall(row.endText, row.endToggle) : commitEnd(row.endText, row.endToggle, start, draft.day, draft.zone);
      if (!c) return;
      row.endText = boxText(c.wall);
      row.endToggle = { ampm: c.ampm, explicit: row.endToggle.explicit };
      v.end.set(row.endText, row.endToggle);
    };
    const explicitOf = (raw: string, tg: Toggle) => tg.explicit || parseRowTime(raw)?.ampm != null;

    const makeView = (row: CatchUpRow): RowView => {
      const interval = row.kind === 'breast' || row.kind === 'sleep';
      const start = createRowTimeBox({
        label: 'Start time',
        text: row.startText,
        toggle: row.startToggle,
        resolve: (raw, tg) => {
          const c = commitStart(raw, tg, draft.day, ctx.now(), draft.zone);
          return c ? { text: boxText(c.wall), toggle: { ampm: c.ampm, explicit: explicitOf(raw, tg) } } : null;
        },
        changed: (text, tg) => {
          row.startText = text;
          row.startToggle = tg;
          reResolveEnd(row);
          edited(true, row);
        },
        rejected: () => edited(false, row),
      });
      const end = interval
        ? createRowTimeBox({
            label: 'End time',
            text: row.endText,
            toggle: row.endToggle,
            resolve: (raw, tg) => {
              const s = resolveRow(row, cctx()).start;
              const c = s === null ? typedWall(raw, tg) : commitEnd(raw, tg, s, draft.day, draft.zone);
              return c ? { text: boxText(c.wall), toggle: { ampm: c.ampm, explicit: explicitOf(raw, tg) } } : null;
            },
            changed: (text, tg) => {
              row.endText = text;
              row.endToggle = tg;
              edited(true, row);
            },
            rejected: () => edited(false, row),
          })
        : null;

      const summary = h('button', { type: 'button', class: 'catch-summary-btn', 'aria-expanded': 'false' });
      summary.addEventListener('click', () => {
        expanded = row.key;
        refreshAll();
      });
      const remove = h('button', { type: 'button', class: 'btn catch-remove', 'aria-label': 'Remove this row' }, '×');
      remove.addEventListener('click', () => {
        views.get(row.key)?.el.remove();
        views.delete(row.key);
        draft.rows = draft.rows.filter((r) => r.key !== row.key);
        if (expanded === row.key) expanded = null;
        edited(true);
      });

      const refreshers: Array<(open: boolean, resolved: ResolvedRow) => void> = [];
      const choices = <T extends string>(label: string, items: ReadonlyArray<{ v: T; text: string }>, get: () => T | null, set: (v: T) => void) => {
        const buttons = items.map((i) => {
          const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false' }, i.text);
          b.addEventListener('click', () => {
            set(i.v);
            edited(false, row);
          });
          return { i, b };
        });
        refreshers.push(() => {
          for (const { i, b } of buttons) b.setAttribute('aria-pressed', String(get() === i.v));
        });
        return h('div', { class: 'chips', role: 'group', 'aria-label': label }, ...buttons.map((x) => x.b));
      };
      const details = h('div', { class: 'catch-details' });
      let napWarning: ReturnType<typeof createNapWarning> | null = null;
      if (row.kind === 'diaper') {
        details.append(
          choices('Diaper type', [{ v: 'wet', text: 'Wet' }, { v: 'dirty', text: 'Dirty' }, { v: 'both', text: 'Both' }] as const, () => row.diaperType, (v) => (row.diaperType = v)),
        );
      } else if (row.kind === 'bottle') {
        const amount = createStepper({
          label: `Amount (${vol.unit})`,
          inputmode: 'decimal',
          unit: vol.unit,
          initial: row.amountText,
          step: (text, dir) => stepAmount(text, dir, vol.unit),
          onChange: (text) => {
            row.amountText = text;
            edited(false, row);
          },
        });
        details.append(amount.el, choices('Milk', [{ v: 'breast_milk', text: MILK_LABEL.breast_milk }, { v: 'formula', text: MILK_LABEL.formula }] as const, () => row.milk, (v) => (row.milk = v)));
      } else if (row.kind === 'breast') {
        details.append(choices('Side', [{ v: 'left', text: 'Left' }, { v: 'right', text: 'Right' }] as const, () => row.side, (v) => (row.side = v)));
      } else {
        const types = choices('Sleep type', [{ v: 'nap', text: 'Nap' }, { v: 'night', text: 'Night' }] as const, () => row.sleepType, (v) => (row.sleepType = v));
        // The nap warning (F-23) stays when the row is closed. Focus goes to the Nap chip, or the row's own button.
        const warning = createNapWarning(() => {
          const nap = types.querySelector('button')!;
          nap.click();
          (types.hidden ? summary : nap).focus();
        });
        napWarning = warning;
        const rf = createRatingField({
          type: 'night',
          rating: (row.rating as 1 | 2 | 3 | 4 | 5 | null) ?? null,
          skipped: false,
          onRate: (r) => {
            row.rating = r;
            edited(false, row);
          },
        });
        const ratingBox = h('div', { class: 'catch-rating' }, rf.el);
        details.append(types, warning.el, ratingBox);
        refreshers.push((open, resolved) => {
          types.hidden = !open;
          ratingBox.hidden = !open || row.sleepType !== 'night';
          warning.update(row.sleepType, resolved.start, draft.zone);
          details.classList.toggle('is-closed', !open);
        });
      }

      const msg = h('div', { class: 'catch-messages' });
      const times = h('div', { class: 'catch-times' }, start.el, ...(end ? [h('span', {}, 'to'), end.el] : []));
      const li = h('li', { class: 'catch-row' }, times, h('div', { class: 'catch-summary' }, summary, remove), details, msg);
      return {
        row,
        el: li,
        start,
        end,
        summary,
        remove,
        details,
        msg,
        refresh(open, resolved) {
          // A sleep row's details stay, for the warning; its other parts are hidden one by one.
          details.hidden = !open && row.kind !== 'sleep';
          refreshers.forEach((f) => f(open, resolved));
        },
        firstControl(field) {
          if (field === 'start') return start.input;
          if (field === 'end') return end?.input ?? start.input;
          return details.querySelector<HTMLElement>('button, input');
        },
        disable(d) {
          start.setDisabled(d);
          end?.setDisabled(d);
          remove.disabled = d;
          summary.disabled = d;
          for (const b of Array.from(details.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input'))) b.disabled = d;
          napWarning?.setDisabled(d);
        },
      };
    };

    // ---- Adding rows ----
    const newRow = (kind: RowKind): CatchUpRow => {
      const prevKey = [...addedKeys].reverse().find((k) => views.has(k));
      const prev = prevKey ? views.get(prevKey)!.row : null;
      const startToggle: Toggle = { ampm: defaultStartToggle(prev ? prev.startToggle.ampm : null, draft.day, ctx.now(), draft.zone), explicit: false };
      const row: CatchUpRow = {
        key: `row-${++seq}`,
        kind,
        startText: '',
        startToggle,
        endText: '',
        endToggle: defaultEndToggle(startToggle),
        diaperType: null,
        amountText: kind === 'bottle' ? bottleDefaults.amountText : '',
        milk: kind === 'bottle' ? bottleDefaults.milk : null,
        sleepType: null,
        rating: null,
        side: null,
      };
      if (kind === 'breast') {
        // The other side of the newest breast row with a time; its end becomes this row's start (design 3.2).
        const c = cctx();
        const timed = draft.rows
          .filter((r) => r.kind === 'breast')
          .map((r) => ({ r, res: resolveRow(r, c) }))
          .filter((x) => x.res.start !== null)
          .sort((a, b) => a.res.start! - b.res.start!);
        const newest = timed[timed.length - 1];
        row.side = newest?.r.side ? (newest.r.side === 'left' ? 'right' : 'left') : 'left';
        if (newest?.res.endWall) {
          row.startText = boxText(newest.res.endWall);
          row.startToggle = { ampm: (newest.res.endWall.hour >= 12 ? 'PM' : 'AM') as Half, explicit: false };
          row.endToggle = defaultEndToggle(row.startToggle);
        }
      }
      return row;
    };
    const addRow = (kind: RowKind) => {
      if (busy || draft.rows.length >= BATCH_MAX) return;
      const row = newRow(kind);
      const v = makeView(row);
      views.set(row.key, v);
      addedKeys.push(row.key);
      draft.rows = [...draft.rows, row];
      list.append(v.el);
      expanded = row.key;
      edited(true);
      v.start.input.focus();
    };
    for (const a of addButtons) a.b.addEventListener('click', () => addRow(a.kind));

    // ---- Day ----
    const setDay = (d: typeof draft.day) => {
      if (busy || d === draft.day) return;
      draft.day = d;
      recommitAll();
      edited(true);
    };
    /** Keeps every row's wall time and re-resolves the instants (design 4.3). */
    const recommitAll = () => {
      for (const row of draft.rows) {
        const v = views.get(row.key)!;
        if (row.startText !== '') {
          const c = commitStart(row.startText, row.startToggle, draft.day, ctx.now(), draft.zone);
          if (c) {
            row.startText = boxText(c.wall);
            row.startToggle = { ampm: c.ampm, explicit: row.startToggle.explicit };
            v.start.set(row.startText, row.startToggle);
          }
        }
        reResolveEnd(row);
      }
    };
    todayBtn.addEventListener('click', () => setDay(today0));
    yesterdayBtn.addEventListener('click', () => setDay(yesterday0));

    // ---- Save ----
    const env = { now: () => ctx.now(), zone: () => ctx.zone(), homeZone, unit: units };
    const setBusy = (v: boolean) => {
      busy = v;
      for (const view of views.values()) view.disable(v);
      todayBtn.disabled = v;
      yesterdayBtn.disabled = v;
      refreshAll();
    };
    // Focus is applied once the busy state ends: boxes and controls are disabled while busy, and a disabled
    // element cannot take focus.
    let pendingFocus: (() => void) | null = null;
    const focusFirstProblem = (issues: readonly RowIssue[]) => {
      pendingFocus = () => focusNow(issues);
    };
    const focusNow = (issues: readonly RowIssue[]) => {
      for (const row of draft.rows) {
        const own = issues.filter((i) => i.key === row.key);
        const box = views.get(row.key)!;
        const invalid = box.start.invalid() || box.end?.invalid();
        if (own.length === 0 && !invalid) continue;
        expanded = row.key;
        refreshAll();
        const target = box.start.invalid() ? box.start.input : box.end?.invalid() ? box.end.input : box.firstControl(own[0]!.field);
        target?.focus();
        target?.scrollIntoView?.({ block: 'nearest' });
        return;
      }
    };
    const finish = (o: Extract<Outcome, { kind: 'saved' | 'saved-reconciled' }>) => {
      frame.release();
      const text = o.count === 1 ? '1 entry logged' : `${o.count} entries logged`;
      if (o.kind === 'saved') offerUndo(ctx, o.result, { parts: [text] });
      else ctx.toast.show({ parts: [text] });
      ctx.nav.finish({ name: 'timeline', day: o.day });
    };
    const handle = (o: Outcome): void => {
      switch (o.kind) {
        case 'saved':
        case 'saved-reconciled':
          return finish(o);
        case 'blocked':
          shownIssues = o.issues;
          shownWarnings = [];
          warned = false;
          refreshAll();
          return focusFirstProblem(o.issues);
        case 'warned':
          shownWarnings = o.warnings;
          shownIssues = [];
          warned = true;
          refreshAll();
          return;
        case 'zone-changed':
          frame.showError(ZONE_CHANGED);
          recommitAll();
          refreshAll();
          return;
        case 'failed':
          frame.showError(FAILED);
          return;
        case 'unknown': {
          frame.showError(UNKNOWN);
          const open = h('button', { type: 'button', class: 'btn' }, 'Open timeline');
          const back = h('button', { type: 'button', class: 'btn' }, 'Back');
          open.addEventListener('click', () => {
            frame.release();
            ctx.nav.finish({ name: 'timeline', day: o.day });
          });
          back.addEventListener('click', () => {
            frame.release();
            ctx.nav.finish({ name: 'home' });
          });
          unknownBox.replaceChildren(h('div', { class: 'row-actions' }, open, back));
          unknownBox.hidden = false;
          saveBtn.hidden = true;
          return;
        }
      }
    };
    saveBtn.addEventListener('click', () => {
      if (busy) return;
      setBusy(true);
      frame.showError('');
      void (async () => {
        try {
          const unreadable = draft.rows.some((r) => views.get(r.key)!.start.invalid() || views.get(r.key)!.end?.invalid());
          if (unreadable) {
            // Unreadable boxes and the rule checks are shown together in one tap (F-22).
            const { issues } = checkCatchUp(draft.rows, cctx());
            shownIssues = issues;
            shownWarnings = [];
            warned = false;
            refreshAll();
            focusFirstProblem(issues);
            return;
          }
          handle(await saveCatchUp(ctx.entries, env, draft));
        } catch {
          frame.showError(FAILED);
        } finally {
          if (!disposed) {
            setBusy(false);
            const f = pendingFocus;
            pendingFocus = null;
            f?.();
          }
        }
      })();
    });

    paintDay();
    paintZoneNote();
    refreshAll();
    cleanup = () => frame.release();
    root.dispatchEvent(new CustomEvent('bt:screen-ready', { bubbles: true }));
  })().catch(() => {
    if (!disposed) root.append(h('p', { class: 'field-error', role: 'alert' }, LOAD_FAILED));
  });
  return () => {
    disposed = true;
    cleanup();
  };
};
