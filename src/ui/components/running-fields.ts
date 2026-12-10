// Location and comment of a running entry (design 5.3, 6.6): each control saves as you use it, with no Save button, through
// the screen's write queue. A place chip saves at once; the comment saves on blur, on leaving the screen, and when the app
// goes away. Every handler queues SYNCHRONOUSLY; resolving a typed place and setting the temporary default happen inside the
// queued write, so Stop (queued after them) always sees them done. Shared by the running feed and running sleep screens.
import type { IanaZone, LocationRef, Uuid } from '../../domain/types';
import { normalizeComment } from '../../domain/text';
import { ValidationError } from '../../repo/errors';
import type { AppContext } from '../context';
import { resolveLocation } from '../view/entry-form-vm';
import { choiceFromRef } from '../view/entry-form-vm';
import type { FormState } from '../view/entry-form-vm';
import { issueText } from '../view/issue-text';
import { applyMakeDefault, SAVE_FAILED } from '../screens/log-diaper';
import { createEntryFields } from './entry-fields';
import type { EntryFields } from './entry-fields';
import type { FormFrame } from './form-frame';
import type { RunningWrites, WriteOutcome } from './running-writes';

export interface RunningFields {
  fields: EntryFields;
  /** Shows a refused or failed save under the right field, or in the form-level line. */
  fail(e: unknown): void;
  /** Queues the comment being typed, if it differs from the saved one. Undefined when there is nothing to write. */
  flush(): Promise<WriteOutcome<unknown>> | undefined;
}

export function createRunningFields(
  ctx: Pick<AppContext, 'entries' | 'settings' | 'ticker' | 'now' | 'live'>,
  o: {
    id: Uuid;
    location: LocationRef;
    comment: string;
    defaultLocation: LocationRef;
    zone: IanaZone;
    homeZone: IanaZone;
    frame: Pick<FormFrame, 'showError'>;
    writes: RunningWrites;
    /** Controls shown first in the Optional group (Time to put down). */
    optionalBefore?: HTMLElement[];
  },
): RunningFields {
  const initial: FormState = {
    time: { mode: 'now' },
    location: { choice: choiceFromRef(o.location), makeDefault: false },
    comment: o.comment,
  };
  let savedLocation: LocationRef = o.location;
  let savedComment = o.comment;
  // The choice last SAVED (set only after the write succeeded, so tapping the same chip again retries a failed one) and
  // the choice queued but not finished (so a double tap is not queued twice).
  let lastLocationKey = JSON.stringify(initial.location);
  let inFlightKey: string | undefined;
  // The comment text whose write was queued last, whether or not it succeeded: leaving the screen does not queue it again
  // (#40 item 2). Typing again makes the comment pending again.
  let attemptedComment: string | undefined;
  let defaultApplied = false;

  const fail = (e: unknown) => {
    if (e instanceof ValidationError) {
      const rest = fields.showIssues(e.issues);
      if (rest[0]) o.frame.showError(issueText(rest[0]));
    } else o.frame.showError(SAVE_FAILED);
  };

  const flush = (): Promise<WriteOutcome<unknown>> | undefined => {
    const c = normalizeComment(fields.state().comment);
    if (c === savedComment || c === attemptedComment) return undefined;
    attemptedComment = c; // marked when queued, not when it succeeds
    return o.writes.run(
      async () => {
        if (c === savedComment) return; // an earlier queued save (blur, then Back) already stored it
        await ctx.entries.update(o.id, { comment: c });
        savedComment = c;
        fields.showIssues([]);
      },
      { input: true },
    );
  };

  let commentSeen = o.comment;
  const onLocationChange = () => {
    const st = fields.state(); // what the parent tapped, captured now
    if (st.comment !== commentSeen) {
      // Typing in the comment (this callback is shared by every field): it is pending again, and the location is untouched.
      commentSeen = st.comment;
      attemptedComment = undefined;
      return;
    }
    const key = JSON.stringify(st.location);
    if (key === lastLocationKey || key === inFlightKey) return;
    inFlightKey = key;
    void o.writes.run(
      async () => {
        const loc = await resolveLocation(st.location.choice, ctx.settings);
        if (loc.placeId !== savedLocation.placeId || loc.name !== savedLocation.name) {
          await ctx.entries.update(o.id, { location: loc });
          savedLocation = loc;
        }
        if (st.location.makeDefault && !defaultApplied) {
          defaultApplied = true;
          await applyMakeDefault(ctx, st, loc);
        } else if (!st.location.makeDefault) defaultApplied = false;
        lastLocationKey = key; // only now: a failed write is retried by the same chip
      },
      { input: true },
    ).then(() => {
      if (inFlightKey === key) inFlightKey = undefined;
    });
  };

  const fields = createEntryFields(ctx, {
    defaultLocation: o.defaultLocation,
    zone: o.zone,
    homeZone: o.homeZone,
    initial,
    showTime: false,
    onChange: onLocationChange,
    ...(o.optionalBefore ? { optionalBefore: o.optionalBefore } : {}),
  });
  fields.optionalEl.addEventListener('focusout', () => void flush());

  return { fields, fail, flush };
}
