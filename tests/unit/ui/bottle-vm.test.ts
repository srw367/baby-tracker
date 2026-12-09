// #7 bottle view model (design entry-logging-ui 4.5, 6.3, 10): F-01.9, F-01.10.
// A bottle is a point in time with a required amount (positive, at most 32 oz or 1,000 ml), breast milk or
// formula, no timer, and oz by default (F-13 hook: units 'us' -> oz, 'metric' -> ml).
//
// API ASSUMPTIONS, src/ui/view/bottle-vm.ts (design 6.3 gives volumeInput; the rest is named here for the sw-engineer):
//   volumeInput(units: 'us' | 'metric'): { unit, step, min, max }                         (design 6.3, exact)
//   parseAmount(text: string, unit: 'oz' | 'ml'): { value: number } | { issue: Issue }
//       "4" -> 4, "4.5" -> 4.5, "4,5" -> 4.5; blank or spaces -> { field: 'details.amount', code: 'required' };
//       non-numeric, zero, negative, below min or above max -> an issue (out of range:
//       { field: 'details.amount.value', code: 'out-of-range' }, the code issueText already knows)
//   checkBottle(d: { milk: 'breast_milk' | 'formula' | null; amountText: string }, unit): Issue[]
//       milk missing -> { field: 'details.milk', code: 'bad-value' }; amount issues as parseAmount
//   buildBottleInput(d: { milk; amount: { value, unit } }, state: FormState, location: LocationRef): NewEntryInput
//   buildRepeatBottleInput(last: FeedEntry, state: FormState, location: LocationRef): NewEntryInput
//   repeatBottleLabel(last: FeedEntry): string                                              "Repeat last bottle . 4 oz formula"
//   prefillBottle(last: FeedEntry | undefined, unit): { milk: 'breast_milk' | 'formula' | null; amountText: string }
import { describe, expect, test } from 'vitest';
import { validateEntry } from '../../../src/domain/validate';
import {
  buildBottleInput,
  buildRepeatBottleInput,
  checkBottle,
  parseAmount,
  prefillBottle,
  repeatBottleLabel,
  volumeInput,
} from '../../../src/ui/view/bottle-vm';
import { initialFormState } from '../../../src/ui/view/entry-form-vm';
import { chooseOffset } from '../../../src/ui/view/time-vm';
import { issueText } from '../../../src/ui/view/issue-text';
import { buildBottle, HOME_LOCATION, MIN, NOW, NY } from '../../fixtures/builders';
import { openHarness } from '../../fixtures/harness';

const HOME = HOME_LOCATION;
const PARK = { placeId: null, name: 'Park' };
const form = () => initialFormState(HOME);

describe('F-01.9 volumeInput: oz by default, ml for metric', () => {
  test('F-01.9 us units: oz, step 0.5, from 0.5 to 32', () => {
    expect(volumeInput('us')).toEqual({ unit: 'oz', step: 0.5, min: 0.5, max: 32 });
  });
  test('F-01.9 metric units: ml, step 10, from 5 to 1000', () => {
    expect(volumeInput('metric')).toEqual({ unit: 'ml', step: 10, min: 5, max: 1000 });
  });
});

describe('F-01.9 parseAmount: decimal text to a number', () => {
  test.each([
    ['4', 4],
    ['4.5', 4.5],
    ['4,5', 4.5],
    [' 3 ', 3],
    ['0.5', 0.5],
    ['32', 32],
    ['2.25', 2.25],
  ])('F-01.9 oz text %j is %s', (text, value) => {
    expect(parseAmount(text, 'oz')).toEqual({ value });
  });
  test.each([
    ['120', 120],
    ['5', 5],
    ['1000', 1000],
    ['62,5', 62.5],
  ])('F-01.9 ml text %j is %s', (text, value) => {
    expect(parseAmount(text, 'ml')).toEqual({ value });
  });
  test.each(['', '   ', '\n'])('F-01.9 blank text %j is the "required" issue (message "Enter the amount.")', (text) => {
    const r = parseAmount(text, 'oz');
    expect(r).toEqual({ issue: { field: 'details.amount', code: 'required' } });
    expect(issueText((r as { issue: { field: string; code: string } }).issue)).toBe('Enter the amount.');
  });
  test.each(['0', '0.4', '-1', '-4', '32.5', '33', '1000'])('F-01.9 oz text %j is out of range (amount must be positive, 0.5 to 32)', (text) => {
    const r = parseAmount(text, 'oz');
    expect(r).toEqual({ issue: { field: 'details.amount.value', code: 'out-of-range' } });
  });
  test.each(['0', '4', '1001', '5000', '-10'])('F-01.9 ml text %j is out of range (5 to 1,000)', (text) => {
    expect(parseAmount(text, 'ml')).toEqual({ issue: { field: 'details.amount.value', code: 'out-of-range' } });
  });
  test.each(['abc', '4 oz', '4..5', 'NaN', 'Infinity', '4;5'])('F-01.9 non-numeric text %j gives an issue, never a number', (text) => {
    const r = parseAmount(text, 'oz');
    expect(r).toHaveProperty('issue');
    expect(r).not.toHaveProperty('value');
  });
  test('F-01.9 the out-of-range message names the unit in use', () => {
    const oz = parseAmount('40', 'oz') as { issue: { field: string; code: string } };
    const ml = parseAmount('2000', 'ml') as { issue: { field: string; code: string } };
    expect(issueText(oz.issue, { unit: 'oz' })).toBe('Between 0.5 and 32 oz.');
    expect(issueText(ml.issue, { unit: 'ml' })).toBe('Between 5 and 1,000 ml.');
  });
});

