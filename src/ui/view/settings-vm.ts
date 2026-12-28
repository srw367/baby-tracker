// What Settings holds that was typed and not stored (#177, #199), and who is told about it. No DOM.
import type { PlaceRecord } from '../../domain/types';
import { normalizePlaceName } from '../../domain/text';
import type { FormGuard } from '../../sw/client';
import { matchPlace } from './places-vm';

export interface SettingsText {
  rename: { original: string; text: string } | null;
  add: string;
  name: string;
  nameDirty: boolean;
  storedName: string;
  places: PlaceRecord[];
}

/** The text each field's write under way was given. */
export interface Sending {
  rename: string | null;
  add: string | null;
  name: string | null;
}

/** Whether `a` would be stored as something else than `b`. Blanks alone are nothing. */
export const sameName = (a: string, b: string): boolean => normalizePlaceName(a) === normalizePlaceName(b);

/** The open rename holds a name that is neither stored nor being saved. An emptied box holds none. */
export const renameChanged = (r: { original: string; text: string }, sending: string | null): boolean =>
  normalizePlaceName(r.text) !== '' && !sameName(r.text, r.original) && (sending === null || !sameName(r.text, sending));

function typed(t: SettingsText, skip: Partial<Sending>): boolean {
  const name = t.name.trim();
  return (
    (t.rename !== null && renameChanged(t.rename, skip.rename ?? null)) ||
    // A name that matches a stored place can't be added again, so nothing is lost with it.
    (normalizePlaceName(t.add) !== '' && t.add !== skip.add && !matchPlace(t.places, t.add)) ||
    (t.nameDirty && name !== t.storedName && name !== skip.name)
  );
}

/**
 * One registration for the three text fields: leaving, an upgrade elsewhere or an app update must not drop what was typed.
 * Text being saved asks nothing on leaving (#177); an app update's own reload still waits for it (#153).
 */
export function guardSettingsText(
  forms: Pick<FormGuard, 'register'>,
  read: () => SettingsText,
  sending: Sending,
  confirmLeave: (proceed: () => void) => void,
): () => void {
  return forms.register(
    () => typed(read(), sending),
    confirmLeave,
    () => typed(read(), {}),
  );
}
