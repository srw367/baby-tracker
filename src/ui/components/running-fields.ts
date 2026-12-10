// Location and comment of a running entry (design 5.3): each control saves as you use it, with no Save button.
// The comment saves on blur and on leaving the screen; a place chip saves at once. Shared by the running feed and
// the running sleep screens.
import type { IanaZone, LocationRef, Uuid } from '../../domain/types';
import { normalizeComment } from '../../domain/text';
import { ValidationError } from '../../repo/errors';
import type { AppContext } from '../context';
import { choiceFromRef, resolveLocation } from '../view/entry-form-vm';
import type { FormState } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';
import { applyMakeDefault, SAVE_FAILED } from '../screens/log-diaper';
import { createEntryFields } from './entry-fields';
import type { EntryFields } from './entry-fields';
import type { FormFrame } from './form-frame';

export interface RunningFields {
  fields: EntryFields;
  /** Shows a refused or failed save under the right field, or in the form-level line. */
  fail(e: unknown): void;
  /** Saves a comment that was typed but not yet blurred (on leaving the screen). */
  flush(): void;
}

export function createRunningFields(
  ctx: Pick<AppContext, 'entries' | 'settings' | 'ticker' | 'now' | 'live'>,
  o: { id: Uuid; location: LocationRef; comment: string; defaultLocation: LocationRef; zone: IanaZone; homeZone: IanaZone; frame: Pick<FormFrame, 'showError'> },
): RunningFields {
  const initial: FormState = {
    time: { mode: 'now' },
    location: { choice: choiceFromRef(o.location), makeDefault: false },
    comment: o.comment,
  };
  let savedLocation: LocationRef = o.location;
  let savedComment = o.comment;
  let lastLocationKey = JSON.stringify(initial.location);
  let defaultApplied = false;

  const fail = (e: unknown) => {
    if (e instanceof ValidationError) {
      const rest = fields.showIssues(e.issues);
      if (rest[0]) o.frame.showError(issueText(rest[0]));
    } else o.frame.showError(SAVE_FAILED);
  };
  const saveComment = async () => {
    const c = normalizeComment(fields.state().comment);
    if (c === savedComment) return;
    try {
      await ctx.entries.update(o.id, { comment: c });
      savedComment = c;
      fields.showIssues([]);
    } catch (e) {
      fail(e);
    }
  };
  const syncLocation = async () => {
    const st = fields.state();
    const key = JSON.stringify(st.location);
    if (key === lastLocationKey) return;
    lastLocationKey = key;
    try {
      const loc = await resolveLocation(st.location.choice, ctx.settings);
      if (loc.placeId !== savedLocation.placeId || loc.name !== savedLocation.name) {
        await ctx.entries.update(o.id, { location: loc });
        savedLocation = loc;
      }
      if (st.location.makeDefault && !defaultApplied) {
        defaultApplied = true;
        await applyMakeDefault(ctx, st, loc);
      } else if (!st.location.makeDefault) defaultApplied = false;
    } catch (e) {
      fail(e);
    }
  };
  const fields = createEntryFields(ctx, {
    defaultLocation: o.defaultLocation,
    zone: o.zone,
    homeZone: o.homeZone,
    initial,
    showTime: false,
    onChange: () => void syncLocation(),
  });
  fields.el.addEventListener('focusout', () => void saveComment());

  return { fields, fail, flush: () => void saveComment() };
}
