// Solids view model (solids.md 3, 6, 7.2, 11). Pure. A solids entry is a point in time with a food, a liking, an amount
// (a 1-5 scale or a volume, whichever is entered), a reaction and what it was mixed with. The repository's validateEntry
// stays the authority; these checks only let the form show a message next to the field.
import { FOOD_NAME_MAX, SCALE_MAX, SOLIDS_VOLUME_MAX, SOLIDS_VOLUME_MIN } from '../../domain/limits';
import { foodKey } from '../../domain/foods';
import { hasVisibleChar, normalizeFoodName } from '../../domain/text';
import type { LocationRef, SolidsDetails, SolidsEntry } from '../../domain/types';
import { solidsDetailsIssues, validateEntry } from '../../domain/validate';
import type { Issue } from '../../domain/validate';
import type { EntryPatch, NewEntryInput } from '../../repo/entries';
import { parseVolumeText } from './bottle-vm';
import type { FormState } from './entry-form-vm';
import { choiceFromRef } from './entry-form-vm';
import { resolveTime } from './time-vm';
import { normalizeComment } from '../../domain/text';

export type Reaction = SolidsDetails['reaction'];
export type MixedWith = NonNullable<SolidsDetails['mixedWith']>;
export type SolidsUnit = 'oz' | 'ml';

export const SCALE_VALUES = [1, 2, 3, 4, 5] as const;
export const LIKING_QUESTION = 'How much did baby like it?';
export const AMOUNT_QUESTION = 'How much did baby eat?';
/** End labels under the 1-5 buttons; 2 to 4 show numbers only. */
export const LIKING_LABELS = { 1: 'Refused it', 5: 'Loved it' } as const;
export const AMOUNT_LABELS = { 1: 'A taste', 5: 'All of it' } as const;
export const REACTIONS: readonly Reaction[] = ['none', 's', 'm', 'l'];
export const REACTION_LABEL: Record<Reaction, string> = { none: 'None', s: 'S', m: 'M', l: 'L' };
export const MIXED_WITH: readonly MixedWith[] = ['nothing', 'formula', 'breast_milk', 'other'];
export const MIXED_LABEL: Record<MixedWith, string> = { nothing: 'Nothing', formula: 'Formula', breast_milk: 'Breast milk', other: 'Other' };
const MIXED_SUMMARY: Record<MixedWith, string> = { nothing: 'Not mixed', formula: 'With formula', breast_milk: 'With breast milk', other: 'Mixed with other' };

/** #323 (solids.md 17): the words of "Save and add another food". */
export const ADD_ANOTHER_LABEL = 'Save and add another food';
export const ANOTHER_TITLE = 'Another food';
export const SAVED_PREFIX = 'Saved: ';

/** The form for the next food of a meal: the time and place of the one just saved, nothing else. */
export function nextFoodForm(last: SolidsEntry): FormState {
  return { time: { mode: 'at', at: last.start, via: 'picker' }, location: { choice: choiceFromRef(last.location), makeDefault: false }, comment: '' };
}

/** The recent foods without those of the meal so far (`done`), at most `max`. */
export function otherFoods(names: string[], done: SolidsEntry[], max: number): string[] {
  const eaten = new Set(done.map((e) => foodKey(e.details.food)));
  return names.filter((n) => !eaten.has(foodKey(n))).slice(0, max);
}

export interface SolidsFormState {
  food: string; // raw input text
  liking: number | null;
  amountType: 'scale' | 'volume';
  scale: number | null;
  volumeText: string; // raw text, in volumeUnit
  volumeUnit: SolidsUnit; // units setting (new) or stored unit (edit)
  reaction: Reaction;
  mixedWith: MixedWith | null;
}

export type SolidsVolumeInput =
  | { unit: 'oz'; step: 0.25; min: 0.1; max: 16; blankStart: 1 }
  | { unit: 'ml'; step: 5; min: 3; max: 500; blankStart: 30 };

export function solidsVolumeInput(units: 'us' | 'metric'): SolidsVolumeInput {
  return units === 'metric'
    ? { unit: 'ml', step: 5, min: SOLIDS_VOLUME_MIN.ml, max: SOLIDS_VOLUME_MAX.ml, blankStart: 30 }
    : { unit: 'oz', step: 0.25, min: SOLIDS_VOLUME_MIN.oz, max: SOLIDS_VOLUME_MAX.oz, blankStart: 1 };
}
const specFor = (unit: SolidsUnit): SolidsVolumeInput => solidsVolumeInput(unit === 'ml' ? 'metric' : 'us');

export function initialSolidsState(i: { units: 'us' | 'metric'; last?: SolidsEntry | undefined; editing?: SolidsEntry | undefined }): SolidsFormState {
  const unit: SolidsUnit = i.units === 'metric' ? 'ml' : 'oz';
  const blank: SolidsFormState = { food: '', liking: null, amountType: 'scale', scale: null, volumeText: '', volumeUnit: unit, reaction: 'none', mixedWith: null };
  if (i.editing) {
    const d = i.editing.details;
    const a = d.amount;
    return {
      ...blank,
      food: d.food,
      liking: d.liking,
      reaction: d.reaction,
      mixedWith: d.mixedWith,
      ...(a === null
        ? {}
        : a.unit === 'scale'
          ? { amountType: 'scale' as const, scale: a.value }
          : { amountType: 'volume' as const, volumeText: String(a.value), volumeUnit: a.unit }),
    };
  }
  const lastAmount = i.last?.details.amount;
  return lastAmount && lastAmount.unit !== 'scale' ? { ...blank, amountType: 'volume' } : blank;
}

