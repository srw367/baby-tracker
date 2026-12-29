// D-12 reservation in storage version 4 (docs/design/same-event.md 6.1, ADR 0060; #184): the keys and values of the
// shared settings that will hold a parent's answers about two look-alike entries. Nothing writes them yet; the build
// only has to accept them. Synthetic ids only.
import { describe, expect, test } from 'vitest';
import { validateSharedSetting } from '../../../src/domain/validate';
import { eid, fSetting } from '../../fixtures/export-builders';

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-9bbb-bbbbbbbbbbbb';
const C = 'cccccccc-cccc-4ccc-accc-cccccccccccc';
const issuesOf = (key: string, value: unknown) => validateSharedSetting(fSetting(key, value), { now: 0, mode: 'import' });

/** One good key of each kind; `one` and `back` in both orders. Digits sort before letters: eid(9) < A. */
const GOOD: Array<[string, string]> = [
  ['two, the lower id first', `pair:two:${A}:${B}`],
  ['two, a digit id before a letter id', `pair:two:${eid(9)}:${A}`],
  ['one, lower id removed', `pair:one:${A}:${B}`],
  ['one, higher id removed', `pair:one:${B}:${A}`],
  ['back, lower id first', `pair:back:${A}:${B}`],
  ['back, higher id first', `pair:back:${B}:${A}`],
  ['gone', `pair:gone:${A}`],
];

describe('N-07.120 every key of the reservation is valid with true and with null', () => {
  test.each(GOOD)('N-07.120 %s: true is valid', (_name, key) => {
    expect(issuesOf(key, true)).toEqual([]);
  });
  test.each(GOOD)('N-07.120 %s: null (after an Undo) is valid', (_name, key) => {
    expect(issuesOf(key, null)).toEqual([]);
  });
});

const BAD_KEYS: Array<[string, string]> = [
  ['two with equal ids', `pair:two:${A}:${A}`],
  ['two in the wrong order', `pair:two:${B}:${A}`],
  ['one with equal ids', `pair:one:${A}:${A}`],
  ['back with equal ids', `pair:back:${A}:${A}`],
  ['two with a missing id', `pair:two:${A}`],
  ['one with a missing id', `pair:one:${A}`],
  ['back with a missing id', `pair:back:${A}`],
  ['two with an empty second id', `pair:two:${A}:`],
  ['two with a third id', `pair:two:${A}:${B}:${C}`],
  ['one with a third id', `pair:one:${A}:${B}:${C}`],
  ['back with a trailing colon', `pair:back:${A}:${B}:`],
  ['gone with two ids', `pair:gone:${A}:${B}`],
  ['gone with no id', 'pair:gone:'],
  ['gone alone', 'pair:gone'],
  ['gone with a word for an id', 'pair:gone:home'],
  ['gone with a version 1 UUID', 'pair:gone:aaaaaaaa-aaaa-1aaa-8aaa-aaaaaaaaaaaa'],
  ['gone with a wrong variant', 'pair:gone:aaaaaaaa-aaaa-4aaa-caaa-aaaaaaaaaaaa'],
  ['gone with a line break after the id', `pair:gone:${A}\n`],
  ['one with a bad second id', `pair:one:${A}:not-an-id`],
  ['gone with an upper case id', `pair:gone:${A.toUpperCase()}`],
  ['two with an upper case second id', `pair:two:${A}:${B.toUpperCase()}`],
  ['an upper case kind', `pair:TWO:${A}:${B}`],
  ['nothing after the prefix', 'pair:'],
  ['another kind', `pair:other:${A}`],
];

describe('N-07.121 a key or a value outside the reservation is refused', () => {
  // Guards: every `pair:` key is unknown today, and these stay unknown.
  test.each(BAD_KEYS)('N-07.121 %s is unknown-key', (_name, key) => {
    expect(issuesOf(key, true)).toEqual([{ field: 'key', code: 'unknown-key' }]);
  });

  test('N-07.121 a bad key with a bad value is reported for the key only', () => {
    expect(issuesOf(`pair:other:${A}`, 'true')).toEqual([{ field: 'key', code: 'unknown-key' }]);
  });

  const GOOD_PER_KIND = [`pair:two:${A}:${B}`, `pair:one:${B}:${A}`, `pair:back:${A}:${B}`, `pair:gone:${A}`];
  const BAD_VALUES: Array<[string, unknown]> = [
    ['false', false],
    ['1', 1],
    ['0', 0],
    ['the text "true"', 'true'],
    ['an empty text', ''],
    ['an empty object', {}],
    ['an object holding true', { value: true }],
    ['an array', [true]],
    ['no value', undefined],
  ];
  test.each(BAD_VALUES)('N-07.121 %s on a good key is bad-value, for all four kinds', (_name, value) => {
    for (const key of GOOD_PER_KIND) expect(issuesOf(key, value), key).toEqual([{ field: 'value', code: 'bad-value' }]);
  });
});
