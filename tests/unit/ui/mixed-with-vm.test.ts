// #226 (docs/design/solids.md 17.1 to 17.3, 17.5): the timeline text and the form state of several "Mixed with" choices and
// of old entries with Nothing or Other. F-18.48, and the pure part of F-18.50 and F-18.51. Synthetic data only.
import { describe, expect, test } from 'vitest';
import { initialFormState } from '../../../src/ui/view/entry-form-vm';
import {
  buildSolidsInput, buildSolidsPatch, initialSolidsState, isSolidsDirty, isUsableSolids, solidsSummary,
} from '../../../src/ui/view/solids-vm';
import type { SolidsFormState } from '../../../src/ui/view/solids-vm';
import { buildSolids, HOME_LOCATION, NOW } from '../../fixtures/builders';

const form = () => initialFormState(HOME_LOCATION);
const solids = (mixedWith: unknown) => buildSolids({ details: { ...buildSolids().details, mixedWith } as never });
const edit = (mixedWith: unknown) => initialSolidsState({ units: 'us', editing: solids(mixedWith) });
const patch = (s: SolidsFormState, mixedWith: unknown) => buildSolidsPatch(s, solids(mixedWith), form(), form(), HOME_LOCATION, NOW);
const summary = (mixedWith: unknown) =>
  solidsSummary({ food: 'Banana', liking: null, reaction: 'none', amount: null, mixedWith });
const LIST = ['formula', 'cereal'];

describe('F-18.48 timeline text', () => {
  test.each<[unknown, string]>([
    ['cereal', 'With cereal'],
    [['formula', 'breast_milk'], 'With formula and breast milk'],
    [['formula', 'cereal'], 'With formula and cereal'],
    [['breast_milk', 'cereal'], 'With breast milk and cereal'],
    [['formula', 'breast_milk', 'cereal'], 'With formula, breast milk and cereal'],
    ['formula', 'With formula'],
    ['breast_milk', 'With breast milk'],
    ['nothing', 'Not mixed'],
    ['other', 'Mixed with other'],
  ])('F-18.48 mixedWith %j reads "%s"', (mixedWith, text) => {
    expect(summary(mixedWith)).toEqual([text]);
  });

  test('F-18.48 the text stays between the amount and the reaction', () => {
    expect(solidsSummary({ food: 'Banana', liking: 4, reaction: 'm', amount: { value: 3, unit: 'scale' }, mixedWith: LIST }))
      .toEqual(['Liked 4/5', 'Ate 3/5', 'With formula and cereal', 'Reaction M']);
  });

  test.each([[['cereal', 'formula']], [['cereal']], [[]], [['nothing', 'cereal']], [{}]])('F-18.48 control: the faulty value %j gives [] without throwing', (v) => {
    expect(summary(v)).toEqual([]);
  });
});

describe('F-18.50 the form state of a stored entry', () => {
  test.each([['cereal'], [LIST], ['nothing'], ['other']])('F-18.50 editing %j holds that value, and saving without a change writes nothing', (v) => {
    const s = edit(v);
    expect(s.mixedWith).toEqual(v);
    expect(isSolidsDirty(s, edit(v))).toBe(false);
    expect(patch(s, v)).toEqual({});
  });

  test.each(['nothing', 'other'])('F-18.50 changing the liking of an entry with %s keeps the value', (v) => {
    const out = patch({ ...edit(v), liking: 2 }, v);
    expect(out.details).toMatchObject({ liking: 2, mixedWith: v });
  });

  test('F-18.51 a new choice on an old entry is saved as that choice alone', () => {
    const out = patch({ ...edit('nothing'), mixedWith: 'cereal' as never }, 'nothing');
    expect(out.details).toMatchObject({ mixedWith: 'cereal' });
  });

  test('F-18.49 a list in the form state goes into a new entry as it is', () => {
    const s = { ...initialSolidsState({ units: 'us' }), food: 'Pear', liking: 3, scale: 2, mixedWith: LIST as never };
    expect(buildSolidsInput(s, form(), HOME_LOCATION)).toMatchObject({ details: { mixedWith: LIST } });
  });

  test('F-18.45 an entry with a list can be shown by the edit form; one with a faulty list cannot', () => {
    expect(isUsableSolids(solids(LIST))).toBe(true);
    expect(isUsableSolids(solids(['cereal', 'formula']))).toBe(false);
  });
});