describe('F-01.13 checkBottle: the amount is required and the milk must be chosen', () => {
  test('F-01.13 no amount -> "required"; the form can not save', () => {
    expect(checkBottle({ milk: 'formula', amountText: '' }, 'oz')).toEqual([{ field: 'details.amount', code: 'required' }]);
  });
  test('F-01.13 no milk chosen -> details.milk bad-value ("Choose breast milk or formula.")', () => {
    const issues = checkBottle({ milk: null, amountText: '4' }, 'oz');
    expect(issues).toEqual([{ field: 'details.milk', code: 'bad-value' }]);
    expect(issueText(issues[0]!)).toBe('Choose breast milk or formula.');
  });
  test('F-01.13 both missing -> both issues', () => {
    expect(checkBottle({ milk: null, amountText: '' }, 'oz')).toHaveLength(2);
  });
  test('F-01.13 4 oz formula and 90 ml breast milk are clean', () => {
    expect(checkBottle({ milk: 'formula', amountText: '4' }, 'oz')).toEqual([]);
    expect(checkBottle({ milk: 'breast_milk', amountText: '90' }, 'ml')).toEqual([]);
  });
  test('F-01.13 40 oz is out of range', () => {
    expect(checkBottle({ milk: 'formula', amountText: '40' }, 'oz')).toEqual([{ field: 'details.amount.value', code: 'out-of-range' }]);
  });
});

describe('F-01.13 buildBottleInput', () => {
  test('F-01.13 4 oz formula builds { kind: feed, details: bottle } with the common fields and no timer fields', () => {
    const input = buildBottleInput({ milk: 'formula', amount: { value: 4, unit: 'oz' } }, { ...form(), comment: ' note ' }, PARK);
    expect(input).toMatchObject({
      kind: 'feed',
      details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } },
      location: PARK,
      comment: 'note',
    });
    expect(input.end).toBeUndefined(); // a bottle is a point in time
    expect(input.start).toBeUndefined(); // time "now": the repository stamps now()
  });
  test('F-01.13 a time chip sets start; metric bottle keeps its unit exactly (no conversion)', () => {
    const s = { ...form(), time: chooseOffset(30, NOW) };
    const input = buildBottleInput({ milk: 'breast_milk', amount: { value: 90, unit: 'ml' } }, s, HOME);
    expect(input.start).toBe(NOW - 30 * MIN);
    expect(input.details).toEqual({ method: 'bottle', milk: 'breast_milk', amount: { value: 90, unit: 'ml' } });
  });
  test('F-01.13 the built input saves as a valid, non-running bottle (user mode), 4 oz formula', async () => {
    const h = await openHarness();
    const { entry } = await h.entries.create(buildBottleInput({ milk: 'formula', amount: { value: 4, unit: 'oz' } }, form(), HOME));
    expect(validateEntry(entry, { now: NOW, mode: 'user' })).toEqual([]);
    expect(entry).toMatchObject({ kind: 'feed', running: 0, end: null, endZone: null, start: NOW, startZone: NY });
    expect(entry.details).toEqual({ method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } });
  });
});

