// #112 part 1 (design data-model-and-storage.md 7.4.3, ADR 0049): the newer-data screen warns against losing the only copy.
// It ships first, because only builds that are already old ever show it.
import { describe, expect, test } from 'vitest';
import { BOOT_ERROR_TEXT } from '../../../src/ui/boot-error';

const KEEP_LINE = /Your entries are stored inside this app, so don['’]t delete it or clear website data\./;

describe('N-07.39 the newer-data text', () => {
  test('N-07.39 keeps its title and advice and adds the keep line', () => {
    const { title, help } = BOOT_ERROR_TEXT['db-too-new'];
    expect(title).toBe('This copy of the app is older than your data');
    expect(help).toContain('Reload to update.');
    expect(help).toContain('Your entries are safe.');
    expect(help).toMatch(KEEP_LINE);
  });

  test('N-07.39 offers no deletion, clearing or reinstall beyond warning against it', () => {
    const { help } = BOOT_ERROR_TEXT['db-too-new'];
    expect(help.replace(KEEP_LINE, '')).not.toMatch(/delete|erase|clear|reset|remove|reinstall/i);
  });
});
