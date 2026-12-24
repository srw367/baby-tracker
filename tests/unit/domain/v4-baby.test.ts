// #156b, the reserved shared setting `baby` (outings-and-growth.md 2.3, S-07 storage only). Synthetic data: the birth
// date and sex below are made up.
import { describe, expect, test } from 'vitest';
import { rebuildSetting } from '../../../src/domain/rebuild';
import { SCHEMA_VERSION } from '../../../src/domain/schema-version';
import { validateSharedSetting } from '../../../src/domain/validate';
import { fSetting, NOW, type Rec } from '../../fixtures/export-builders';
import { BABY, fBaby } from '../../fixtures/growth-outing';

// fSetting, not fBaby: fBaby's default would replace an `undefined` value.
const check = (value: unknown) => validateSharedSetting(fSetting('baby', value) as never, { now: NOW, mode: 'import' });

describe('S-07.1 the baby setting accepts a real date with female or male, and null', () => {
  test.each([
    ['female', BABY],
    ['male', { birthDate: '2026-12-31', sex: 'male' }],
    ['a leap day', { birthDate: '2024-02-29', sex: 'female' }],
    ['cleared (null)', null],
  ])('S-07.1 accepts %s', (_label, value) => {
    for (const mode of ['user', 'import'] as const) {
      expect(validateSharedSetting(fBaby(value) as never, { now: NOW, mode })).toEqual([]);
    }
  });

  const date = (birthDate: unknown) => ({ birthDate, sex: 'female' });
  const sex = (s: unknown) => ({ birthDate: '2026-03-04', sex: s });
  test.each([
    ['30 February', date('2026-02-30')],
    ['29 February in a common year', date('2027-02-29')],
    ['31 April', date('2026-04-31')],
    ['month 13', date('2026-13-01')],
    ['month 0', date('2026-00-10')],
    ['day 0', date('2026-03-00')],
    ['one-digit month and day', date('2026-2-1')],
    ['a two-digit year', date('26-03-04')],
    ['a six-digit year', date('+002026-03-04')],
    ['a timestamp', date('2026-03-04T00:00:00Z')],
    ['leading space', date(' 2026-03-04')],
    ['slashes', date('2026/03/04')],
    ['a number for the date', date(20260304)],
    ['sex other', sex('other')],
    ['sex F', sex('F')],
    ['sex with a capital', sex('Female')],
    ['sex null', sex(null)],
    ['no birth date', { sex: 'female' }],
    ['no sex', { birthDate: '2026-03-04' }],
    ['a third key', { ...BABY, name: 'x' }],
    ['an empty object', {}],
    ['a string', '2026-03-04'],
    ['an array', ['2026-03-04', 'female']],
    ['a number', 5],
    ['a boolean', false],
    ['undefined', undefined],
  ])('S-07.1 refuses %s', (_label, value) => {
    const found = check(value);
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((i) => i.field !== 'value')).toEqual([]);
  });
});

describe('S-07.2 rebuildSetting returns exactly the two keys of a baby value', () => {
  const rebuilt = (value: unknown) => (rebuildSetting(fBaby(value)) as Rec).value;

  test('S-07.2 extra keys are dropped', () => {
    const got = rebuilt({ ...BABY, name: 'x', weight: 3 }) as object;
    expect(got).toStrictEqual({ birthDate: '2026-03-04', sex: 'female' });
    expect(Object.keys(got)).toEqual(['birthDate', 'sex']);
  });

  test('S-07.2 __proto__, constructor and inherited properties are dropped', () => {
    const hostile = JSON.parse('{"birthDate":"2026-03-04","sex":"female","__proto__":{"polluted":1},"constructor":2}') as unknown;
    const got = rebuilt(hostile) as object;
    expect(got).toStrictEqual({ birthDate: '2026-03-04', sex: 'female' });
    expect(Object.getPrototypeOf(got)).toBe(Object.prototype);
    expect(rebuilt(Object.create(BABY))).toStrictEqual({ birthDate: undefined, sex: undefined });
  });

  test('S-07.2 control: null, a string and an array pass through for validation to judge', () => {
    for (const value of [null, '2026-03-04', ['a']]) expect(rebuilt(value)).toEqual(value);
  });

  test('S-07.2 control: the other settings come out as before', () => {
    const cases: Array<[string, unknown, unknown]> = [
      ['homeZone', 'America/New_York', 'America/New_York'],
      ['tempLocation', { placeId: null, name: 'Park', x: 1 }, { placeId: null, name: 'Park' }],
      ['tempLocation', null, null],
      ['parentName:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Sample', 'Sample'],
      ['medicineProduct:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Sample drops', 'Sample drops'],
    ];
    for (const [key, value, expected] of cases) {
      const got = rebuildSetting({ ...fSetting(key, value), dirty: 1, localSeq: 2 }) as Rec;
      expect(got).toStrictEqual({ key, value: expected, schemaVersion: SCHEMA_VERSION, updatedAt: fSetting(key, value).updatedAt, rev: null });
    }
  });
});
