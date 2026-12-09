// #6 validation messages (design 4.5, 4.6): F-06.14. App text only, never user text.
// ASSUMPTION: issueText(issue, { unit }) gains the optional context from design 4.6.
import { describe, expect, test } from 'vitest';
import { issueText } from '../../../src/ui/view/issue-text';

const FALLBACK = 'Please check this field.';
const t = (field: string, code: string, unit?: 'oz' | 'ml') => issueText({ field, code }, { unit });

describe('F-06.14 issueText', () => {
  test.each([
    ['start', 'future', 'That time is in the future.'],
    ['end', 'future', 'That time is in the future.'],
    ['end', 'before-start', 'The end is before the start.'],
    ['end', 'too-long', "That's over 24 hours. Check the start and end."],
    ['location', 'length', 'Place names are 1 to 80 characters.'],
    ['location', 'no-visible', 'Type a place name.'],
    ['comment', 'too-long', 'Comments are up to 1,000 characters.'],
    ['details.amount', 'required', 'Enter the amount.'],
    ['details.milk', 'bad-value', 'Choose breast milk or formula.'],
    ['details.type', 'bad-value', 'Choose nap or night.'],
    ['start', 'required', 'Set when the sleep started.'],
    ['name', 'duplicate', 'You already have a place with that name.'],
  ])('F-06.14 %s/%s gives its sentence', (field, code, text) => {
    expect(t(field, code)).toBe(text);
  });
  test('F-06.14 amount out of range names the range in the unit in use', () => {
    expect(t('details.amount.value', 'out-of-range', 'oz')).toBe('Between 0.5 and 32 oz.');
    expect(t('details.amount.value', 'out-of-range', 'ml')).toBe('Between 5 and 1,000 ml.');
  });
  test('F-06.14 the not-normalized code reads as app text', () => {
    expect(t('comment', 'not-normalized')).toBe("This text has characters the app can't store.");
  });
  test('F-06.14 an unknown code falls back', () => {
    expect(t('zzz', 'nope')).toBe(FALLBACK);
  });
});
