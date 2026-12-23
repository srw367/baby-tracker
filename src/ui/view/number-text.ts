// Typed numbers on the forms (F-10, F-21). Moved unchanged from screens/log-care.ts (#156a); medicine doses go through here.
export const decimal = (text: string): number => /^-?(?:\d+(?:\.\d+)?|\.\d+)$/u.test(text) ? Number(text) : NaN;
// Why a typed number is refused. A comma is never guessed to be a decimal point (#123).
export const numberHint = (text: string): string =>
  text.includes(',') ? 'Use a point for decimals, not a comma.'
    : /\d\.$/u.test(text) ? 'Add a digit after the point, or remove the point.'
      : 'Enter a number using digits, with a point for decimals.';
