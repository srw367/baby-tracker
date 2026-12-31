// #33 solids (docs/design/solids.md 3, 6.5, 7.2, 11, 13): src/ui/view/solids-vm.ts and issueText ctx.kind.
// F-18.15 to F-18.19, P-09.S17 (pure part). Signatures are the ones in solids.md 11. Synthetic data only.
import { describe, expect, test } from 'vitest';
import { volumeInput } from '../../../src/ui/view/bottle-vm';
import { buildSolidsInput, buildSolidsPatch, checkSolids, initialSolidsState, isUsableSolids, nextFoodForm, otherFoods, solidsSummary, solidsVolumeInput } from '../../../src/ui/view/solids-vm';
import type { SolidsFormState } from '../../../src/ui/view/solids-vm';
import { choiceFromRef, initialFormState } from '../../../src/ui/view/entry-form-vm';
import { chooseOffset } from '../../../src/ui/view/time-vm';
import { issueText } from '../../../src/ui/view/issue-text';
import { buildSolids, HOME_LOCATION, MIN, NOW } from '../../fixtures/builders';

const form = () => initialFormState(HOME_LOCATION);
const state = (over: Partial<SolidsFormState> = {}): SolidsFormState => ({
  ...initialSolidsState({ units: 'us' }),
  food: 'Banana',
  liking: 4,
  scale: 3,
  ...over,
});
const codes = (s: SolidsFormState) => checkSolids(s).map((i) => `${i.field}/${i.code}`);
const solidsWith = (amount: unknown) => buildSolids({ details: { ...buildSolids().details, amount } as never });

describe('F-18.15 initialSolidsState', () => {
  test('F-18.15 with nothing logged: scale type, unit from the units setting, reaction none, mixedWith null, empty food, no liking', () => {
    const us = initialSolidsState({ units: 'us' });
    expect(us).toMatchObject({ food: '', liking: null, amountType: 'scale', scale: null, volumeText: '', volumeUnit: 'oz', reaction: 'none', mixedWith: null });
    expect(initialSolidsState({ units: 'metric' }).volumeUnit).toBe('ml');
  });
  test('F-18.15 the amount type comes from the last solids entry: volume -> volume, scale -> scale', () => {
    expect(initialSolidsState({ units: 'us', last: solidsWith({ value: 1.5, unit: 'oz' }) }).amountType).toBe('volume');
    expect(initialSolidsState({ units: 'us', last: solidsWith({ value: 3, unit: 'scale' }) }).amountType).toBe('scale');
    expect(initialSolidsState({ units: 'us', last: solidsWith(null) }).amountType).toBe('scale');
  });
  test('F-18.15 a new form does not copy the last food, liking or amount value', () => {
    const s = initialSolidsState({ units: 'us', last: buildSolids() });
    expect(s).toMatchObject({ food: '', liking: null, scale: null, volumeText: '' });
  });
  test('F-18.15 edit state comes from the entry and keeps the stored unit even when units is metric', () => {
    const e = buildSolids({ details: { food: 'Pear', liking: 2, reaction: 'm', amount: { value: 1.5, unit: 'oz' }, mixedWith: 'other' } });
    expect(initialSolidsState({ units: 'metric', editing: e })).toMatchObject({
      food: 'Pear', liking: 2, reaction: 'm', amountType: 'volume', volumeText: '1.5', volumeUnit: 'oz', mixedWith: 'other',
    });
  });
});

describe('F-18.15 buildSolidsInput', () => {
  test('F-18.15 scale shown: saves only { value, unit: scale }, ignoring typed volume text; "Now" omits start', () => {
    const input = buildSolidsInput(state({ amountType: 'scale', scale: 3, volumeText: '2' }), form(), HOME_LOCATION);
    expect(input).toMatchObject({ kind: 'solids', details: { food: 'Banana', liking: 4, reaction: 'none', amount: { value: 3, unit: 'scale' }, mixedWith: null }, location: HOME_LOCATION });
    expect('start' in input).toBe(false);
  });
  test('F-18.15 volume shown: saves only { value, unit: oz }, ignoring the scale choice', () => {
    const input = buildSolidsInput(state({ amountType: 'volume', scale: 3, volumeText: '1,5', volumeUnit: 'oz' }), form(), HOME_LOCATION);
    expect((input.details as { amount: unknown }).amount).toEqual({ value: 1.5, unit: 'oz' });
  });
  test('F-18.15 a picked offset time sets start', () => {
    const f = { ...form(), time: chooseOffset(15, NOW) };
    expect(buildSolidsInput(state(), f, HOME_LOCATION).start).toBe(NOW - 15 * MIN);
  });
});

