// Time, location and comment fields of every entry form (design 4). Owns their shared state.
import type { IanaZone, LocationRef } from '../../domain/types';
import type { Issue } from '../../domain/validate';
import type { AppContext } from '../context';
import { h } from '../dom';
import { initialFormState, isDirty } from '../view/entry-form-vm';
import type { FormState } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';
import { createCommentField } from './comment-field';
import { createLocationField } from './location-field';
import { createTimeField } from './time-field';

export interface EntryFields {
  /** The time control, placed first on the screen. Undefined when the time is not editable here (showTime false). */
  timeEl: HTMLElement | undefined;
  /** The "Optional" group (#34): `before` (e.g. Time to put down), Location, then Comment, placed last. */
  optionalEl: HTMLElement;
  initial: FormState;
  state(): FormState;
  isDirty(): boolean;
  /** Shows `next` as the location choice without calling onChange (a running screen after a failed write). */
  setLocation(next: FormState['location']): void;
  /** Shows each issue under its field; returns the issues that belong to no field here. */
  showIssues(issues: Issue[]): Issue[];
  dispose(): void;
}

export function createEntryFields(
  ctx: Pick<AppContext, 'ticker' | 'now' | 'live' | 'settings'>,
  o: { defaultLocation: LocationRef; zone: IanaZone; homeZone: IanaZone; initial?: FormState; onChange?(): void; showTime?: boolean; timeLabel?: string; optionalBefore?: HTMLElement[] },
): EntryFields {
  const initial = o.initial ?? initialFormState(o.defaultLocation);
  let state: FormState = structuredClone(initial);
  const changed = () => o.onChange?.();

  // showTime false: the time is not editable here (a stopped breast feed's times come from its segments).
  const time =
    o.showTime === false
      ? undefined
      : createTimeField(ctx, {
          label: o.timeLabel ?? 'Time',
          zone: o.zone,
          homeZone: o.homeZone,
          initial: initial.time,
          onChange: (c) => {
            state = { ...state, time: c };
            changed();
          },
        });
  const location = createLocationField(ctx, {
    defaultLocation: o.defaultLocation,
    initial: initial.location,
    onChange: (l) => {
      state = { ...state, location: l };
      changed();
    },
  });
  const comment = createCommentField({
    initial: initial.comment,
    onChange: (v) => {
      state = { ...state, comment: v };
      changed();
    },
  });

  return {
    timeEl: time?.el,
    optionalEl: h('div', { class: 'optional-group' }, h('p', { class: 'optional-heading' }, 'Optional'), ...(o.optionalBefore ?? []), location.el, comment.el),
    initial,
    // Unreadable typed text must stop the save: the form sees a time in the future (never sent to onChange).
    state: () => (time?.invalid() ? { ...state, time: { mode: 'at', at: ctx.now() + 24 * 3_600_000, via: 'typed' } as const } : state),
    isDirty: () => isDirty(state, initial),
    setLocation(next) {
      state = { ...state, location: next };
      location.setState(next);
    },
    showIssues(issues) {
      const byField = (f: string) => issues.find((i) => i.field === f);
      const msg = (i: Issue | undefined) => (i ? issueText(i) : '');
      time?.showError(msg(byField('start')));
      location.showError(msg(byField('location')));
      comment.showError(msg(byField('comment')));
      return issues.filter((i) => !['start', 'location', 'comment'].includes(i.field));
    },
    dispose() {
      time?.dispose();
      location.dispose();
    },
  };
}
