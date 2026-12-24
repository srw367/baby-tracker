// #75 (design pwa-shell.md 9.5, ADR 0047): the boot screen chosen for a watchdog timeout depends on the last step openDb
// reported, and both texts tell the parent what to do about another tab without promising anything unsaved.
import { afterEach, describe, expect, test, vi } from 'vitest';
import { BOOT_ERROR_TEXT, classifyBootError, withWatchdog } from '../../../src/ui/boot-error';

afterEach(() => vi.useRealTimers());

/** The error the watchdog raises after 4 s when the last reported step is `step()`. */
async function timedOut(step?: () => string): Promise<{ step?: string }> {
  vi.useFakeTimers();
  const failure = withWatchdog(new Promise<never>(() => {}), 4000, step as never).then(
    () => ({}),
    (e: unknown) => e as { step?: string },
  );
  await vi.advanceTimersByTimeAsync(4000);
  return failure;
}

describe('N-04.19 boot kind and texts for another tab', () => {
  test('N-04.19 a timeout at step blocked is db-blocked', async () => {
    const error = await timedOut(() => 'blocked');
    expect(error.step).toBe('blocked');
    expect(classifyBootError(error)).toBe('db-blocked');
  });

  // 'upgrade' left this list with #112 part 2: the watchdog is stopped there (N-07.17, upgrade-watchdog.test.ts).
  test.each(['open', 'check', 'seed'])('N-04.19 a timeout at step %s is db-timeout', async (step) => {
    const error = await timedOut(() => step);
    expect(error.step).toBe(step);
    expect(classifyBootError(error)).toBe('db-timeout');
  });

  test('N-04.19 a timeout with no step is db-timeout', async () => {
    const error = await timedOut();
    expect(error.step).toBeUndefined();
    expect(classifyBootError(error)).toBe('db-timeout');
  });

  test('N-04.19 the step is read when the watchdog fires, not when it starts', async () => {
    let step = 'open';
    const failure = timedOut(() => step);
    step = 'check';
    expect((await failure).step).toBe('check');
  });

  test('N-04.19 the db-blocked and db-timeout texts are the ones in design 9.5', () => {
    expect(BOOT_ERROR_TEXT['db-blocked']).toEqual({
      title: 'The app is open in another tab',
      help: 'Open the app in that tab or window and let any saving finish. Then close it, come back and tap Try again. Your entries are stored inside this app, so don\'t delete it or clear website data.',
    });
    expect(BOOT_ERROR_TEXT['db-timeout']).toEqual({
      title: 'The app is taking too long to open',
      help: 'It may also be open in a browser tab. If so, open that tab, let any saving finish, close it, then tap Try again. If not, close the app fully and open it again. Your entries are stored inside this app, so don\'t delete it or clear website data.',
    });
  });

  test.each(['db-blocked', 'db-timeout'] as const)('N-04.19 the %s text lets the other tab finish before closing it, carries the keep line, claims nothing about safety, names Try again and offers no deletion', (kind) => {
    const { help } = BOOT_ERROR_TEXT[kind];
    expect(help).toMatch(/let any saving finish.*close it/i);
    const keepLine = "Your entries are stored inside this app, so don't delete it or clear website data.";
    expect(help).toContain(keepLine);
    expect(help).not.toMatch(/\bsafe|\bsaved\b/i);
    expect(help).toContain('Try again');
    expect(help.replace(keepLine, '')).not.toMatch(/delete|erase|clear data|reset|reinstall/i);
  });
});
