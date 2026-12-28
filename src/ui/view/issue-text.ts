// Issue -> plain sentence (design 4.6). App text only, never user text.
import type { EntryKind } from '../../domain/types';
import type { Issue } from '../../domain/validate';

const NOT_STORABLE = "This text has characters the app can't store.";
const NO_NAME = 'Type a place name.';
const AFTER_SWITCH = 'The start must be before the first side switch.';
const NAME_LEN = 'Place names are 1 to 80 characters.';

const TEXT: Record<string, string> = {
  'start/future': 'That time is in the future.',
  'end/future': 'That time is in the future.',
  'end/before-start': 'The end is before the start.',
  'end/after-last-switch': 'The end must be after the last side switch.',
  'end/too-long': "That's over 24 hours. Check the start and end.",
  'start/required': 'Set when the sleep started.',
  'start/too-old': 'Use Past feed for older feeds.',
  'start/too-old-sleep': 'Use Past sleep for older sleeps.',
  'start/too-old-outing': 'Use Past outing for older outings.',
  'details.settleMinutes/bad-value': 'Enter whole minutes, 0 to 240.',
  'start/not-set': 'Set when the feed started.',
  'details.segments/required': 'Add at least one side.',
  'details.segments/count': 'A feed can have up to 20 sides.',
  'details.segments/zero-length': 'Each side must end after it starts.',
  'details.segments.minutes/out-of-range': 'Minutes are 1 to 120 for each side.',
  'details.amount/bad-value': 'Enter the amount as a number.',
  'details.amount.value/too-many-decimals': 'Use up to 2 decimal places.',
  'location/place-unavailable': 'That place is no longer saved.',
  'details.amount/required': 'Enter the amount.',
  'details.milk/bad-value': 'Choose breast milk or formula.',
  'details.type/bad-value': 'Choose nap or night.',
  'details.food/required': 'Enter the food.',
  'details.food/length': 'Food names are up to 80 characters.',
  'details.food/no-visible': 'Type a food name.',
  'details.liking/required': 'Choose how much baby liked it.',
  'name/duplicate': 'You already have a place with that name.',
  'name/length': NAME_LEN,
  'name/no-visible': NO_NAME,
  'name/not-normalized': NOT_STORABLE,
  'location/length': NAME_LEN,
  'location/no-visible': NO_NAME,
  'location/not-normalized': NOT_STORABLE,
  'comment/too-long': 'Comments are up to 1,000 characters.',
  'comment/not-normalized': NOT_STORABLE,
  'start/after-first-switch': AFTER_SWITCH,
  'details.segments.end/before-start': AFTER_SWITCH,
};

/** Texts that differ for an outing, which is a timer like sleep (design outings-and-growth.md 7.4). */
const OUTING_TEXT: Record<string, string> = {
  'start/required': 'Set when the outing started.',
  'details.type/bad-value': 'Choose outing or walk.',
};

export const ENTRY_GONE_TEXT = {
  deleted: 'This entry was deleted.',
  'wrong-kind': "This entry can't be edited on this screen.",
  'load-error': "Couldn't load this entry. Try again.",
} as const;

export const UNDO_REFUSED_TEXT = 'The start was changed on another screen, so Undo was not applied.';
export const LATE_WRITE_TEXT = "A change to the running timer wasn't saved.";

export const TEMP_DEFAULT_TEXT = 'This place is the default for new entries. Clear the default first.';

export function issueText(issue: Issue, ctx: { unit?: 'oz' | 'ml'; kind?: EntryKind } = {}): string {
  const key = `${issue.field.replace(/\[\d+\]/g, '')}/${issue.code}`;
  if (key === 'details.amount.value/out-of-range') {
    if (ctx.kind === 'solids') return ctx.unit === 'ml' ? 'Between 3 and 500 ml.' : 'Between 0.1 and 16 oz.';
    return ctx.unit === 'ml' ? 'Between 5 and 1,000 ml.' : 'Between 0.5 and 32 oz.';
  }
  return (ctx.kind === 'outing' ? OUTING_TEXT[key] : undefined) ?? TEXT[key] ?? 'Please check this field.';
}
