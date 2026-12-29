// Shared entry form state and checks (design entry-logging-ui 3.4, 3.7, 4.3, 4.5). Pure.
import { COMMENT_MAX, PLACE_NAME_MAX } from '../../domain/limits';
import type { Entry, EntryKind, LocationRef, Uuid } from '../../domain/types';
import { hasVisibleChar, normalizeComment, normalizePlaceName } from '../../domain/text';
import { validateEntry } from '../../domain/validate';
import type { Issue } from '../../domain/validate';
import type { NewEntryInput, TimerInput } from '../../repo/entries';
import type { SettingsRepository } from '../../repo/settings';
import { checkTime, resolveTime } from './time-vm';
import type { TimeChoice } from './time-vm';

export type LocationChoice =
  | { kind: 'saved'; placeId: 'home' | Uuid; name: string }
  | { kind: 'new'; name: string }
  | { kind: 'snapshot'; ref: LocationRef };

export interface LocationFieldState {
  choice: LocationChoice;
  makeDefault: boolean;
}

export interface FormState {
  time: TimeChoice;
  location: LocationFieldState;
  comment: string;
}

export function choiceFromRef(ref: LocationRef): LocationChoice {
  return ref.placeId === null ? { kind: 'snapshot', ref } : { kind: 'saved', placeId: ref.placeId, name: ref.name };
}

export function initialFormState(defaultLocation: LocationRef): FormState {
  return { time: { mode: 'now' }, location: { choice: choiceFromRef(defaultLocation), makeDefault: false }, comment: '' };
}

export function isDirty(state: FormState, initial: FormState): boolean {
  return JSON.stringify(state) !== JSON.stringify(initial);
}

/** The client-side checks a parent can fix on the form. validateEntry stays the authority.
 *  `stored`: an edit's start, which may lie ahead of this clock and is checked only once changed (#230). */
export function checkCommon(state: FormState, now: number, stored?: number): Issue[] {
  const at = resolveTime(state.time);
  const issues: Issue[] = at === stored ? [] : checkTime('start', at, now);
  const c = state.location.choice;
  if (c.kind === 'new') {
    const n = normalizePlaceName(c.name);
    if (c.name.length === 0) issues.push({ field: 'location', code: 'length' });
    else if (n.length === 0 || !hasVisibleChar(n)) issues.push({ field: 'location', code: 'no-visible' });
    else if (n.length > PLACE_NAME_MAX) issues.push({ field: 'location', code: 'length' });
  }
  if (normalizeComment(state.comment).length > COMMENT_MAX) issues.push({ field: 'comment', code: 'too-long' });
  return issues;
}

/** A typed place becomes a saved place only here, at save time. */
export async function resolveLocation(
  choice: LocationChoice,
  settings: Pick<SettingsRepository, 'findOrAddPlace'>,
): Promise<LocationRef> {
  switch (choice.kind) {
    case 'saved':
      return { placeId: choice.placeId, name: choice.name };
    case 'snapshot':
      return choice.ref;
    case 'new': {
      const { place } = await settings.findOrAddPlace(choice.name);
      return { placeId: place.id, name: place.name };
    }
  }
}

/** What startBreastFeed / startSleep get from the chooser: the time chip, location and comment (start omitted for "now"). */
export function buildTimerInput(state: FormState, location: LocationRef): TimerInput {
  const start = resolveTime(state.time);
  return { ...(start !== undefined ? { start } : {}), location, comment: normalizeComment(state.comment) };
}

export type DiaperType = 'wet' | 'dirty' | 'both';

export function buildDiaperInput(type: DiaperType, state: FormState, location: LocationRef): NewEntryInput {
  const start = resolveTime(state.time);
  return {
    kind: 'diaper',
    details: { type },
    ...(start !== undefined ? { start } : {}),
    location,
    comment: normalizeComment(state.comment),
  };
}

/** Why a screen of `routeKind` cannot show entry `e` (design 6.5, #35). A kind mismatch is reported first.
 *  'unreadable' is anything validateEntry (import mode: structure only, no "not in the future" check) refuses. */
export function editBlock(e: unknown, routeKind: EntryKind): 'ok' | 'wrong-kind' | 'unreadable' {
  if (typeof e !== 'object' || e === null || Array.isArray(e)) return 'unreadable';
  const rec = e as { kind?: unknown };
  if (rec.kind !== 'diaper' && rec.kind !== 'feed' && rec.kind !== 'sleep' && rec.kind !== 'solids' && rec.kind !== 'growth' && rec.kind !== 'outing') {
    return 'unreadable';
  }
  if (rec.kind !== routeKind) return 'wrong-kind';
  try {
    return validateEntry(e as Entry, { now: 0, mode: 'import' }).length === 0 ? 'ok' : 'unreadable';
  } catch {
    return 'unreadable';
  }
}

/** True only for a record of the route's kind that passes validateEntry in import mode. */
export function canEdit(e: unknown, routeKind: EntryKind): boolean {
  return editBlock(e, routeKind) === 'ok';
}
