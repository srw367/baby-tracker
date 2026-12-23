// Pins what the dose and temperature boxes did with typed text before the helpers moved out of log-care.ts (#156a).
// The expected values are what the code did, not what it should do: change one only with a decision to change behaviour.
import { describe, expect, test } from 'vitest';
import { decimal, numberHint } from '../../../src/ui/view/number-text';

const COMMA = 'Use a point for decimals, not a comma.';
const POINT = 'Add a digit after the point, or remove the point.';
const DIGITS = 'Enter a number using digits, with a point for decimals.';

describe('F-10 / F-21 decimal() reads a typed dose or reading', () => {
  test.each<[string, number]>([
    ['0', 0],
    ['5', 5],
    ['007', 7],
    ['1.25', 1.25],
    ['0.5', 0.5],
    ['.5', 0.5],
    ['98.60', 98.6],
    ['-3', -3],
    ['-.5', -0.5],
    ['-0', -0],
  ])('F-10 / F-21 accepts %j', (text, value) => {
    expect(decimal(text)).toBe(value);
  });

  test.each([
    // blank and lone punctuation
    '', ' ', '.', '-', '-.',
    // signs
    '+5', '+.5', '--5', '5-', '- 5', '\u22125',
    // comma and point
    '1,5', ',5', '5,', '1,000', '1,000.5', '5.', '1..5', '1.2.3',
    // spaces around
    ' 5', '5 ', '5\n', '\t5',
    // trailing and leading text
    '5ml', '5 mg', 'ml5', '98.6F', '5%',
    // exponent and other number forms
    '1e3', '1E3', '1e-3', '0x10', '0b1', '1_000', 'Infinity', 'NaN',
    // digits that are not ASCII
    '\u0665', '\uff15',
  ])('F-10 / F-21 refuses %j', (text) => {
    expect(decimal(text)).toBeNaN();
  });

  test('F-10 / F-21 very long input has no length limit and is read as Number() reads it', () => {
    expect(decimal('12345678901234567890')).toBe(12345678901234567000);
    expect(decimal(`1.${'0'.repeat(400)}1`)).toBe(1);
    expect(decimal(`0.${'0'.repeat(400)}1`)).toBe(0);
    expect(decimal('9'.repeat(308))).toBe(1e308);
    expect(decimal('9'.repeat(309))).toBe(Infinity);
    expect(decimal(`-${'9'.repeat(309)}`)).toBe(-Infinity);
  });
});

describe('F-10 / F-21 numberHint() says why a typed number is refused', () => {
  test.each<[string, string]>([
    ['1,5', COMMA],
    [',', COMMA],
    ['5,', COMMA],
    ['1,000.5', COMMA],
    ['1,5.', COMMA], // a comma wins over a trailing point
    ['abc,', COMMA],
    ['5.', POINT],
    ['1.2.', POINT],
    ['-5.', POINT],
    ['ml 5.', POINT],
    ['', DIGITS],
    ['.', DIGITS],
    ['5..', DIGITS],
    ['5. ', DIGITS],
    ['+5', DIGITS],
    ['1e3', DIGITS],
    ['5 ml', DIGITS],
    ['abc', DIGITS],
    ['9'.repeat(309), DIGITS],
    // Only asked about refused text: a number it accepts gets the general hint too.
    ['5', DIGITS],
  ])('F-10 / F-21 %j', (text, hint) => {
    expect(numberHint(text)).toBe(hint);
  });
});