describe('F-01.10 Repeat last bottle', () => {
  const last = buildBottle({ details: { method: 'bottle', milk: 'formula', amount: { value: 4.5, unit: 'oz' } } });

  test('F-01.10 milk and amount are copied exactly; start is omitted (now); the chooser location and comment are used', () => {
    const input = buildRepeatBottleInput(last, { ...form(), comment: 'night bottle' }, PARK);
    expect(input).toMatchObject({
      kind: 'feed',
      details: { method: 'bottle', milk: 'formula', amount: { value: 4.5, unit: 'oz' } },
      location: PARK,
      comment: 'night bottle',
    });
    expect(input.start).toBeUndefined();
    expect(input.end).toBeUndefined();
  });
  test('F-01.10 the copy keeps the unit of the last bottle even when it is ml (no conversion)', () => {
    const ml = buildBottle({ details: { method: 'bottle', milk: 'breast_milk', amount: { value: 120, unit: 'ml' } } });
    expect(buildRepeatBottleInput(ml, form(), HOME).details).toEqual({ method: 'bottle', milk: 'breast_milk', amount: { value: 120, unit: 'ml' } });
  });
  test('F-01.10 the chooser time chip applies to the repeat (-15 min)', () => {
    expect(buildRepeatBottleInput(last, { ...form(), time: chooseOffset(15, NOW) }, HOME).start).toBe(NOW - 15 * MIN);
  });
  test('F-01.10 the input does not carry the old entry id, times or comment', () => {
    const noisy = buildBottle({ id: '99999999-9999-4999-8999-999999999999', comment: 'old', start: NOW - 5 * 60 * MIN });
    const input = buildRepeatBottleInput(noisy, form(), HOME) as unknown as Record<string, unknown>;
    expect(input.id).toBeUndefined();
    expect(input.comment).toBe('');
    expect(input.start).toBeUndefined();
  });
  test('F-01.10 the repeat saves as a second bottle equal to the first, and is valid', async () => {
    const h = await openHarness();
    const first = await h.entries.create(buildBottleInput({ milk: 'formula', amount: { value: 4, unit: 'oz' } }, form(), HOME));
    h.clock.advance(3 * 60 * MIN);
    const lastOne = (await h.entries.latestBottle())!;
    expect(lastOne.id).toBe(first.entry.id);
    const second = await h.entries.create(buildRepeatBottleInput(lastOne, form(), HOME));
    expect(second.entry.id).not.toBe(first.entry.id);
    expect(second.entry.details).toEqual(first.entry.details);
    expect(second.entry.start).toBe(NOW + 3 * 60 * MIN);
    expect(validateEntry(second.entry, { now: h.clock.t, mode: 'user' })).toEqual([]);
  });
  test('F-01.10 the label shows amount and milk: "Repeat last bottle · 4 oz formula"', () => {
    const l = (milk: 'formula' | 'breast_milk', value: number, unit: 'oz' | 'ml') =>
      repeatBottleLabel(buildBottle({ details: { method: 'bottle', milk, amount: { value, unit } } }));
    expect(l('formula', 4, 'oz')).toBe('Repeat last bottle · 4 oz formula');
    expect(l('formula', 4.5, 'oz')).toBe('Repeat last bottle · 4.5 oz formula');
    expect(l('breast_milk', 90, 'ml')).toBe('Repeat last bottle · 90 ml breast milk');
  });
});

describe('F-01.9 prefillBottle: the Bottle... form starts from the last bottle', () => {
  const last = buildBottle({ details: { method: 'bottle', milk: 'formula', amount: { value: 4, unit: 'oz' } } });
  test('F-01.9 same unit: amount and milk come from the last bottle', () => {
    expect(prefillBottle(last, 'oz')).toEqual({ milk: 'formula', amountText: '4' });
  });
  test('F-01.9 a decimal amount shows with a point', () => {
    const half = buildBottle({ details: { method: 'bottle', milk: 'breast_milk', amount: { value: 3.5, unit: 'oz' } } });
    expect(prefillBottle(half, 'oz')).toEqual({ milk: 'breast_milk', amountText: '3.5' });
  });
  test('F-01.9 the last bottle is in the other unit: the amount is empty (never converted or mislabelled)', () => {
    expect(prefillBottle(last, 'ml').amountText).toBe('');
  });
  test('F-01.9 no previous bottle: no milk chosen and no amount', () => {
    expect(prefillBottle(undefined, 'oz')).toEqual({ milk: null, amountText: '' });
  });
});
