import { describe, it, expect, vi, afterEach } from 'vitest';
import { classifyBootError, BOOT_ERROR_TEXT, withWatchdog } from '../../../src/ui/boot-error';

const named = (name: string) => Object.assign(new Error('x'), { name });
const KINDS = ['no-indexeddb', 'no-crypto-uuid', 'db-too-new', 'db-timeout', 'db-blocked', 'db-upgrade-failed', 'quota', 'unknown'] as const;

describe('N-04.6 classifyBootError', () => {
  it.each([
    ['MissingAPIError', 'no-indexeddb'],
    ['VersionError', 'db-too-new'],
    ['QuotaExceededError', 'quota'],
    ['BootTimeoutError', 'db-timeout'],
    ['DatabaseClosedError', 'unknown'],
    ['UpgradeError', 'db-upgrade-failed'], // N-07.8 (solids.md 10): Dexie's upgrade error, not 'unknown'
  ])('N-04.6 %s -> %s', (name, kind) => {
    expect(classifyBootError(named(name))).toBe(kind);
  });
  it('N-04.6 non-Error throws are unknown', () => {
    expect(classifyBootError('boom')).toBe('unknown');
    expect(classifyBootError(undefined)).toBe('unknown');
    expect(classifyBootError(null)).toBe('unknown');
  });
  it('N-04.6 every kind has a title and a help line, with no stack-trace text', () => {
    for (const k of KINDS) {
      expect(BOOT_ERROR_TEXT[k].title.length).toBeGreaterThan(0);
      expect(BOOT_ERROR_TEXT[k].help.length).toBeGreaterThan(0);
      expect(BOOT_ERROR_TEXT[k].help).not.toMatch(/\bat \S+:\d+/);
    }
  });
  it('N-04.6 no help text offers to delete data (D-07)', () => {
    // #112, design 7.4.3: the one sentence that names deleting is the warning against it (N-07.39).
    const keepLine = /so don['’]t delete it or clear website data\./;
    for (const t of Object.values(BOOT_ERROR_TEXT)) expect(`${t.title} ${t.help}`.replace(keepLine, '')).not.toMatch(/delete|erase|clear data|reset/i);
  });
});

describe('N-04.6 boot watchdog (4 s)', () => {
  afterEach(() => vi.useRealTimers());
  it('N-04.6 a promise that never settles rejects as db-timeout at 4000 ms, not before', async () => {
    vi.useFakeTimers();
    let kind: string | undefined;
    withWatchdog(new Promise<never>(() => {}), 4000).catch((e) => (kind = classifyBootError(e)));
    await vi.advanceTimersByTimeAsync(3999);
    expect(kind).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(kind).toBe('db-timeout');
  });
  it('N-04.6 a promise that settles in time passes its value through', async () => {
    vi.useFakeTimers();
    await expect(withWatchdog(Promise.resolve(42), 4000)).resolves.toBe(42);
  });
  it('N-04.6 a rejection in time keeps its own error', async () => {
    vi.useFakeTimers();
    await expect(withWatchdog(Promise.reject(named('VersionError')), 4000)).rejects.toMatchObject({ name: 'VersionError' });
  });
});