describe('F-18.15 buildSolidsPatch', () => {
  test('F-18.15 edit, tap Now, save stores the current time, not the old start', () => {
    const e = buildSolids({ start: NOW - 60 * MIN });
    const initial = { ...form(), time: chooseOffset(60, NOW) };
    const patch = buildSolidsPatch(state(), e, form(), initial, HOME_LOCATION, NOW);
    expect(patch.start).toBe(NOW);
  });
});

describe('F-18.16 checkSolids', () => {
  test('F-18.16 a complete form has no issues', () => {
    expect(codes(state())).toEqual([]);
  });
  test('F-18.16 empty food -> details.food/required; no liking -> details.liking/required; no scale choice -> details.amount/required', () => {
    expect(codes(state({ food: '' }))).toEqual(['details.food/required']);
    expect(codes(state({ liking: null }))).toEqual(['details.liking/required']);
    expect(codes(state({ scale: null }))).toEqual(['details.amount/required']);
  });
  test('F-18.16 blank volume -> details.amount/required; "abc" -> bad-value', () => {
    expect(codes(state({ amountType: 'volume', volumeText: '  ' }))).toEqual(['details.amount/required']);
    expect(codes(state({ amountType: 'volume', volumeText: 'abc' }))).toEqual(['details.amount/bad-value']);
  });
  test('F-18.16 "1,5" oz is accepted as 1.5', () => {
    expect(codes(state({ amountType: 'volume', volumeText: '1,5' }))).toEqual([]);
  });
  test.each([
    ['0.05', 'oz', 'details.amount.value/out-of-range'],
    ['600', 'ml', 'details.amount.value/out-of-range'],
    ['1.234', 'oz', 'details.amount.value/too-many-decimals'],
  ] as const)('F-18.16 volume %s %s -> %s', (volumeText, volumeUnit, code) => {
    expect(codes(state({ amountType: 'volume', volumeText, volumeUnit }))).toEqual([code]);
  });
  test('F-18.16 a food with only invisible characters -> details.food/no-visible; 81 characters -> details.food/length', () => {
    expect(codes(state({ food: '\u2800' }))).toEqual(['details.food/no-visible']);
    expect(codes(state({ food: 'a'.repeat(81) }))).toEqual(['details.food/length']);
  });
  test('F-18.16 no issue carries the typed text', () => {
    const issues = checkSolids(state({ food: 'a'.repeat(81), amountType: 'volume', volumeText: 'zzz-typed' }));
    expect(JSON.stringify(issues)).not.toMatch(/aaaa|zzz-typed/);
  });
});

describe('F-18.17 solidsVolumeInput', () => {
  test('F-18.17 us: oz, step 0.25, 0.1 to 16, blank start 1; metric: ml, step 5, 3 to 500, blank start 30', () => {
    expect(solidsVolumeInput('us')).toEqual({ unit: 'oz', step: 0.25, min: 0.1, max: 16, blankStart: 1 });
    expect(solidsVolumeInput('metric')).toEqual({ unit: 'ml', step: 5, min: 3, max: 500, blankStart: 30 });
  });
  test('F-18.17 the bottle input is unchanged (0.5 to 32 oz, 5 to 1,000 ml)', () => {
    expect({ us: volumeInput('us'), metric: volumeInput('metric') }).toEqual({ us: { unit: 'oz', step: 0.5, min: 0.5, max: 32 }, metric: { unit: 'ml', step: 10, min: 5, max: 1000 } });
  });
});

describe('F-18.18 solidsSummary', () => {
  test('F-18.18 liking 4, scale 3, formula, reaction m gives the four parts in order', () => {
    expect(solidsSummary({ food: 'Banana', liking: 4, reaction: 'm', amount: { value: 3, unit: 'scale' }, mixedWith: 'formula' })).toEqual([
      'Liked 4/5', 'Ate 3/5', 'With formula', 'Reaction M',
    ]);
  });
  test('F-18.18 reaction none and null fields are omitted', () => {
    expect(solidsSummary({ food: 'Banana', liking: null, reaction: 'none', amount: null, mixedWith: null })).toEqual([]);
  });
  test.each([
    ['nothing', 'Not mixed'],
    ['breast_milk', 'With breast milk'],
    ['other', 'Mixed with other'],
  ])('F-18.18 mixedWith %s -> "%s"', (mixedWith, text) => {
    expect(solidsSummary({ food: 'Banana', liking: null, reaction: 'none', amount: null, mixedWith })).toEqual([text]);
  });
  test('F-18.18 volume 1.5 oz -> "Ate 1.5 oz"; the food is never in the result', () => {
    const out = solidsSummary({ food: 'Banana', liking: null, reaction: 'none', amount: { value: 1.5, unit: 'oz' }, mixedWith: null });
    expect(out).toEqual(['Ate 1.5 oz']);
    expect(out.join(' ')).not.toContain('Banana');
  });
});

