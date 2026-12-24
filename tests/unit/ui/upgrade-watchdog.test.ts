// #112 part 2 (design data-model-and-storage.md 7.4.2, 7.4.6): the boot watchdog can be stopped when the upgrade starts and
// started afresh at the check that follows it. How boot uses it is tested in updating.spec.ts (N-07.21, N-07.29).
//
// INTERFACE ASSUMED (design 7.4.2): src/ui/boot-error.ts exports createWatchdog(ms, onTimeout) -> { start(), stop() }.
import { afterEach, describe, expect, test, vi } from 'vitest';
import * as bootError from '../../../src/ui/boot-error';

afterEach(() => vi.useRealTimers());

function watchdog(ms: number, onTimeout: () => void): { start(): void; stop(): void } {
  const create = (bootError as unknown as { createWatchdog?: (m: number, f: () => void) => { start(): void; stop(): void } }).createWatchdog;
  expect(create, 'src/ui/boot-error.ts exports createWatchdog').toBeTypeOf('function');
  return create!(ms, onTimeout);
}

describe('N-07.17 the watchdog and the upgrade', () => {
  test('N-07.17 stopped at upgrade it does not fire, even after 5 minutes', async () => {
    vi.useFakeTimers();
    const fired = vi.fn();
    const dog = watchdog(4000, fired);
    dog.start();
    await vi.advanceTimersByTimeAsync(3999);
    dog.stop();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(fired).not.toHaveBeenCalled();
  });

  test('N-07.17 started afresh after a long upgrade it fires 4 s later, not sooner, and once', async () => {
    vi.useFakeTimers();
    const fired = vi.fn();
    const dog = watchdog(4000, fired);
    dog.start();
    await vi.advanceTimersByTimeAsync(3000);
    dog.stop();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    dog.start();
    await vi.advanceTimersByTimeAsync(3999);
    expect(fired).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fired).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fired).toHaveBeenCalledTimes(1);
  });
});
