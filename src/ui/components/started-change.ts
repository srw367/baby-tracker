// The "Started" line of a running screen (F-02.10, D-10, design 6.4, 6.6): read-only text with a Change button. Nothing can
// move the start until Change is tapped, because a stray tap on Now would reset a long sleep to 0:00. Tapping Change opens
// the time control (in the entry's own start zone); each change saves at once through the screen's write queue.
//
// Undo is compare-and-set (#35, decisions 117 and 118, ADR 0026), per visit to the screen:
//  - `baseline` = the stored start at the FIRST Change tap; closing and reopening Change keeps it;
//  - `lastWritten` = the start the repository returned for this visit's own successful Change, never the requested time;
//  - Undo shows only when both exist and differ, and always sends { start: baseline } with ifStart: lastWritten, so it
//    cannot overwrite a start another screen moved since. A refused Undo says so and clears both.
// Text is app text only.
import type { IanaZone, UtcMs, Uuid } from '../../domain/types';
import type { Issue } from '../../domain/validate';
import { formatClock } from '../../time/format';
import type { AppContext } from '../context';
import { h } from '../dom';
import { issueText, UNDO_REFUSED_TEXT } from '../view/issue-text';
import { checkTime, resolveTime } from '../view/time-vm';
import { createTimeField } from './time-field';
import type { TimeField } from './time-field';
import type { RunningWrites } from './running-writes';

export interface StartedChange {
  el: HTMLElement;
  /** Shows the stored start (call on every live update and tick). */
  paint(start: UtcMs, zone: IanaZone): void;
  dispose(): void;
}

export function createStartedChange(
  ctx: Pick<AppContext, 'entries' | 'ticker' | 'now'>,
  o: {
    id: Uuid;
    start: UtcMs;
    zone: IanaZone; // the entry's start zone: the picker is read and written in it
    homeZone: IanaZone;
    /** The screen's write queue and failure routing. */
    writes: RunningWrites;
    /** Extra client check of a new start (the running feed: not at or past the first side switch). */
    check?(at: UtcMs): Issue[];
  },
): StartedChange {
  let start = o.start;
  let zone = o.zone;
  let field: TimeField | undefined;
  let baseline: UtcMs | undefined;
  let lastWritten: UtcMs | undefined;

  const text = h('span', {}, '');
  const change = h('button', { type: 'button', class: 'btn', 'aria-expanded': 'false' }, 'Change');
  const undo = h('button', { type: 'button', class: 'btn' }, 'Undo');
  undo.hidden = true;
  const refused = h('p', { class: 'field-error', role: 'alert' });
  refused.hidden = true;
  const slot = h('div', {});
  const el = h('div', { class: 'started-change' }, h('div', { class: 'row-actions' }, h('p', { class: 'muted' }, text), change, undo), refused, slot);

  const paint = () => {
    text.textContent = `Started ${formatClock(start, zone)}`;
    undo.hidden = !(baseline !== undefined && lastWritten !== undefined && lastWritten !== baseline);
  };
  paint();

  const showRefused = (message: string) => {
    refused.textContent = message;
    refused.hidden = message === '';
  };
  const close = () => {
    field?.dispose();
    field = undefined;
    slot.replaceChildren();
    change.setAttribute('aria-expanded', 'false');
  };
  const open = () => {
    if (baseline === undefined) baseline = start;
    showRefused('');
    paint();
    field = createTimeField(ctx, {
      label: 'Started',
      zone,
      homeZone: o.homeZone,
      initial: { mode: 'at', at: start, via: 'picker' },
      onChange: (c) => {
        const at = resolveTime(c) ?? ctx.now();
        const f = field;
        const issues = [...checkTime('start', at, ctx.now()), ...(o.check?.(at) ?? [])];
        if (issues.length > 0) {
          f?.showError(issueText(issues[0]!));
          return;
        }
        f?.showError('');
        showRefused('');
        // A Change is an absolute time the parent chose: no ifStart. It is queued here, in the handler itself.
        void o.writes.run(
          async () => {
            const { entry } = await ctx.entries.update(o.id, { start: at });
            start = entry.start;
            lastWritten = entry.start; // the stored value, never the requested time
            paint();
          },
          { onValidation: (e) => f?.showError(issueText(e.issues[0] ?? { field: 'start', code: 'invalid' })) },
        );
      },
    });
    slot.replaceChildren(field.el);
    change.setAttribute('aria-expanded', 'true');
  };

  change.addEventListener('click', () => {
    if (field) close();
    else open();
  });
  undo.addEventListener('click', () => {
    showRefused('');
    // Captured in the handler (#40 item 3): Back can run dispose() before this write starts, and that clears the live
    // values. The tap itself is the parent's decision, so it must still be applied or reported.
    const tappedBaseline = baseline;
    const tappedWritten = lastWritten;
    void o.writes.run(
      async () => {
        // Read at run time first: an earlier queued Change may have landed since the tap. After dispose() the values
        // captured at the tap are used. ifStart always compares against the start this visit last wrote.
        const from = baseline ?? tappedBaseline;
        const expected = lastWritten ?? tappedWritten;
        if (from === undefined || expected === undefined) return;
        const { entry } = await ctx.entries.update(o.id, { start: from }, { ifStart: expected });
        start = entry.start;
        baseline = undefined;
        lastWritten = undefined;
        close();
        paint();
      },
      {
        onStartChanged() {
          baseline = undefined;
          lastWritten = undefined;
          close();
          showRefused(UNDO_REFUSED_TEXT);
          paint();
          // Show what is stored now (the live update usually has it already).
          void ctx.entries
            .get(o.id)
            .then((e) => {
              if (e && o.writes.mounted()) {
                start = e.start;
                zone = e.startZone;
                paint();
              }
            })
            .catch(() => {});
        },
      },
    );
  });

  return {
    el,
    paint(s, z) {
      start = s;
      zone = z;
      paint();
    },
    dispose() {
      baseline = undefined;
      lastWritten = undefined;
      close();
    },
  };
}
