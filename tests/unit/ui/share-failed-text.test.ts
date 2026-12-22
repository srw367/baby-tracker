// D-09.42: the share failure line names the error (a whitelisted name or our own code), never a message.
import { describe, expect, test } from 'vitest';
import { shareFailedText } from '../../../src/ui/view/export-vm';

describe('D-09.42 shareFailedText', () => {
  test('D-09.42 names the error', () => {
    expect(shareFailedText('NotAllowedError')).toBe("Couldn't open the share sheet (NotAllowedError).");
    expect(shareFailedText('cannot-share-file-type')).toBe("Couldn't open the share sheet (cannot-share-file-type).");
  });
  test.each(['', 'has space', 'a<b>', 'x'.repeat(41), 'Err\nor', 'path/to'])('D-09.42 P-09 %j shows unknown', (r) => {
    expect(shareFailedText(r)).toBe("Couldn't open the share sheet (unknown).");
  });
});
