// The "Started" line of a running screen (F-02.10, D-10, design 6.4): read-only text with a Change button. Nothing can move
// the start until Change is tapped, because a stray tap on Now would reset a long sleep to 0:00. Tapping Change opens the
// time control (in the entry's own start zone); each change saves at once and shows Undo, which puts back the start the
// entry had when Change was tapped. Text is app text only.
import type { IanaZone, UtcMs, Uuid } from '../../domain/types';
import { ConflictError, ValidationError } from '../../repo/errors';
import { formatClock } from '../../time/format';
import type { AppContext } from '../context';
import { h } from '../dom';
import { issueText } from '../view/issue-text';
import { checkTime, resolveTime } from '../view/time-vm';
import { createTimeField } from './time-field';
import type { TimeField } from './time-field';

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
    /** The entry can no longer be edited here (changed or stopped elsewhere). */
    onConflict(): void;
    /** A save failed for a reason the time control cannot show. */
    onFail(e: unknown): void;
  },
): StartedChange {
  let start = o.start;
  let zone = o.zone;
  let field: TimeField | undefined;
  let baseline: UtcMs | undefined; // the start when Change was tapped
  let busy: Promise<void> = Promise.resolve();

  const text = h('span', {}, '');
  const change = h('button', { type: 'button', class: 'btn', 'aria-expanded': 'false' }, 'Change');
  const undo = h('button', { type: 'button', class: 'btn' }, 'Undo');
  undo.hidden = true;
  const slot = h('div', {});
  const el = h('div', { class: 'started-change' }, h('div', { class: 'row-actions' }, h('p', { class: 'muted' }, text), change, undo), slot);

  const paint = () => {
    text.textContent = `Started ${formatClock(start, zone)}`;
    undo.hidden = baseline === undefined || start === baseline; // Undo shows once the start differs from the one Change began with
  };
  paint();

  const close = () => {
    field?.dispose();
    field = undefined;
    slot.replaceChildren();
    change.setAttribute('aria-expanded', 'false');
  };
  const open = () => {
    baseline = start;
    paint();
    field = createTimeField(ctx, {
      label: 'Started',
      zone,
      homeZone: o.homeZone,
      initial: { mode: 'at', at: start, via: 'picker' },
      onChange: (c) => {
        const at = resolveTime(c) ?? ctx.now();
        const f = field;
        const issues = checkTime('start', at, ctx.now());
        if (issues.length > 0) {
          f?.showError(issueText(issues[0]!));
          return;
        }
        f?.showError('');
        write(at, (message) => f?.showError(message));
      },
    });
    slot.replaceChildren(field.el);
    change.setAttribute('aria-expanded', 'true');
  };

  /** Writes in order, so a quick second tap cannot arrive before the first. */
  const write = (at: UtcMs, showError: (message: string) => void, then?: () => void) => {
    busy = busy.then(async () => {
      try {
        await ctx.entries.update(o.id, { start: at });
        start = at;
        paint();
        then?.();
      } catch (e) {
        if (e instanceof ValidationError) showError(issueText(e.issues[0] ?? { field: 'start', code: 'invalid' }));
        else if (e instanceof ConflictError) o.onConflict();
        else o.onFail(e);
      }
    });
  };

  change.addEventListener('click', () => {
    if (field) close();
    else open();
  });
  undo.addEventListener('click', () => {
    if (baseline === undefined) return;
    const back = baseline;
    write(back, () => {}, close);
  });

  return {
    el,
    paint(s, z) {
      start = s;
      zone = z;
      paint();
    },
    dispose: close,
  };
}