/** One stepper tap on the volume text: blank or unreadable text starts at 1 oz / 30 ml, then moves by the step, clamped. */
export function stepSolidsVolume(text: string, dir: 1 | -1, unit: SolidsUnit): string {
  const s = specFor(unit);
  const a = parseVolumeText(text, s.min, s.max);
  const value = 'value' in a ? a.value + dir * s.step : dir > 0 ? s.blankStart : s.min;
  return String(Math.min(s.max, Math.max(s.min, Math.round(value * 100) / 100)));
}

/** Client checks. Never echoes what was typed. */
export function checkSolids(s: SolidsFormState): Issue[] {
  const issues: Issue[] = [];
  const food = normalizeFoodName(s.food);
  if (food.length === 0) issues.push({ field: 'details.food', code: 'required' });
  else if (food.length > FOOD_NAME_MAX) issues.push({ field: 'details.food', code: 'length' });
  else if (!hasVisibleChar(food)) issues.push({ field: 'details.food', code: 'no-visible' });
  if (s.liking === null) issues.push({ field: 'details.liking', code: 'required' });
  if (s.amountType === 'scale') {
    if (s.scale === null) issues.push({ field: 'details.amount', code: 'required' });
  } else {
    const spec = specFor(s.volumeUnit);
    const a = parseVolumeText(s.volumeText, spec.min, spec.max);
    if ('issue' in a) issues.push(a.issue);
  }
  return issues;
}

function amountOf(s: SolidsFormState): SolidsDetails['amount'] {
  if (s.amountType === 'scale') return s.scale === null ? null : { value: s.scale, unit: 'scale' };
  const spec = specFor(s.volumeUnit);
  const a = parseVolumeText(s.volumeText, spec.min, spec.max);
  return 'value' in a ? { value: a.value, unit: s.volumeUnit } : null;
}

function detailsOf(s: SolidsFormState): SolidsDetails {
  return { food: normalizeFoodName(s.food), liking: s.liking, reaction: s.reaction, amount: amountOf(s), mixedWith: s.mixedWith };
}

/** Only the amount type that is shown is saved; "Now" omits `start` so the repository stamps the time. */
export function buildSolidsInput(s: SolidsFormState, form: FormState, location: LocationRef): NewEntryInput {
  const start = resolveTime(form.time);
  return {
    kind: 'solids',
    details: detailsOf(s),
    ...(start !== undefined ? { start } : {}),
    location,
    comment: normalizeComment(form.comment),
  };
}

/** The edit patch: only what changed; `details` goes whole. */
export function buildSolidsPatch(s: SolidsFormState, e: SolidsEntry, form: FormState, initialForm: FormState, location: LocationRef, now: number): EntryPatch {
  const patch: EntryPatch = {};
  const details = detailsOf(s);
  if (JSON.stringify(details) !== JSON.stringify(e.details)) patch.details = details;
  if (JSON.stringify(form.time) !== JSON.stringify(initialForm.time)) patch.start = resolveTime(form.time) ?? now;
  if (location.placeId !== e.location.placeId || location.name !== e.location.name) patch.location = location;
  const comment = normalizeComment(form.comment);
  if (comment !== e.comment) patch.comment = comment;
  return patch;
}

export function isSolidsDirty(s: SolidsFormState, initial: SolidsFormState): boolean {
  return JSON.stringify(s) !== JSON.stringify(initial);
}

/** Timeline detail parts, app text only (the food is not in them). [] for anything that fails the solids rules; never throws. */
export function solidsSummary(d: unknown): string[] {
  try {
    if (solidsDetailsIssues(d).length > 0) return [];
    const x = d as SolidsDetails;
    const out: string[] = [];
    if (x.liking !== null) out.push(`Liked ${x.liking}/${SCALE_MAX}`);
    if (x.amount !== null) out.push(x.amount.unit === 'scale' ? `Ate ${x.amount.value}/${SCALE_MAX}` : `Ate ${x.amount.value} ${x.amount.unit}`);
    if (x.mixedWith !== null) out.push(MIXED_SUMMARY[x.mixedWith]);
    if (x.reaction !== 'none') out.push(`Reaction ${x.reaction.toUpperCase()}`);
    return out;
  } catch {
    return [];
  }
}

/** A solids record the edit form can show: kind solids, not deleted, structure valid (import mode: no clock rule). Never throws. */
export function isUsableSolids(record: unknown): record is SolidsEntry {
  try {
    if (typeof record !== 'object' || record === null || Array.isArray(record)) return false;
    const r = record as { kind?: unknown; deleted?: unknown };
    if (r.kind !== 'solids' || r.deleted !== 0) return false;
    return validateEntry(record as SolidsEntry, { now: 0, mode: 'import' }).length === 0;
  } catch {
    return false;
  }
}

