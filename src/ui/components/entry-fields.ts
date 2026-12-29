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
  /** Location, when it is a main field (`mainLocation`): the form places it above Stop or Save, not in Optional. */
  locationEl: HTMLElement | undefined;
  initial: FormState;
  state(): FormState;
  /**
   * True (error shown, box focused) while the time box holds unreadable text, or a new place is typed and not taken with
   * "Use" (#129): the form must not save.
   */
  blockOnInvalid(): boolean;
  /** A new place typed and not taken with "Use". A running timer's Stop goes on without it and says so. */
  pendingPlace(): boolean;
  /** Changed, or holding text not yet taken: a new place without "Use", or a typed time (#153). */
  isDirty(): boolean;
  /** Shows `next` as the location choice without calling onChange (a running screen after a failed write). */
  setLocation(next: FormState['location']): void;
  /** Shows `next` as the comment without calling onChange (a running screen after a change elsewhere). */
  setComment(next: string): void;
  /** Shows each issue under its field; returns the issues that belong to no field here. */
  showIssues(issues: Issue[]): Issue[];
  dispose(): void;
}

export function createEntryFields(
  ctx: Pick<AppContext, 'ticker' | 'now' | 'live' | 'settings'>,
  o: { defaultLocation: LocationRef; zone: IanaZone; homeZone: IanaZone; initial?: FormState; onChange?(): void; showTime?: boolean; timeLabel?: string; optionalBefore?: HTMLElement[]; mainLocation?: boolean },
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
  // Made first: what follows the whole group (Delete on medicine and temperature) is hidden with the location list (#189).
  // A main field is not in the group: its own later siblings (Stop, Save) are what is hidden.
  const optionalEl = h('div', { class: 'optional-group' });
  const location = createLocationField(ctx, {
    ...(o.mainLocation ? {} : { around: optionalEl }),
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

  optionalEl.append(h('p', { class: 'optional-heading' }, 'Optional'), ...(o.optionalBefore ?? []), ...(o.mainLocation ? [] : [location.el]), comment.el);

  return {
    timeEl: time?.el,
    optionalEl,
    locationEl: o.mainLocation ? location.el : undefined,
    initial,
    state: () => state,
    blockOnInvalid: () => (time?.focusInvalid(true) ?? false) || location.blockOnPending(),
    pendingPlace: () => location.pending(),
    isDirty: () => isDirty(state, initial) || location.pending() || (time?.holdsText() ?? false),
    setLocation(next) {
      state = { ...state, location: next };
      location.setState(next);
    },
    setComment(next) {
      state = { ...state, comment: next };
      comment.setValue(next);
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