describe('P-09.S17 damaged records, pure part', () => {
  const damaged = [
    ['details null', { ...buildSolids(), details: null }],
    ['amount "x"', solidsWith('x')],
    ['liking HTML text', { ...buildSolids(), details: { ...buildSolids().details, liking: '<img src=x onerror=alert(1)>' } }],
    ['un-normalised food (U+202E)', { ...buildSolids(), details: { ...buildSolids().details, food: 'Ba\u202Enana' } }],
  ] as const;
  test.each(damaged)('P-09.S17 %s: isUsableSolids is false and solidsSummary returns [] without throwing', (_l, rec) => {
    expect(isUsableSolids(rec)).toBe(false);
    expect(solidsSummary((rec as { details: unknown }).details)).toEqual([]);
  });
  test('P-09.S17 a valid record is usable; a deleted one and a non-solids one are not', () => {
    expect(isUsableSolids(buildSolids())).toBe(true);
    expect(isUsableSolids(buildSolids({ deleted: 1 }))).toBe(false);
    expect(isUsableSolids({ kind: 'diaper' })).toBe(false);
    expect(isUsableSolids(null)).toBe(false);
  });
  test('P-09.S17 a valid but HTML-looking food is usable (shown as text only)', () => {
    expect(isUsableSolids({ ...buildSolids(), details: { ...buildSolids().details, food: '<b>x</b><img src=x onerror=alert(1)>' } })).toBe(true);
  });
});

describe('F-18.19 issueText with ctx.kind', () => {
  test('F-18.19 solids out-of-range names the solids limits; without kind the bottle text is unchanged', () => {
    const issue = { field: 'details.amount.value', code: 'out-of-range' };
    expect(issueText(issue, { unit: 'oz', kind: 'solids' })).toBe('Between 0.1 and 16 oz.');
    expect(issueText(issue, { unit: 'ml', kind: 'solids' })).toBe('Between 3 and 500 ml.');
    expect(issueText(issue, { unit: 'oz' })).toBe('Between 0.5 and 32 oz.');
  });
  test.each([
    ['details.food', 'required', 'Enter the food.'],
    ['details.food', 'length', 'Food names are up to 80 characters.'],
    ['details.food', 'no-visible', 'Type a food name.'],
    ['details.liking', 'required', 'Choose how much baby liked it.'],
  ])('F-18.19 %s/%s reads "%s"', (field, code, text) => {
    expect(issueText({ field, code })).toBe(text);
  });
});

// #323 (solids.md 17): the next food of a meal.
//   nextFoodForm(last: SolidsEntry): FormState
//   otherFoods(names: string[], done: SolidsEntry[], max: number): string[]   names newest first, done = the meal so far
const food = (name: string) => buildSolids({ details: { ...buildSolids().details, food: name } });

describe('F-18.45 the next food of a meal', () => {
  const AT = NOW - 65 * MIN;
  const saved = buildSolids({ start: AT, comment: 'made a mess', location: { placeId: null, name: 'Park' } });

  test('F-18.45 F-06 F-16 F-19 the form has the saved entry\'s time as a fixed time, its place with "until I clear it" off, and no comment', () => {
    expect(nextFoodForm(saved)).toEqual({
      time: { mode: 'at', at: AT, via: 'picker' },
      location: { choice: choiceFromRef({ placeId: null, name: 'Park' }), makeDefault: false },
      comment: '',
    });
  });

  test('F-18.45 F-19 a saved place is carried, not the default', () => {
    const at = buildSolids({ location: HOME_LOCATION });
    expect(nextFoodForm(at).location).toEqual({ choice: choiceFromRef(HOME_LOCATION), makeDefault: false });
  });

  test('F-18.45 the recent foods leave out the meal\'s foods by name, ignoring case and spaces; the order stays', () => {
    const names = ['Applesauce', 'avocado ', 'Banana', 'Oatmeal'];
    expect(otherFoods(names, [food('Avocado'), food(' APPLESAUCE')], 8)).toEqual(['Banana', 'Oatmeal']);
  });

  test('F-18.45 at most 8 others, counted after the meal\'s foods are left out', () => {
    const names = ['Avocado', ...Array.from({ length: 10 }, (_, i) => `Food ${i + 1}`)];
    expect(otherFoods(names, [food('Avocado')], 8)).toEqual(['Food 1', 'Food 2', 'Food 3', 'Food 4', 'Food 5', 'Food 6', 'Food 7', 'Food 8']);
  });

  test('F-18.45 with nothing done, the names are only cut to the maximum; no names give none', () => {
    expect(otherFoods(['Pear', 'Plum', 'Fig'], [], 2)).toEqual(['Pear', 'Plum']);
    expect(otherFoods([], [food('Avocado')], 8)).toEqual([]);
  });
});
