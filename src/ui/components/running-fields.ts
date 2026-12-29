// Location and comment of a running entry (design 5.3, 6.6): each control saves as you use it, with no Save button, through
// the screen's write queue. A place chip saves at once; the comment saves on blur, on leaving the screen, and when the app
// goes away. Every handler queues SYNCHRONOUSLY; resolving a typed place and setting the temporary default happen inside the
// queued write, so Stop (queued after them) always sees them done. Shared by the running feed and running sleep screens.
//
// #40 (decisions 135 and 141): failure state (commentFinal, the location keys, the repaint of a failed chip) is set INSIDE the
// queued closure, through `onSettled` and try/catch there, never in a `.then` on the outcome: the next queued closure (a Stop's
// check, a retry) starts before such a `.then` would run.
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

/**
 * Why the comment is being flushed:
 *  - 'blur' (default): the parent left the box; a value already attempted is not queued again;
 *  - 'retry' (Stop): a differing value is queued again unless its last failure was not retryable;
 *  - 'leave' (Back, route change, pagehide, switch to the edit form): a value never queued is queued; one that already failed
 *    retryably (or is still in flight) gets ONE more try in total for this visit; a not-retryable one is never queued again.
 */
export type FlushMode = 'blur' | 'retry' | 'leave';

export interface RunningFields {
  fields: EntryFields;
  /** Shows a refused or failed save under the right field, or in the form-level line. */
  fail(e: unknown): void;
  /** Queues the comment being typed, if it needs a write (see FlushMode). Undefined when nothing was queued. */
  flush(mode?: FlushMode): Promise<WriteOutcome<unknown>> | undefined;
  /** The comment is not the stored one, a new place is typed without "Use", or once stopped one did not store (#153). */
  unsaved(): boolean;
  /** Call with the stored entry on every live update: a place or comment changed elsewhere is shown (ADR 0026, rule 11). */
  refresh(stored: { location: LocationRef; comment: string }): void;
}

