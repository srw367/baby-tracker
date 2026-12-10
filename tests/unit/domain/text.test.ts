// #5 locations: shared place-name normalisation (design entry-logging-ui 3.2). Pure functions.
// Expected values are hand-written from the rule list, not computed with the implementation.
import { describe, expect, test } from 'vitest';
import { hasVisibleChar, normalizePlaceName, wellFormed } from '../../../src/domain/text';

describe('F-16.4 normalizePlaceName', () => {
  test.each([
    ['  Park  ', 'Park'],
    ['Park \t  B', 'Park B'],
    ['Park\nB', 'Park B'],
    ['Park\r\n\r\nB', 'Park B'],
    ['A\u0000B', 'A B'], // C0 control becomes a space
    ['A\u007fB', 'A B'],
    ['A\u0085B', 'A B'], // C1 control
    ['A\u2028B', 'A B'],
    ['A\u2029B', 'A B'],
  ])('F-16.4 %j becomes %j (spaces, controls and line breaks collapse to one space)', (raw, want) => {
    expect(normalizePlaceName(raw)).toBe(want);
  });

  test.each([
    ['zero-width space', 'Pa\u200brk'],
    ['zero-width non-joiner', 'Pa\u200crk'],
    ['word joiner', 'Pa\u2060rk'],
    ['BOM', 'Pa\ufeffrk'],
    ['soft hyphen', 'Pa\u00adrk'],
    ['LRM', 'Pa\u200erk'],
    ['RLM', 'Pa\u200frk'],
    ['RLO', 'Pa\u202erk'],
    ['LRI', 'Pa\u2066rk'],
    ['PDI', 'Pa\u2069rk'],
  ])('F-16.4 %s is removed', (_label, raw) => {
    expect(normalizePlaceName(raw)).toBe('Park');
  });

  test('F-16.4 NFC: e + combining acute becomes the single code point U+00E9', () => {
    const out = normalizePlaceName('Cafe\u0301');
    expect(out).toBe('Café');
    expect(out.length).toBe(4);
  });

  test('F-16.4 U+200D (zero-width joiner) inside an emoji sequence is kept', () => {
    const family = '\u{1F469}\u200d\u{1F467}'; // woman + ZWJ + girl
    expect(normalizePlaceName(`Home ${family}`)).toBe(`Home ${family}`);
  });

  test('F-16.4 a lone surrogate becomes U+FFFD', () => {
    expect(normalizePlaceName('A\uD800B')).toBe('A�B');
    expect(normalizePlaceName('A\uDC00B')).toBe('A�B');
  });

  test('F-16.4 normalising twice gives the same result (idempotent)', () => {
    const once = normalizePlaceName('  Gr\u200banny\u2028 \u202ehouse \uD800 ');
    expect(normalizePlaceName(once)).toBe(once);
  });

  test('F-16.4 wellFormed keeps a valid surrogate pair and replaces only lone ones', () => {
    expect(wellFormed('\u{1F600}')).toBe('\u{1F600}');
    expect(wellFormed('a\uD83Db')).toBe('a�b');
  });
});

describe('F-16.21 hasVisibleChar', () => {
  test.each([
    ['empty', ''],
    ['spaces', '   '],
    ['tab and newline', '\t\n'],
    ['only U+200B', '\u200b'],
    ['only U+200D', '\u200d'],
    ['only a combining mark', '\u0301'],
  ])('F-16.21 false for %s', (_l, s) => {
    expect(hasVisibleChar(s)).toBe(false);
  });

  test('F-16.21 true for a letter and for an emoji', () => {
    expect(hasVisibleChar('A')).toBe(true);
    expect(hasVisibleChar('\u{1F333}')).toBe(true);
  });
});
