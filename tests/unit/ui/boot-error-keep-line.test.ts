// #112 part 1 (design data-model-and-storage.md 7.4.3 "Keep line and safety", ADR 0049): every boot error screen that can
// appear over stored data warns against losing the only copy, and says the data is safe only where the app knows it is.
import { describe, expect, test } from 'vitest';
import { BOOT_ERROR_TEXT } from '../../../src/ui/boot-error';

const KEEP = "Your entries are stored inside this app, so don't delete it or clear website data.";

const WITH_KEEP_LINE = [
  {
    kind: 'db-too-new',
    title: 'This copy of the app is older than your data',
    help: 'Reload to update. Your entries are safe. Nothing already saved is lost. To get the newer app, connect to the internet and tap Try again. If this screen comes back, wait a minute and tap Try again once more.',
  },
  {
    kind: 'db-timeout',
    title: 'The app is taking too long to open',
    help: 'It may also be open in a browser tab. If so, open that tab, let any saving finish, close it, then tap Try again. If not, close the app fully and open it again.',
  },
  { kind: 'db-blocked', title: 'The app is open in another tab', help: 'Open the app in that tab or window and let any saving finish. Then close it, come back and tap Try again.' },
  { kind: 'db-upgrade-failed', title: 'The app could not update your data', help: 'Try again. If it keeps happening, close the app fully and reopen it. Your entries are safe.' },
  { kind: 'quota', title: 'The phone is out of storage', help: 'Free some space on the phone, then try again. Your entries are safe.' },
  { kind: 'unknown', title: 'Something went wrong', help: 'Try again. If it keeps happening, close the app fully and reopen it.' },
] as const;

describe('N-07.39 the keep line on the boot error screens', () => {
  test.each(WITH_KEEP_LINE)('N-07.39 $kind says its advice and then the keep line', ({ kind, title, help }) => {
    expect(BOOT_ERROR_TEXT[kind]).toEqual({ title, help: `${help} ${KEEP}` });
  });

  test.each(['db-timeout', 'db-blocked', 'unknown'] as const)('N-07.39 %s claims nothing about the safety of the data', (kind) => {
    const { title, help } = BOOT_ERROR_TEXT[kind];
    expect(help, 'it has the keep line').toContain(KEEP);
    expect(`${title} ${help}`).not.toMatch(/\bsafe|\bsaved\b|\blost\b/i);
  });

  test('N-07.39 the newer-data screen says how to get the newer app', () => {
    const { help } = BOOT_ERROR_TEXT['db-too-new'];
    expect(help).toContain('connect to the internet and tap Try again');
    expect(help).toContain('wait a minute and tap Try again once more');
  });

  test('N-07.39 no boot error text offers deletion, clearing or reinstalling beyond the warning against it', () => {
    for (const { title, help } of Object.values(BOOT_ERROR_TEXT)) expect(`${title} ${help.replace(KEEP, '')}`).not.toMatch(/delete|erase|clear|reset|remove|reinstall/i);
  });
});