export function createRunningFields(
  ctx: Pick<AppContext, 'entries' | 'settings' | 'ticker' | 'now' | 'live' | 'stopped'>,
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
    /** Location is a main field (an outing, F-14). */
    mainLocation?: boolean;
  },
): RunningFields {
  const initial: FormState = {
    time: { mode: 'now' },
    location: { choice: choiceFromRef(o.location), makeDefault: false },
    comment: o.comment,
  };
  let savedLocation: LocationRef = o.location;
  let savedComment = o.comment;
  // Location keys (JSON of { choice, makeDefault }): `savedKey` is the choice whose write last SUCCEEDED; `queuedKey` is the
  // choice queued LAST (in flight or waiting, else equal to savedKey). A tap is skipped only when it equals `queuedKey`; a
  // failed write puts `queuedKey` back to `savedKey` (only if it still equals the failed key), so the same chip retries.
  let savedKey = JSON.stringify(initial.location);
  let queuedKey = savedKey;
  // Comment: the text whose write was queued last, whether or not it succeeded (a blur does not queue it again); whether
  // its last failure was not retryable; how many comment writes are queued or running; whether the one more try on
  // leaving was already queued. Typing resets the first three, and the last.
  let attemptedComment: string | undefined;
  let commentFinal = false;
  let commentPending = 0;
  let leaveRetried = false;
  let defaultApplied = false;
  let locationPending = 0; // location writes queued or running

  const fail = (e: unknown) => {
    if (e instanceof ValidationError) {
      const rest = fields.showIssues(e.issues);
      if (rest[0]) o.frame.showError(issueText(rest[0]));
    } else o.frame.showError(SAVE_FAILED);
  };

  const queueComment = (c: string): Promise<WriteOutcome<unknown>> => {
    attemptedComment = c; // marked when queued, not when it succeeds
    commentPending += 1;
    return o.writes.run(
      async () => {
        // Checked when the closure RUNS, after every earlier write settled: a blur write may have stored it already, or
        // failed for good (the entry is deleted: a retry would only repeat the conflict).
        if (c === savedComment) {
          o.writes.clearFailure('comment'); // nothing left to write: no failure to hold Stop for
          return;
        }
        if (commentFinal) return;
        await ctx.entries.update(o.id, { comment: c });
        savedComment = c;
        if (o.writes.mounted()) fields.showIssues([]);
      },
      {
        input: true,
        field: 'comment',
        onSettled: (r) => {
          commentPending -= 1;
          if (!r.ok && !r.retryable) commentFinal = true;
        },
      },
    );
  };

  const flush = (mode: FlushMode = 'blur'): Promise<WriteOutcome<unknown>> | undefined => {
    const c = normalizeComment(fields.state().comment);
    if (mode === 'blur') {
      if (c === attemptedComment || (c === savedComment && commentPending === 0)) return undefined;
      return queueComment(c);
    }
    if (mode === 'retry') {
      // Decided now whether a write MAY be needed (a blur write still in flight may fail); the closure checks again.
      if (commentFinal) return undefined;
      if (c === savedComment && commentPending === 0) {
        o.writes.clearFailure('comment');
        return undefined;
      }
      return queueComment(c);
    }
    if (c === savedComment && commentPending === 0) return undefined;
    if (c !== attemptedComment) return queueComment(c); // typed, never queued
    if (commentFinal || leaveRetried) return undefined;
    leaveRetried = true;
    return queueComment(c);
  };

  /** The parent typed in the comment box: it is pending again, and what failed before is no longer what is in the box. */
  const commentEdited = () => {
    attemptedComment = undefined;
    commentFinal = false;
    leaveRetried = false;
    o.writes.clearFailure('comment');
  };

  const showLocation = (key: string) => {
    if (o.writes.mounted()) fields.setLocation(JSON.parse(key) as FormState['location']);
  };

  let commentSeen = o.comment;
  const onLocationChange = () => {
    const st = fields.state(); // what the parent tapped, captured now
    if (st.comment !== commentSeen) {
      // Typing in the comment (this callback is shared by every field): it is pending again, and the location is untouched.
      commentSeen = st.comment;
      commentEdited();
      return;
    }
    o.writes.clearFailure('location'); // the parent edited the place; a write follows if it differs from the queued one
    const key = JSON.stringify(st.location);
    if (key === queuedKey) return;
    queuedKey = key;
    locationPending += 1;
    void o.writes.run(
      async () => {
        const loc = await resolveLocation(st.location.choice, ctx.settings);
        if (loc.placeId !== savedLocation.placeId || loc.name !== savedLocation.name) {
          await ctx.entries.update(o.id, { location: loc });
          savedLocation = loc;
        }
        if (st.location.makeDefault && !defaultApplied) {
          await applyMakeDefault(ctx, st, loc);
          defaultApplied = true; // only after it was set: a failed default is applied by the next try
        } else if (!st.location.makeDefault) defaultApplied = false;
        savedKey = key; // only now: a failed write is retried by the same chip
      },
      {
        input: true,
        field: 'location',
        onSettled: (r) => {
          locationPending -= 1;
          if (r.ok) return;
          // A later tap stays the queued one and the field already shows it; otherwise go back to what is stored.
          if (queuedKey === key) {
            queuedKey = savedKey;
            // Once stopped nothing can store a typed name: it stays, to be read and copied (design 7.4.8).
            if (!(ctx.stopped() && st.location.choice.kind === 'new')) showLocation(savedKey);
          }
        },
      },
    );
  };

  const fields = createEntryFields(ctx, {
    defaultLocation: o.defaultLocation,
    zone: o.zone,
    homeZone: o.homeZone,
    initial,
    showTime: false,
    onChange: onLocationChange,
    ...(o.optionalBefore ? { optionalBefore: o.optionalBefore } : {}),
    ...(o.mainLocation ? { mainLocation: true } : {}),
  });
  fields.optionalEl.addEventListener('focusout', () => void flush());

  const unstoredPlace = () => {
    const { location } = fields.state();
    return ctx.stopped() && location.choice.kind === 'new' && JSON.stringify(location) !== savedKey;
  };
  const unsaved = () => normalizeComment(fields.state().comment) !== savedComment || fields.pendingPlace() || unstoredPlace();

  // Only a field with no write of its own waiting and nothing typed in it is replaced. The saved value moves with what is
  // shown, so a later blur or Stop never writes the old one back.
  const refresh = (stored: { location: LocationRef; comment: string }) => {
    const { location, comment } = fields.state();
    if (commentPending === 0 && stored.comment !== savedComment && normalizeComment(comment) === savedComment) {
      savedComment = commentSeen = stored.comment;
      commentEdited();
      fields.setComment(stored.comment);
    }
    const moved = stored.location.placeId !== savedLocation.placeId || stored.location.name !== savedLocation.name;
    if (moved && locationPending === 0 && JSON.stringify(location) === savedKey && !fields.pendingPlace()) {
      const next: FormState['location'] = { choice: choiceFromRef(stored.location), makeDefault: false };
      savedLocation = stored.location;
      savedKey = queuedKey = JSON.stringify(next);
      defaultApplied = false;
      fields.setLocation(next);
    }
  };

  return { fields, fail, flush, unsaved, refresh };
}
